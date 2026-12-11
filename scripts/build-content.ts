import fs from 'node:fs'
import path from 'node:path'
import { ALBUMS, getAlbum, normalizeTrackPath } from '../config/albums'
import { loadAndValidateContent } from './lib/content-loader'
import { renderSafeMarkdown } from './lib/markdown'
import type { IndexEntry, RelatedTrackRef, RenderedTrack } from './lib/schema'

function cleanGeneratedPublicDirs(publicDir: string) {
  for (const album of ALBUMS) {
    const albumPublicDir = path.join(publicDir, album.id)
    if (fs.existsSync(albumPublicDir)) {
      fs.rmSync(albumPublicDir, { recursive: true, force: true })
    }
  }
}

function copyTrackAssets(trackDir: string, publicDir: string, album: string, chapter: string, slug: string) {
  const srcAssets = path.join(trackDir, 'assets')
  if (!fs.existsSync(srcAssets)) return
  const destAssets = path.join(publicDir, album, chapter, slug, 'assets')
  fs.mkdirSync(destAssets, { recursive: true })
  fs.cpSync(srcAssets, destAssets, { recursive: true })
}

export async function buildContent(repoRoot = process.cwd()): Promise<{
  tracks: RenderedTrack[]
  index: IndexEntry[]
}> {
  const validation = loadAndValidateContent(repoRoot)
  for (const warning of validation.warnings) {
    console.warn(`[WARN] ${warning}`)
  }
  if (validation.errors.length > 0) {
    console.error(`\n[ERROR] 内容构建中止，共 ${validation.errors.length} 处错误：`)
    for (const err of validation.errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }

  const publicDir = path.join(repoRoot, 'public')
  const generatedDir = path.join(repoRoot, 'src', 'generated')
  fs.mkdirSync(publicDir, { recursive: true })
  fs.mkdirSync(generatedDir, { recursive: true })
  cleanGeneratedPublicDirs(publicDir)

  const trackByRoute = new Map<string, (typeof validation.tracks)[number]>()
  for (const t of validation.tracks) {
    trackByRoute.set(t.routePath, t)
  }

  const reverseMap = new Map<string, RelatedTrackRef[]>()
  for (const t of validation.tracks) {
    const refSummary: RelatedTrackRef = {
      routePath: t.routePath,
      title: t.frontmatter.title,
      album: t.frontmatter.album,
      chapter: t.frontmatter.chapter,
      slug: t.frontmatter.slug,
      layout: t.frontmatter.layout,
      summary: t.frontmatter.summary,
    }
    for (const rel of t.frontmatter.relatedTracks ?? []) {
      const target = normalizeTrackPath(rel)
      const list = reverseMap.get(target) ?? []
      list.push(refSummary)
      reverseMap.set(target, list)
    }
  }

  const renderedTracks: RenderedTrack[] = []
  const indexEntries: IndexEntry[] = []

  for (const item of validation.tracks) {
    const fm = item.frontmatter
    const albumMeta = getAlbum(fm.album)!
    const { html, toc, readingMinutes } = await renderSafeMarkdown(item.markdownBody, item.routePath)

    copyTrackAssets(item.dirPath, publicDir, fm.album, fm.chapter, fm.slug)

    const coverUrl = fm.cover
      ? `${item.routePath}${fm.cover.replace(/^\.\//, '')}`
      : albumMeta.defaultCover
    const coverAlt = fm.coverAlt || `${albumMeta.title}专辑默认封面`

    const relatedTrackRefs: RelatedTrackRef[] = (fm.relatedTracks ?? [])
      .map((rel) => trackByRoute.get(normalizeTrackPath(rel)))
      .filter((match): match is NonNullable<typeof match> => Boolean(match))
      .map((match) => ({
        routePath: match.routePath,
        title: match.frontmatter.title,
        album: match.frontmatter.album,
        chapter: match.frontmatter.chapter,
        slug: match.frontmatter.slug,
        layout: match.frontmatter.layout,
        summary: match.frontmatter.summary,
      }))

    const referencedBy = reverseMap.get(item.routePath) ?? []

    renderedTracks.push({
      id: item.id,
      routePath: item.routePath,
      contentPath: item.contentPath,
      frontmatter: fm,
      coverUrl,
      coverAlt,
      html,
      toc,
      readingMinutes,
      relatedTrackRefs,
      referencedBy,
    })

    const updatedAt = fm.updatedAt ?? fm.createdAt
    indexEntries.push({
      id: item.id,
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
      status: 'published',
      updatedAt,
      contentPath: item.contentPath,
      ...(fm.relatedTracks?.length ? { relatedTracks: fm.relatedTracks } : {}),
    })
  }

  renderedTracks.sort((a, b) => {
    const dateA = a.frontmatter.updatedAt ?? a.frontmatter.createdAt
    const dateB = b.frontmatter.updatedAt ?? b.frontmatter.createdAt
    return dateB.localeCompare(dateA) || a.id.localeCompare(b.id)
  })
  indexEntries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))

  fs.writeFileSync(
    path.join(generatedDir, 'tracks.json'),
    JSON.stringify(renderedTracks, null, 2),
    'utf-8',
  )
  fs.writeFileSync(
    path.join(publicDir, 'index.json'),
    JSON.stringify(indexEntries, null, 2),
    'utf-8',
  )

  console.log(
    `[OK] 内容构建完成：已生成 ${renderedTracks.length} 首曲目与 public/index.json（仅轻量索引，无正文）。`,
  )
  return { tracks: renderedTracks, index: indexEntries }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  await buildContent(process.cwd())
}
