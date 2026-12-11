import fs from 'node:fs'
import path from 'node:path'
import { buildContent } from './build-content'
import { validateSingleTrackDir } from './lib/content-loader'

export async function publishFromDraft(
  sourceDir: string,
  repoRoot = process.cwd(),
): Promise<{ destDir: string; routePath: string }> {
  const absSource = path.resolve(sourceDir)
  if (!fs.existsSync(absSource)) {
    throw new Error(`待发布投稿目录不存在: ${absSource}`)
  }

  const check = validateSingleTrackDir(absSource, { requireDirectoryMatch: false })
  for (const w of check.warnings) {
    console.warn(`[WARN] ${w}`)
  }
  if (check.errors.length > 0 || !check.track) {
    throw new Error(`审核校验失败，拒绝发布：\n${check.errors.map((e) => `  - ${e}`).join('\n')}`)
  }

  const fm = check.track.frontmatter
  const destDir = path.join(repoRoot, 'content', fm.album, fm.chapter, fm.slug)
  fs.mkdirSync(destDir, { recursive: true })

  fs.copyFileSync(path.join(absSource, 'article.md'), path.join(destDir, 'article.md'))
  const srcAssets = path.join(absSource, 'assets')
  const destAssets = path.join(destDir, 'assets')
  if (fs.existsSync(destAssets)) {
    fs.rmSync(destAssets, { recursive: true, force: true })
  }
  if (fs.existsSync(srcAssets)) {
    fs.cpSync(srcAssets, destAssets, { recursive: true })
  }

  await buildContent(repoRoot)
  return { destDir, routePath: check.track.routePath }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  const targetDir = process.argv[2]
  if (!targetDir) {
    console.error('用法: npm run publish -- <approvedSubmissionDir>')
    process.exit(1)
  }
  try {
    const res = await publishFromDraft(targetDir)
    console.log(`[OK] 已审核发布至 ${res.destDir} (路由 ${res.routePath})，公开索引已刷新。`)
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
