import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { getAlbum, normalizeTrackPath } from '../../config/albums'
import { extractMarkdownImageRefs } from './media'
import { scanContentSecurity } from './sanitizer'
import {
  FrontmatterSchema,
  normalizeRelatedTracks,
  validateReportSections,
  type TrackFrontmatter,
} from '../../shared/schema'

export interface ValidatedTrackFile {
  dirPath: string
  articlePath: string
  contentPath: string
  routePath: string
  id: string
  frontmatter: TrackFrontmatter
  markdownBody: string
  warnings: string[]
}

export interface ValidationResult {
  tracks: ValidatedTrackFile[]
  errors: string[]
  warnings: string[]
}

function walkArticleFiles(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return []
  const results: string[] = []
  const stack = [rootDir]
  while (stack.length > 0) {
    const current = stack.pop()!
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
      } else if (entry.isFile() && entry.name === 'article.md') {
        results.push(fullPath)
      }
    }
  }
  return results.sort()
}

export function validateSingleTrackDir(
  trackDir: string,
  options: { requireDirectoryMatch?: boolean; repoRoot?: string } = {},
): { track?: ValidatedTrackFile; errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const articlePath = path.join(trackDir, 'article.md')
  if (!fs.existsSync(articlePath)) {
    return { errors: [`缺少 article.md: ${articlePath}`], warnings }
  }

  const rawText = fs.readFileSync(articlePath, 'utf-8')
  let parsed: matter.GrayMatterFile<string>
  try {
    parsed = matter(rawText)
  } catch (error) {
    return {
      errors: [`YAML Frontmatter 解析失败 (${articlePath}): ${(error as Error).message}`],
      warnings,
    }
  }

  const schemaResult = FrontmatterSchema.safeParse(parsed.data)
  if (!schemaResult.success) {
    for (const issue of schemaResult.error.issues) {
      errors.push(`[${articlePath}] 字段 ${issue.path.join('.') || 'root'}: ${issue.message}`)
    }
    return { errors, warnings }
  }

  const fm = schemaResult.data
  if (fm.summary.length < 50 || fm.summary.length > 120) {
    warnings.push(
      `[${articlePath}] summary 当前为 ${fm.summary.length} 字，建议控制在 50 至 120 字之间以保证卡片与索引可读性`,
    )
  }

  if (fm.layout === 'report') {
    const missingSections = validateReportSections(parsed.content)
    if (missingSections.length > 0) {
      errors.push(
        `[${articlePath}] Agent 述职 (report) 缺少强制四段式标题: ${missingSections.join('、')}`,
      )
    }
  }

  if (options.requireDirectoryMatch && options.repoRoot) {
    const rel = path.relative(path.join(options.repoRoot, 'content'), trackDir).replace(/\\/g, '/')
    const expectedRel = `${fm.album}/${fm.chapter}/${fm.slug}`
    if (rel !== expectedRel) {
      errors.push(
        `[${articlePath}] 目录路径 (${rel}) 与 Frontmatter (album/chapter/slug = ${expectedRel}) 不一致`,
      )
    }
  }

  const securityFindings = scanContentSecurity(rawText, parsed.content)
  for (const finding of securityFindings) {
    errors.push(
      `[${articlePath}:${finding.line}] 安全拦截 (${finding.rule}): ${finding.message} | ${finding.snippet}`,
    )
  }

  const imageRefs = new Set(extractMarkdownImageRefs(parsed.content))
  if (fm.cover) imageRefs.add(fm.cover)

  for (const imgRef of imageRefs) {
    if (/^https?:\/\//i.test(imgRef) || imgRef.startsWith('data:')) {
      errors.push(`[${articlePath}] 禁止引用远程或内联 Data URI 图片: ${imgRef}`)
      continue
    }
    const cleanRef = imgRef.replace(/\\/g, '/').replace(/^\.\//, '')
    if (!cleanRef.startsWith('assets/')) {
      errors.push(`[${articlePath}] 图片必须存放在投稿包 assets/ 目录下: ${imgRef}`)
      continue
    }
    const absImg = path.resolve(trackDir, cleanRef)
    if (!fs.existsSync(absImg)) {
      errors.push(`[${articlePath}] 引用图片缺失: ${cleanRef}`)
      continue
    }
    if (!cleanRef.toLowerCase().endsWith('.webp')) {
      warnings.push(`[${articlePath}] 图片 ${cleanRef} 尚未转为 WebP，请先执行 submit prepare`)
    }
    const stat = fs.statSync(absImg)
    if (stat.size > 300 * 1024) {
      warnings.push(
        `[${articlePath}] 图片 ${cleanRef} 体积 ${(stat.size / 1024).toFixed(1)} KB，建议压缩至 300 KB 以内`,
      )
    }
  }

  const routePath = `/${fm.album}/${fm.chapter}/${fm.slug}/`
  const contentPath = `content/${fm.album}/${fm.chapter}/${fm.slug}/article.md`
  const id = `${fm.album}/${fm.chapter}/${fm.slug}`

  return {
    track: {
      dirPath: trackDir,
      articlePath,
      contentPath,
      routePath,
      id,
      frontmatter: {
        ...fm,
        relatedTracks: normalizeRelatedTracks(fm.relatedTracks),
      },
      markdownBody: parsed.content,
      warnings,
    },
    errors,
    warnings,
  }
}

export function loadAndValidateContent(repoRoot = process.cwd()): ValidationResult {
  const contentRoot = path.join(repoRoot, 'content')
  const articleFiles = walkArticleFiles(contentRoot)
  const tracks: ValidatedTrackFile[] = []
  const errors: string[] = []
  const warnings: string[] = []

  const seenRoutes = new Set<string>()
  const seenSlugsInAlbum = new Map<string, string>()

  for (const articleFile of articleFiles) {
    const dirPath = path.dirname(articleFile)
    const res = validateSingleTrackDir(dirPath, {
      requireDirectoryMatch: true,
      repoRoot,
    })
    errors.push(...res.errors)
    warnings.push(...res.warnings)

    if (res.track) {
      const t = res.track
      if (!getAlbum(t.frontmatter.album)) {
        errors.push(`未知专辑: ${t.frontmatter.album}`)
      }
      if (seenRoutes.has(t.routePath)) {
        errors.push(`重复曲目路由: ${t.routePath}`)
      }
      seenRoutes.add(t.routePath)

      const albumSlugKey = `${t.frontmatter.album}:${t.frontmatter.slug}`
      if (seenSlugsInAlbum.has(albumSlugKey)) {
        errors.push(
          `专辑 "${t.frontmatter.album}" 内存在重复 slug "${t.frontmatter.slug}" (${seenSlugsInAlbum.get(albumSlugKey)} 与 ${t.contentPath})`,
        )
      }
      seenSlugsInAlbum.set(albumSlugKey, t.contentPath)
      tracks.push(t)
    }
  }

  // Verify relatedTracks references resolve cleanly
  for (const track of tracks) {
    for (const relPath of track.frontmatter.relatedTracks ?? []) {
      const normalized = normalizeTrackPath(relPath)
      if (normalized === track.routePath) {
        errors.push(`[${track.articlePath}] relatedTracks 不能指向自身 (${normalized})`)
      } else if (!seenRoutes.has(normalized)) {
        errors.push(`[${track.articlePath}] relatedTracks 引用了不存在的曲目路径: ${normalized}`)
      }
    }
  }

  return { tracks, errors, warnings }
}
