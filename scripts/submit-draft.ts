import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validateSingleTrackDir } from './lib/content-loader'
import { processSubmissionMedia, type MediaProcessResult } from './lib/media'
import type { IndexEntry, TrackFrontmatter } from './lib/schema'

export interface PrepareResult {
  submissionDir: string
  frontmatter: TrackFrontmatter
  media: MediaProcessResult
  warnings: string[]
  files: { relPosixPath: string; absPath: string }[]
}

export interface PushOptions {
  dryRun?: boolean
  localDraftDir?: string
  gateway?: string
  agentToken?: string
  overwrite?: boolean
  repo?: string
  base?: string
  branch?: string
  pat?: string
}

export interface PushResult {
  mode: 'dry-run' | 'local-draft' | 'github-pr' | 'gateway-pr'
  branchName: string
  indexEntry: IndexEntry
  committedPaths: string[]
  prUrl?: string
  localTargetDir?: string
}

function collectSubmissionFiles(
  submissionDir: string,
  frontmatter: TrackFrontmatter,
): { relPosixPath: string; absPath: string }[] {
  const draftPrefix = `drafts/${frontmatter.album}/${frontmatter.chapter}/${frontmatter.slug}`
  const files: { relPosixPath: string; absPath: string }[] = [
    {
      relPosixPath: `${draftPrefix}/article.md`,
      absPath: path.join(submissionDir, 'article.md'),
    },
  ]
  const assetsDir = path.join(submissionDir, 'assets')
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
      if (entry.isFile()) {
        files.push({
          relPosixPath: `${draftPrefix}/assets/${entry.name}`,
          absPath: path.join(assetsDir, entry.name),
        })
      }
    }
  }
  return files
}

export async function prepareSubmission(rawDir: string): Promise<PrepareResult> {
  const submissionDir = path.resolve(rawDir)
  if (!fs.existsSync(submissionDir)) {
    throw new Error(`投稿目录不存在: ${submissionDir}`)
  }

  const media = await processSubmissionMedia(submissionDir)
  const validation = validateSingleTrackDir(submissionDir, { requireDirectoryMatch: false })
  const warnings = [...media.warnings, ...validation.warnings]

  if (validation.errors.length > 0 || !validation.track) {
    const formatted = validation.errors.map((e) => `  - ${e}`).join('\n')
    throw new Error(`投稿包校验失败：\n${formatted}`)
  }

  const files = collectSubmissionFiles(submissionDir, validation.track.frontmatter)
  return {
    submissionDir,
    frontmatter: validation.track.frontmatter,
    media,
    warnings,
    files,
  }
}

function upsertIndexEntries(existing: IndexEntry[], nextEntry: IndexEntry): IndexEntry[] {
  const filtered = existing.filter((item) => item.id !== nextEntry.id)
  return [nextEntry, ...filtered].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
  )
}

function buildDraftIndexEntry(fm: TrackFrontmatter): IndexEntry {
  return {
    id: `${fm.album}/${fm.chapter}/${fm.slug}`,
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
    status: 'draft',
    updatedAt: fm.updatedAt ?? fm.createdAt,
    contentPath: `drafts/${fm.album}/${fm.chapter}/${fm.slug}/article.md`,
    ...(fm.relatedTracks?.length ? { relatedTracks: fm.relatedTracks } : {}),
  }
}

function loadJsonConfigFiles(filenames: string[], repoRoot = process.cwd()): Record<string, string> {
  let merged: Record<string, string> = {}
  for (const name of filenames) {
    for (const dir of [os.homedir(), repoRoot]) {
      const candidate = path.join(dir, name)
      if (fs.existsSync(candidate)) {
        try {
          merged = { ...merged, ...(JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Record<string, string>) }
        } catch {
          // Ignore malformed optional local config
        }
      }
    }
  }
  return merged
}

