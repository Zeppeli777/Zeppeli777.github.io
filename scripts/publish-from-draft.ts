import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildContent } from './build-content'
import { validateSingleTrackDir } from './lib/content-loader'

export interface PublishOptions {
  fromPr?: number
  repo?: string
  pat?: string
  dryRun?: boolean
}

function loadDraftConfig(repoRoot = process.cwd()): { repo?: string; pat?: string } {
  const candidates = [
    path.join(repoRoot, '.zeppeli-draft.json'),
    path.join(os.homedir(), '.zeppeli-draft.json'),
  ]
  let fileCfg: { repo?: string; pat?: string } = {}
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        fileCfg = { ...fileCfg, ...(JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Record<string, string>) }
      } catch {
        // Ignore malformed optional config
      }
    }
  }
  return {
    repo: process.env.DRAFT_REPO || fileCfg.repo || 'Zeppeli777/zeppeli-showcase-drafts',
    pat: process.env.DRAFT_GITHUB_PAT || fileCfg.pat,
  }
}

function resolveGitHubToken(explicitPat?: string, repoRoot = process.cwd()): string {
  const cfg = loadDraftConfig(repoRoot)
  if (explicitPat) return explicitPat
  if (cfg.pat) return cfg.pat
  try {
    const token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    if (token) return token
  } catch {
    // Fallback below
  }
  throw new Error('缺少 GitHub 凭证：请设置 DRAFT_GITHUB_PAT、.zeppeli-draft.json 或先登录 gh auth login')
}

async function githubJson<T>(endpoint: string, token: string): Promise<T> {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'zeppeli-showcase-publish-cli',
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`GitHub API ${res.status} (${endpoint}): ${text}`)
  }
  return (await res.json()) as T
}

async function downloadPrTrackToTemp(
  prNumber: number,
  repo: string,
  token: string,
): Promise<{ tempRoot: string; trackDir: string; expectedPrefix: string }> {
  const [owner, repoName] = repo.split('/')
  if (!owner || !repoName) {
    throw new Error(`非法仓库格式 "${repo}"，应为 owner/repo`)
  }
  const basePrefix = `/repos/${owner}/${repoName}`
  const prData = await githubJson<{ head: { sha: string }; title: string; state: string }>(
    `${basePrefix}/pulls/${prNumber}`,
    token,
  )
  const prFiles = await githubJson<Array<{ filename: string; sha: string; status: string }>>(
    `${basePrefix}/pulls/${prNumber}/files?per_page=100`,
    token,
  )

  const matched = prFiles
    .filter((f) => f.status !== 'removed')
    .map((f) => ({
      file: f,
      match: f.filename.match(/^drafts\/([^/]+)\/([^/]+)\/([^/]+)\/(article\.md|assets\/[^/]+)$/),
    }))
    .filter((item): item is { file: { filename: string; sha: string; status: string }; match: RegExpMatchArray } =>
      Boolean(item.match),
    )

  if (matched.length === 0) {
    throw new Error(`PR #${prNumber} 中未找到 drafts/{album}/{chapter}/{slug}/article.md 或 assets/* 变更文件`)
  }

  const trackPrefixes = new Set(matched.map((m) => `drafts/${m.match[1]}/${m.match[2]}/${m.match[3]}`))
  if (trackPrefixes.size > 1) {
    throw new Error(`PR #${prNumber} 包含多个草稿目录，请单独发布: ${Array.from(trackPrefixes).join(', ')}`)
  }

  const expectedPrefix = Array.from(trackPrefixes)[0]
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), `zeppeli-pr-${prNumber}-`))
  const trackDir = path.join(tempRoot, 'submission')
  fs.mkdirSync(trackDir, { recursive: true })

  for (const { file, match } of matched) {
    const relInsideTrack = match[4]
    const blob = await githubJson<{ content: string; encoding: string }>(
      `${basePrefix}/git/blobs/${file.sha}`,
      token,
    )
    const buf = Buffer.from(blob.content.replace(/\n/g, ''), blob.encoding === 'base64' ? 'base64' : 'utf-8')
    const targetPath = path.join(trackDir, ...relInsideTrack.split('/'))
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.writeFileSync(targetPath, buf)
  }

  return { tempRoot, trackDir, expectedPrefix }
}

