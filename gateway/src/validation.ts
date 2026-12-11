import { parse as parseYaml } from 'yaml'
import { z } from 'zod'
import { isValidAlbumChapter, normalizeTrackPath } from '../../config/albums'
import { scanContentSecurity } from '../../scripts/lib/sanitizer'
import { HttpError } from './types'

const coerceIsoDate = z.preprocess((val) => {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10)
  }
  return typeof val === 'string' ? val.trim() : val
}, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期必须为 ISO 8601 格式 (YYYY-MM-DD)'))

export const FrontmatterSchema = z
  .object({
    title: z.string().trim().min(1, 'title 不能为空'),
    album: z.enum(['works', 'arsenal', 'notes', 'off-duty', 'samples']),
    chapter: z.string().trim().min(1, 'chapter 不能为空'),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug 仅允许小写字母、数字与连字符'),
    layout: z.enum(['article', 'report', 'showcase', 'skill', 'sample']),
    summary: z
      .string()
      .trim()
      .min(20, 'summary 至少 20 个字符（建议 50 至 120 字）')
      .max(200, 'summary 不得超过 200 个字符（建议 50 至 120 字）'),
    tags: z.array(z.string().trim().min(1)).min(1, 'tags 至少需要 1 个标签'),
    authorType: z.enum(['human', 'agent']),
    authorName: z.string().trim().min(1, 'authorName 不能为空'),
    reviewer: z.string().trim().min(1).optional(),
    visibility: z.enum(['public', 'private-card']),
    cover: z.string().trim().min(1).optional(),
    coverAlt: z.string().trim().min(1).optional(),
    sourceUrl: z
      .string()
      .trim()
      .url('sourceUrl 必须是合法 URL')
      .refine((u) => /^https?:\/\//.test(u), 'sourceUrl 仅支持 http/https 协议')
      .optional(),
    relatedTracks: z.array(z.string().trim().min(1)).optional(),
    createdAt: coerceIsoDate,
    updatedAt: coerceIsoDate.optional(),
    applicableAgents: z.array(z.string().trim().min(1)).optional(),
    demoUrl: z
      .string()
      .trim()
      .url('demoUrl 必须是合法 URL')
      .refine((u) => /^https?:\/\//.test(u), 'demoUrl 仅支持 http/https 协议')
      .optional(),
    repoUrl: z
      .string()
      .trim()
      .url('repoUrl 必须是合法 URL')
      .refine((u) => /^https?:\/\//.test(u), 'repoUrl 仅支持 http/https 协议')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (!isValidAlbumChapter(data.album, data.chapter)) {
      ctx.addIssue({
        code: 'custom',
        path: ['chapter'],
        message: `专辑 "${data.album}" 下不存在已注册章节 "${data.chapter}"`,
      })
    }
    if (data.authorType === 'agent' && !data.reviewer) {
      ctx.addIssue({
        code: 'custom',
        path: ['reviewer'],
        message: '当 authorType 为 agent 时，reviewer（审阅人）为必填项',
      })
    }
    if (data.cover) {
      if (data.cover.includes('..') || data.cover.startsWith('/') || !data.cover.startsWith('assets/')) {
        ctx.addIssue({
          code: 'custom',
          path: ['cover'],
          message: 'cover 必须使用投稿包内的相对路径，例如 assets/cover.webp',
        })
      }
      if (!data.coverAlt) {
        ctx.addIssue({
          code: 'custom',
          path: ['coverAlt'],
          message: '存在 cover 时，coverAlt（无障碍描述）为必填项',
        })
      }
    }
    if (data.layout === 'sample' && !data.sourceUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['sourceUrl'],
        message: 'sample 版式必须提供 sourceUrl 外部链接',
      })
    }
  })

export type TrackFrontmatter = z.infer<typeof FrontmatterSchema>

const REPORT_REQUIRED_SECTIONS = ['原任务是什么', '我做了什么', '怎么验证的', '还剩什么'] as const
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
      ? { relatedTracks: Array.from(new Set(schemaResult.data.relatedTracks.map(normalizeTrackPath))) }
      : {}),
  }

  if (frontmatter.layout === 'report') {
    const headings = Array.from(body.matchAll(/^#{1,4}\s+(.+)$/gm)).map((m) => m[1].trim())
    const missing = REPORT_REQUIRED_SECTIONS.filter((req) => !headings.some((h) => h.includes(req)))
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