function loadDraftConfig(repoRoot = process.cwd()): {
  repo?: string
  pat?: string
  base?: string
  gatewayUrl?: string
  agentToken?: string
} {
  const fileCfg = loadJsonConfigFiles(['.zeppeli-draft.json', '.zeppeli-showcase.json'], repoRoot)
  return {
    repo: process.env.DRAFT_REPO || fileCfg.repo,
    pat: process.env.DRAFT_GITHUB_PAT || fileCfg.pat,
    base: process.env.DRAFT_BASE_BRANCH || fileCfg.base || 'main',
    gatewayUrl: process.env.SHOWCASE_GATEWAY_URL || fileCfg.gatewayUrl,
    agentToken: process.env.SHOWCASE_AGENT_TOKEN || fileCfg.agentToken,
  }
}

async function githubRequest<T>(
  endpoint: string,
  pat: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${pat}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'zeppeli-showcase-cli',
      ...(init.headers ?? {}),
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`GitHub API ${res.status} (${endpoint}): ${text}`)
  }
  return (await res.json()) as T
}

async function pushToGitHubAtomicPr(
  prepared: PrepareResult,
  indexEntry: IndexEntry,
  options: { repo: string; pat: string; base: string; branchName: string },
): Promise<{ prUrl: string; committedPaths: string[] }> {
  const [owner, repoName] = options.repo.split('/')
  if (!owner || !repoName) {
    throw new Error(`非法仓库格式 "${options.repo}"，应为 owner/repo`)
  }
  const basePrefix = `/repos/${owner}/${repoName}`

  const refData = await githubRequest<{ object: { sha: string } }>(
    `${basePrefix}/git/ref/heads/${encodeURIComponent(options.base)}`,
    options.pat,
  )
  const baseCommitSha = refData.object.sha

  const commitData = await githubRequest<{ tree: { sha: string } }>(
    `${basePrefix}/git/commits/${baseCommitSha}`,
    options.pat,
  )
  const baseTreeSha = commitData.tree.sha

  let existingIndex: IndexEntry[] = []
  try {
    const indexRes = await githubRequest<{ content: string; encoding: string }>(
      `${basePrefix}/contents/index.json?ref=${encodeURIComponent(options.base)}`,
      options.pat,
    )
    const decoded = Buffer.from(indexRes.content, 'base64').toString('utf-8')
    existingIndex = JSON.parse(decoded) as IndexEntry[]
  } catch (err) {
    const msg = (err as Error).message
    if (!msg.includes('404')) throw err
  }

  const nextIndex = upsertIndexEntries(existingIndex, indexEntry)
  const indexContent = JSON.stringify(nextIndex, null, 2) + '\n'

  const treeItems: { path: string; mode: '100644'; type: 'blob'; sha: string }[] = []

  for (const file of prepared.files) {
    const base64Content = fs.readFileSync(file.absPath).toString('base64')
    const blob = await githubRequest<{ sha: string }>(`${basePrefix}/git/blobs`, options.pat, {
      method: 'POST',
      body: JSON.stringify({ content: base64Content, encoding: 'base64' }),
    })
    treeItems.push({ path: file.relPosixPath, mode: '100644', type: 'blob', sha: blob.sha })
  }

  const indexBlob = await githubRequest<{ sha: string }>(`${basePrefix}/git/blobs`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      content: Buffer.from(indexContent, 'utf-8').toString('base64'),
      encoding: 'base64',
    }),
  })
  treeItems.push({ path: 'index.json', mode: '100644', type: 'blob', sha: indexBlob.sha })

  const treeRes = await githubRequest<{ sha: string }>(`${basePrefix}/git/trees`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeItems,
    }),
  })

  const fm = prepared.frontmatter
  const commitMessage = `draft(${fm.album}/${fm.chapter}): ${fm.title} [${fm.slug}]`
  const newCommit = await githubRequest<{ sha: string }>(`${basePrefix}/git/commits`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      message: commitMessage,
      tree: treeRes.sha,
      parents: [baseCommitSha],
    }),
  })

  await githubRequest(`${basePrefix}/git/refs`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      ref: `refs/heads/${options.branchName}`,
      sha: newCommit.sha,
    }),
  })

  const prBody = [
    `## 投稿摘要`,
    `- **标题**：${fm.title}`,
    `- **归属**：\`${fm.album}/${fm.chapter}/${fm.slug}\` (版式: \`${fm.layout}\`)`,
    `- **作者**：${fm.authorName} (${fm.authorType})${fm.reviewer ? ` / 审阅: ${fm.reviewer}` : ''}`,
    `- **可见性**：\`${fm.visibility}\``,
    `- **摘要**：${fm.summary}`,
    ``,
    `## 自动化防线检查`,
    `- [x] Frontmatter & 专辑章节注册表校验通过`,
    `- [x] 确定性敏感信息正则扫描通过`,
    `- [x] 媒体资源已压缩为 WebP 并以单次原子提交写入`,
  ].join('\n')

  const prRes = await githubRequest<{ html_url: string }>(`${basePrefix}/pulls`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      title: `[Draft] ${fm.title} (${fm.album}/${fm.chapter})`,
      head: options.branchName,
      base: options.base,
      body: prBody,
    }),
  })

  return {
    prUrl: prRes.html_url,
    committedPaths: treeItems.map((i) => i.path),
  }
}