export async function publishFromDraft(
  sourceDir: string,
  repoRoot = process.cwd(),
  options: { dryRun?: boolean } = {},
): Promise<{ destDir: string; routePath: string; dryRun: boolean; files: string[] }> {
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
  const files = ['article.md']
  const srcAssets = path.join(absSource, 'assets')
  if (fs.existsSync(srcAssets)) {
    for (const entry of fs.readdirSync(srcAssets, { withFileTypes: true })) {
      if (entry.isFile()) files.push(`assets/${entry.name}`)
    }
  }

  if (options.dryRun) {
    return { destDir, routePath: check.track.routePath, dryRun: true, files }
  }

  fs.mkdirSync(destDir, { recursive: true })
  fs.copyFileSync(path.join(absSource, 'article.md'), path.join(destDir, 'article.md'))
  const destAssets = path.join(destDir, 'assets')
  if (fs.existsSync(destAssets)) {
    fs.rmSync(destAssets, { recursive: true, force: true })
  }
  if (fs.existsSync(srcAssets)) {
    fs.cpSync(srcAssets, destAssets, { recursive: true })
  }

  await buildContent(repoRoot)
  return { destDir, routePath: check.track.routePath, dryRun: false, files }
}

export async function publishFromPr(
  options: PublishOptions & { fromPr: number },
  repoRoot = process.cwd(),
): Promise<{ destDir: string; routePath: string; dryRun: boolean; files: string[]; repo: string }> {
  const cfg = loadDraftConfig(repoRoot)
  const repo = options.repo || cfg.repo || 'Zeppeli777/zeppeli-showcase-drafts'
  const token = resolveGitHubToken(options.pat, repoRoot)

  const { tempRoot, trackDir, expectedPrefix } = await downloadPrTrackToTemp(options.fromPr, repo, token)
  try {
    const res = await publishFromDraft(trackDir, repoRoot, { dryRun: options.dryRun })
    const expectedRoute = `/${expectedPrefix.replace(/^drafts\//, '')}/`
    if (res.routePath !== expectedRoute) {
      throw new Error(`PR 目录 (${expectedPrefix}) 与 Frontmatter 路由 (${res.routePath}) 不一致`)
    }
    return { ...res, repo }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

function parseCliArgs(argv: string[]): { localDir?: string; options: PublishOptions } {
  const options: PublishOptions = {}
  let localDir: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--from-pr') {
      const val = Number(argv[++i])
      if (!Number.isInteger(val) || val <= 0) {
        throw new Error('--from-pr 需要正整数 PR 编号')
      }
      options.fromPr = val
    } else if (arg === '--repo') {
      options.repo = argv[++i]
    } else if (arg === '--pat') {
      options.pat = argv[++i]
    } else if (arg === '--dry-run') {
      options.dryRun = true
    } else if (!arg.startsWith('-')) {
      localDir = arg
    }
  }
  return { localDir, options }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  try {
    const { localDir, options } = parseCliArgs(process.argv.slice(2))
    if (!options.fromPr && !localDir) {
      console.error(
        '用法:\n  npm run publish -- <approvedSubmissionDir> [--dry-run]\n  npm run publish -- --from-pr <PR_NUMBER> [--repo owner/repo] [--dry-run]',
      )
      process.exit(1)
    }

    if (options.fromPr) {
      const res = await publishFromPr({ ...options, fromPr: options.fromPr })
      const prefix = res.dryRun ? '[DRY-RUN]' : '[OK]'
      console.log(
        `${prefix} PR #${options.fromPr} (${res.repo}) 校验${res.dryRun ? '通过，待发布路由' : '并已发布至'} ${res.destDir} (路由 ${res.routePath})`,
      )
      console.log(`  - 文件清单: ${res.files.join(', ')}`)
    } else {
      const res = await publishFromDraft(localDir!, process.cwd(), { dryRun: options.dryRun })
      const prefix = res.dryRun ? '[DRY-RUN]' : '[OK]'
      console.log(`${prefix} ${res.dryRun ? '校验通过，待发布至' : '已审核发布至'} ${res.destDir} (路由 ${res.routePath})`)
      console.log(`  - 文件清单: ${res.files.join(', ')}`)
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
