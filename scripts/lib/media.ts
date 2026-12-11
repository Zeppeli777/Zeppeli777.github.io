import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import sharp from 'sharp'

const MAX_WIDTH = 1600
const TARGET_MAX_BYTES = 300 * 1024

export interface ProcessedAsset {
  originalRef: string
  webpRef: string
  bytes: number
  width: number
  height: number
  warning?: string
}

export interface MediaProcessResult {
  processed: ProcessedAsset[]
  warnings: string[]
}

export function extractMarkdownImageRefs(markdownBody: string): string[] {
  const refs: string[] = []
  const lines = markdownBody.split(/\r?\n/)
  let inFence = false
  let fenceChar = ''
  for (const line of lines) {
    const trimmed = line.trimStart()
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1][0]
      if (!inFence) {
        inFence = true
        fenceChar = marker
        continue
      }
      if (marker === fenceChar) {
        inFence = false
        fenceChar = ''
        continue
      }
    }
    if (inFence) continue
    for (const match of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      refs.push(match[1])
    }
  }
  return Array.from(new Set(refs))
}

function isRemoteUrl(ref: string): boolean {
  return /^https?:\/\//i.test(ref) || ref.startsWith('data:')
}

function toPosix(p: string): string {
  return p.replace(/\\/g, '/')
}

async function convertToWebpBuffer(inputPath: string): Promise<{ buffer: Buffer; width: number; height: number }> {
  const inputBuffer = fs.readFileSync(inputPath)
  const baseImage = sharp(inputBuffer).rotate().resize({
    width: MAX_WIDTH,
    withoutEnlargement: true,
  })

  for (const quality of [80, 70, 60]) {
    const { data, info } = await baseImage
      .clone()
      .webp({ quality })
      .toBuffer({ resolveWithObject: true })
    if (data.byteLength <= TARGET_MAX_BYTES || quality === 60) {
      return { buffer: data, width: info.width, height: info.height }
    }
  }
  throw new Error(`无法压缩图片至 WebP: ${inputPath}`)
}

export async function processSubmissionMedia(submissionDir: string): Promise<MediaProcessResult> {
  const articlePath = path.join(submissionDir, 'article.md')
  if (!fs.existsSync(articlePath)) {
    throw new Error(`投稿目录缺少 article.md: ${submissionDir}`)
  }

  const rawText = fs.readFileSync(articlePath, 'utf-8')
  const parsed = matter(rawText)
  const data = { ...(parsed.data as Record<string, unknown>) }
  let body = parsed.content

  const allRefs = new Set<string>(extractMarkdownImageRefs(body))
  if (typeof data.cover === 'string' && data.cover.trim()) {
    allRefs.add(data.cover.trim())
  }

  const processed: ProcessedAsset[] = []
  const warnings: string[] = []
  const assetsDir = path.join(submissionDir, 'assets')

  const replaceMap = new Map<string, string>()

  for (const rawRef of allRefs) {
    if (isRemoteUrl(rawRef)) {
      throw new Error(`投稿正文或封面禁止引用未本地化的外链图片，请先下载到 assets/: ${rawRef}`)
    }

    const cleanRef = toPosix(rawRef).replace(/^\.\//, '')
    const absInput = path.resolve(submissionDir, cleanRef)
    const relFromRoot = path.relative(submissionDir, absInput)
    if (relFromRoot.startsWith('..') || path.isAbsolute(relFromRoot)) {
      throw new Error(`图片路径越界投稿目录: ${rawRef}`)
    }
    if (!fs.existsSync(absInput)) {
      throw new Error(`引用的本地图片不存在: ${rawRef} (预期位置: ${absInput})`)
    }

    fs.mkdirSync(assetsDir, { recursive: true })
    const parsedName = path.parse(absInput)
    const webpFilename = `${parsedName.name}.webp`
    const targetWebpPath = path.join(assetsDir, webpFilename)
    const targetRelPosix = `assets/${webpFilename}`

    // Skip re-encoding if already an in-spec WebP inside assets/
    if (
      path.resolve(absInput) === path.resolve(targetWebpPath) &&
      parsedName.ext.toLowerCase() === '.webp'
    ) {
      const existingBuf = fs.readFileSync(absInput)
      const meta = await sharp(existingBuf).metadata()
      if ((meta.width ?? 0) <= MAX_WIDTH && existingBuf.byteLength <= TARGET_MAX_BYTES) {
        replaceMap.set(rawRef, targetRelPosix)
        processed.push({
          originalRef: rawRef,
          webpRef: targetRelPosix,
          bytes: existingBuf.byteLength,
          width: meta.width ?? 0,
          height: meta.height ?? 0,
        })
        continue
      }
    }

    const { buffer, width, height } = await convertToWebpBuffer(absInput)
    fs.writeFileSync(targetWebpPath, buffer)

    if (path.resolve(absInput) !== path.resolve(targetWebpPath) && absInput.startsWith(assetsDir)) {
      fs.unlinkSync(absInput)
    }

    let warning: string | undefined
    if (buffer.byteLength > TARGET_MAX_BYTES) {
      warning = `图片 ${targetRelPosix} 压缩后为 ${(buffer.byteLength / 1024).toFixed(1)} KB（超过 300 KB 建议上限）`
      warnings.push(warning)
    }

    replaceMap.set(rawRef, targetRelPosix)
    processed.push({
      originalRef: rawRef,
      webpRef: targetRelPosix,
      bytes: buffer.byteLength,
      width,
      height,
      warning,
    })
  }

  let updated = false
  if (typeof data.cover === 'string' && replaceMap.has(data.cover.trim())) {
    const nextCover = replaceMap.get(data.cover.trim())!
    if (data.cover !== nextCover) {
      data.cover = nextCover
      updated = true
    }
  }

  for (const [oldRef, newRef] of replaceMap.entries()) {
    if (oldRef !== newRef) {
      const escaped = oldRef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const nextBody = body.replace(new RegExp(`(!\\[[^\\]]*\\]\\()${escaped}((?:\\s+"[^"]*")?\\))`, 'g'), `$1${newRef}$2`)
      if (nextBody !== body) {
        body = nextBody
        updated = true
      }
    }
  }

  if (updated) {
    const nextMarkdown = matter.stringify(body, data)
    fs.writeFileSync(articlePath, nextMarkdown, 'utf-8')
  }

  return { processed, warnings }
}