export async function pushToGateway(
  prepared: PrepareResult,
  options: { gatewayUrl: string; agentToken: string; overwrite?: boolean },
): Promise<PushResult> {
  const endpoint = `${options.gatewayUrl.replace(/\/+$/, '')}/drafts`
  const form = new FormData()
  const articlePath = path.join(prepared.submissionDir, 'article.md')
  form.set('article', fs.readFileSync(articlePath, 'utf-8'))
  if (options.overwrite) {
    form.set('overwrite', 'true')
  }

  const assetsDir = path.join(prepared.submissionDir, 'assets')
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const buf = fs.readFileSync(path.join(assetsDir, entry.name))
      const mime = entry.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'application/octet-stream'
      form.append('assets', new Blob([buf], { type: mime }), entry.name)
    }
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.agentToken}`,
    },
    body: form,
  })

  const body = (await res.json()) as {
    ok?: boolean
    prUrl?: string
    branchName?: string
    indexEntry?: IndexEntry
    committedPaths?: string[]
    error?: { code?: string; message?: string }
  }

  if (!res.ok || !body.ok || !body.indexEntry || !body.branchName || !body.committedPaths) {
    throw new Error(
      `Gateway POST /drafts 失败 (${res.status} ${body.error?.code || ''}): ${body.error?.message || res.statusText}`,
    )
  }

  return {
    mode: 'gateway-pr',
    branchName: body.branchName,
    indexEntry: body.indexEntry,
    committedPaths: body.committedPaths,
    prUrl: body.prUrl,
  }
}

export async function pushSubmission(rawDir: string, options: PushOptions = {}): Promise<PushResult> {
  const prepared = await prepareSubmission(rawDir)
  const fm = prepared.frontmatter
  const indexEntry = buildDraftIndexEntry(fm)
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const branchName = options.branch || `draft/${fm.album}-${fm.slug}-${stamp}`

  if (options.dryRun) {
    return {
      mode: 'dry-run',
      branchName,
      indexEntry,
      committedPaths: [...prepared.files.map((f) => f.relPosixPath), 'index.json'],
    }
  }

  if (options.localDraftDir) {
    const draftRoot = path.resolve(options.localDraftDir)
    fs.mkdirSync(draftRoot, { recursive: true })
    for (const file of prepared.files) {
      const targetPath = path.join(draftRoot, ...file.relPosixPath.split('/'))
      fs.mkdirSync(path.dirname(targetPath), { recursive: true })
      fs.copyFileSync(file.absPath, targetPath)
    }

    const indexPath = path.join(draftRoot, 'index.json')
    let existing: IndexEntry[] = []
    if (fs.existsSync(indexPath)) {
      existing = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as IndexEntry[]
    }
    const nextIndex = upsertIndexEntries(existing, indexEntry)
    fs.writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2) + '\n', 'utf-8')

    return {
      mode: 'local-draft',
      branchName,
      indexEntry,
      committedPaths: [...prepared.files.map((f) => f.relPosixPath), 'index.json'],
      localTargetDir: path.join(draftRoot, 'drafts', fm.album, fm.chapter, fm.slug),
    }
  }

  const cfg = loadDraftConfig()
  const gatewayUrl = options.gateway || cfg.gatewayUrl
  const agentToken = options.agentToken || cfg.agentToken
  if (gatewayUrl && agentToken && !options.repo && !options.pat) {
    return pushToGateway(prepared, {
      gatewayUrl,
      agentToken,
      overwrite: options.overwrite,
    })
  }

  const repo = options.repo || cfg.repo
  const pat = options.pat || cfg.pat
  const base = options.base || cfg.base || 'main'

  if (!repo || !pat) {
    throw new Error(
      '未配置 Gateway (SHOWCASE_GATEWAY_URL + SHOWCASE_AGENT_TOKEN) 或私有草稿仓凭据 (DRAFT_REPO + DRAFT_GITHUB_PAT)。本地验证可加 --local-draft-dir .drafts-local 或 --dry-run。',
    )
  }

  const { prUrl, committedPaths } = await pushToGitHubAtomicPr(prepared, indexEntry, {
    repo,
    pat,
    base,
    branchName,
  })

  return {
    mode: 'github-pr',
    branchName,
    indexEntry,
    committedPaths,
    prUrl,
  }
}

function parseCliArgs(argv: string[]) {
  const [command, targetDir, ...rest] = argv
  const options: PushOptions = {}
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--overwrite') options.overwrite = true
    else if (arg === '--local-draft-dir') options.localDraftDir = rest[++i]
    else if (arg === '--gateway') options.gateway = rest[++i]
    else if (arg === '--agent-token') options.agentToken = rest[++i]
    else if (arg === '--repo') options.repo = rest[++i]
    else if (arg === '--base') options.base = rest[++i]
    else if (arg === '--branch') options.branch = rest[++i]
  }
  return { command, targetDir, options }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  const { command, targetDir, options } = parseCliArgs(process.argv.slice(2))
  if (!command || !targetDir || !['prepare', 'push'].includes(command)) {
    console.error(
      '用法:\n  npm run submit -- prepare <submissionDir>\n  npm run submit -- push <submissionDir> [--dry-run | --local-draft-dir .drafts-local | --gateway <url> | --repo owner/repo]',
    )
    process.exit(1)
  }

  try {
    if (command === 'prepare') {
      const res = await prepareSubmission(targetDir)
      for (const w of res.warnings) console.warn(`[WARN] ${w}`)
      console.log(`[OK] 投稿包预处理完成 (${res.frontmatter.album}/${res.frontmatter.chapter}/${res.frontmatter.slug})`)
      console.log(`  - 图片处理: ${res.media.processed.length} 张 WebP`)
      console.log(`  - 文件清单: ${res.files.map((f) => f.relPosixPath).join(', ')}`)
    } else {
      const res = await pushSubmission(targetDir, options)
      console.log(`[OK] 投递完成 (${res.mode})`)
      console.log(`  - 分支: ${res.branchName}`)
      console.log(`  - 原子文件清单:\n${res.committedPaths.map((p) => `      * ${p}`).join('\n')}`)
      if (res.localTargetDir) console.log(`  - 本地草稿路径: ${res.localTargetDir}`)
      if (res.prUrl) console.log(`  - PR 地址: ${res.prUrl}`)
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
