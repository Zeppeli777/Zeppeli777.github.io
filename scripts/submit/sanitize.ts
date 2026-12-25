import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import type { TrackFrontmatter } from '../../shared/schema'
import { validateSingleTrackDir } from '../lib/content-loader'
import { scanContentSecurity, type SecurityFinding } from '../lib/sanitizer'

/**
 * Runs deterministic secret, local path, and markup security scans on submissionDir/article.md.
 */
export function scanSubmissionArticle(submissionDir: string): SecurityFinding[] {
  const articlePath = path.join(submissionDir, 'article.md')
  if (!fs.existsSync(articlePath)) {
    throw new Error(`投稿目录缺少 article.md: ${submissionDir}`)
  }
  const rawText = fs.readFileSync(articlePath, 'utf-8')
  const parsed = matter(rawText)
  return scanContentSecurity(rawText, parsed.content)
}

/**
 * Validates frontmatter schema, report 4-section headings, security scan, and asset references.
 */
export function verifySubmissionPackage(submissionDir: string): {
  frontmatter: TrackFrontmatter
  warnings: string[]
} {
  const validation = validateSingleTrackDir(submissionDir, { requireDirectoryMatch: false })
  if (validation.errors.length > 0 || !validation.track) {
    const formatted = validation.errors.map((e) => `  - ${e}`).join('\n')
    throw new Error(`投稿包校验失败：\n${formatted}`)
  }
  return {
    frontmatter: validation.track.frontmatter,
    warnings: validation.warnings,
  }
}
