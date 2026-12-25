import fs from 'node:fs'
import path from 'node:path'
import type { TrackFrontmatter } from '../../shared/schema'
import { processSubmissionMedia, type MediaProcessResult } from '../lib/media'
import type { SubmissionFile } from './types'

export type { MediaProcessResult }

const MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/**
 * Compresses submission images to WebP and rewrites local asset references in article.md.
 */
export async function compressSubmissionMedia(submissionDir: string): Promise<MediaProcessResult> {
  return processSubmissionMedia(submissionDir)
}

/**
 * Lists asset files inside submissionDir/assets with resolved MIME types.
 */
export function listSubmissionAssets(
  submissionDir: string,
): Array<{ name: string; absPath: string; mime: string }> {
  const assetsDir = path.join(submissionDir, 'assets')
  if (!fs.existsSync(assetsDir)) return []
  const assets: Array<{ name: string; absPath: string; mime: string }> = []
  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const ext = path.extname(entry.name).toLowerCase()
    assets.push({
      name: entry.name,
      absPath: path.join(assetsDir, entry.name),
      mime: MIME_BY_EXT[ext] ?? 'application/octet-stream',
    })
  }
  return assets
}

/**
 * Collects article.md and all submission assets mapped to their draft repository paths.
 */
export function collectSubmissionFiles(
  submissionDir: string,
  frontmatter: TrackFrontmatter,
): SubmissionFile[] {
  const draftPrefix = `drafts/${frontmatter.album}/${frontmatter.chapter}/${frontmatter.slug}`
  const files: SubmissionFile[] = [
    {
      relPosixPath: `${draftPrefix}/article.md`,
      absPath: path.join(submissionDir, 'article.md'),
    },
  ]
  for (const asset of listSubmissionAssets(submissionDir)) {
    files.push({
      relPosixPath: `${draftPrefix}/assets/${asset.name}`,
      absPath: asset.absPath,
    })
  }
  return files
}
