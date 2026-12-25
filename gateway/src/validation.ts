import { parse as parseYaml } from 'yaml'
import { scanContentSecurity } from '../../scripts/lib/sanitizer'
import {
  FrontmatterSchema,
  normalizeRelatedTracks,
  validateReportSections,
  type TrackFrontmatter,
} from '../../shared/schema'
import { HttpError } from './types'

export { FrontmatterSchema, type TrackFrontmatter }

const ALLOWED_ASSET_EXT_RE = /\.(?:webp|png|jpe?g|gif|svg)$/i

export interface UploadedAsset {
  relPath: string
  bytes: Uint8Array
  contentType: string
}

export interface ValidatedSubmission {
  rawArticle: string
  frontmatter: TrackFrontmatter
  assets: UploadedAsset[]
}

function splitFrontmatter(rawArticle: string): { yamlText: string; body: string } {
  const match = rawArticle.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) {
    throw new HttpError(422, 'INVALID_FRONTMATTER', 'article.md 缺少标准 YAML Frontmatter (--- ... ---)')
  }
  return { yamlText: match[1], body: match[2] }
}

function extractImageRefs(markdownBody: string): string[] {
  const refs: string[] = []
  const mdRegex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
  let match: RegExpExecArray | null
  while ((match = mdRegex.exec(markdownBody)) !== null) {
    refs.push(match[1])
  }
  return refs
}

function sanitizeAssetFilename(rawName: string): string {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^assets\//, '')
  if (!normalized || normalized.includes('/') || normalized.includes('..') || !ALLOWED_ASSET_EXT_RE.test(normalized)) {
    throw new HttpError(
      422,
      'INVALID_ASSET_NAME',
      `非法附件文件名 "${rawName}"，仅允许单层文件名且扩展名为 webp/png/jpg/jpeg/gif/svg`,
    )
  }
  return `assets/${normalized}`
}

export async function validateMultipartSubmission(
  formData: FormData,
  limits: { maxPayloadBytes: number; maxAssetBytes: number },
): Promise<ValidatedSubmission> {
  const articleField = formData.get('article')
  if (!articleField) {
    throw new HttpError(400, 'MISSING_ARTICLE', 'multipart/form-data 缺少 article 字段')
  }

  const rawArticle = typeof articleField === 'string' ? articleField : await articleField.text()
  const articleBytes = new TextEncoder().encode(rawArticle).byteLength
  if (articleBytes === 0 || articleBytes > limits.maxPayloadBytes) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'article.md 体积超出允许范围')
  }

  let parsedYaml: unknown
  let body: string
  try {
    const split = splitFrontmatter(rawArticle)
    parsedYaml = parseYaml(split.yamlText)
    body = split.body
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(422, 'INVALID_YAML', `YAML Frontmatter 解析失败: ${(err as Error).message}`)
  }

  const schemaResult = FrontmatterSchema.safeParse(parsedYaml)
  if (!schemaResult.success) {
    throw new HttpError(422, 'SCHEMA_VALIDATION_FAILED', 'Frontmatter 字段校验失败', {
      issues: schemaResult.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    })
  }

  const frontmatter: TrackFrontmatter = {
    ...schemaResult.data,
    ...(schemaResult.data.relatedTracks
      ? { relatedTracks: normalizeRelatedTracks(schemaResult.data.relatedTracks) }
      : {}),
  }

  if (frontmatter.layout === 'report') {
    const missing = validateReportSections(body)
    if (missing.length > 0) {
      throw new HttpError(
        422,
        'MISSING_REPORT_SECTIONS',
        `Agent 述职 (report) 缺少强制四段式标题: ${missing.join('、')}`,
      )
    }
  }

  const securityFindings = scanContentSecurity(rawArticle, body)
  if (securityFindings.length > 0) {
    throw new HttpError(422, 'SECURITY_BLOCKED', '正文或 Frontmatter 未通过安全正则防线', {
      findings: securityFindings,
    })
  }

  const uploadedMap = new Map<string, UploadedAsset>()
  let totalBytes = articleBytes
  for (const [key, value] of formData.entries()) {
    if (key === 'article' || key === 'overwrite' || typeof value === 'string') continue
    const file = value
    if (file.size > limits.maxAssetBytes) {
      throw new HttpError(
        413,
        'ASSET_TOO_LARGE',
        `附件 ${file.name} 体积 (${file.size} bytes) 超过单图上限 (${limits.maxAssetBytes} bytes)`,
      )
    }
    totalBytes += file.size
    if (totalBytes > limits.maxPayloadBytes) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '投稿包总大小超过网关限制')
    }
    const relPath = sanitizeAssetFilename(file.name)
    const bytes = new Uint8Array(await file.arrayBuffer())
    uploadedMap.set(relPath, {
      relPath,
      bytes,
      contentType: file.type || 'application/octet-stream',
    })
  }

  const imageRefs = new Set(extractImageRefs(body))
  if (frontmatter.cover) imageRefs.add(frontmatter.cover)

  for (const ref of imageRefs) {
    if (/^https?:\/\//i.test(ref) || ref.startsWith('data:')) {
      throw new HttpError(422, 'REMOTE_IMAGE_FORBIDDEN', `禁止引用远程或 Data URI 图片: ${ref}`)
    }
    const cleanRef = ref.replace(/\\/g, '/').replace(/^\.\//, '')
    if (!cleanRef.startsWith('assets/')) {
      throw new HttpError(422, 'INVALID_IMAGE_PATH', `图片路径必须位于 assets/ 目录: ${ref}`)
    }
    if (!uploadedMap.has(cleanRef)) {
      throw new HttpError(422, 'MISSING_ASSET', `文章引用了未随包上传的附件: ${cleanRef}`)
    }
  }

  return {
    rawArticle,
    frontmatter,
    assets: Array.from(uploadedMap.values()),
  }
}
