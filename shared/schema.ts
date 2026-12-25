import { z } from 'zod'
import { isValidAlbumChapter, normalizeTrackPath, type AlbumId, type TrackLayout } from '../config/albums'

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

export interface TocItem {
  id: string
  level: 2 | 3
  text: string
}

export interface RelatedTrackRef {
  routePath: string
  title: string
  album: AlbumId
  chapter: string
  slug: string
  layout: TrackLayout
  summary: string
}

export interface IndexEntry {
  id: string
  title: string
  album: AlbumId
  chapter: string
  slug: string
  layout: TrackLayout
  authorType: 'human' | 'agent'
  authorName: string
  reviewer?: string
  visibility: 'public' | 'private-card'
  tags: string[]
  summary: string
  status: 'draft' | 'published'
  updatedAt: string
  contentPath: string
  relatedTracks?: string[]
}

export interface RenderedTrack {
  id: string
  routePath: string
  contentPath: string
  frontmatter: TrackFrontmatter
  coverUrl: string
  coverAlt: string
  html: string
  toc: TocItem[]
  readingMinutes: number
  relatedTrackRefs: RelatedTrackRef[]
  referencedBy: RelatedTrackRef[]
}

export const REPORT_REQUIRED_SECTIONS = [
  '原任务是什么',
  '我做了什么',
  '怎么验证的',
  '还剩什么',
] as const

export function validateReportSections(markdownBody: string): string[] {
  const headings = Array.from(markdownBody.matchAll(/^#{1,4}\s+(.+)$/gm)).map((m) =>
    m[1].trim(),
  )
  const missing: string[] = []
  for (const required of REPORT_REQUIRED_SECTIONS) {
    const found = headings.some((h) => h.includes(required))
    if (!found) {
      missing.push(required)
    }
  }
  return missing
}

export function normalizeRelatedTracks(tracks?: string[]): string[] {
  if (!tracks?.length) return []
  return Array.from(new Set(tracks.map((item) => normalizeTrackPath(item))))
}

export function buildIndexEntry(fm: TrackFrontmatter, status: 'draft' | 'published'): IndexEntry {
  const id = `${fm.album}/${fm.chapter}/${fm.slug}`
  const prefix = status === 'draft' ? 'drafts' : 'content'
  return {
    id,
    title: fm.title,
    album: fm.album,
    chapter: fm.chapter,
    slug: fm.slug,
    layout: fm.layout,
    authorType: fm.authorType,
    authorName: fm.authorName,
    ...(fm.reviewer ? { reviewer: fm.reviewer } : {}),
    visibility: fm.visibility,
    tags: fm.tags,
    summary: fm.summary,
    status,
    updatedAt: fm.updatedAt ?? fm.createdAt,
    contentPath: `${prefix}/${id}/article.md`,
    ...(fm.relatedTracks?.length ? { relatedTracks: fm.relatedTracks } : {}),
  }
}

export function upsertIndexEntries(existing: IndexEntry[], nextEntry: IndexEntry): IndexEntry[] {
  const filtered = existing.filter((item) => item.id !== nextEntry.id)
  return [nextEntry, ...filtered].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
  )
}
