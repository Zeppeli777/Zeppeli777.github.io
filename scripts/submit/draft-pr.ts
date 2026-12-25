import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { upsertIndexEntries, type IndexEntry, type TrackFrontmatter } from '../../shared/schema'
import { listSubmissionAssets } from './media'
import type { DraftConfig, PrepareResult, PushResult } from './types'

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

/**
 * Loads draft submission config from local JSON files and environment variable overrides.
 */
export function loadDraftConfig(repoRoot = process.cwd()): DraftConfig {
  const fileCfg = loadJsonConfigFiles(['.zeppeli-draft.json', '.zeppeli-showcase.json'], repoRoot)
  return {
    repo: process.env.DRAFT_REPO || fileCfg.repo,
    pat: process.env.DRAFT_GITHUB_PAT || fileCfg.pat,
    base: process.env.DRAFT_BASE_BRANCH || fileCfg.base || 'main',
    gatewayUrl: process.env.SHOWCASE_GATEWAY_URL || fileCfg.gatewayUrl,
    agentToken: process.env.SHOWCASE_AGENT_TOKEN || fileCfg.agentToken,
  }
}

/**
 * Generates the draft branch name from frontmatter or uses an explicit override.
 */
export function buildDraftBranchName(
  frontmatter: TrackFrontmatter,
  explicitBranch?: string,
  now = new Date(),
): string {
  if (explicitBranch) return explicitBranch
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, '')
  return `draft/${frontmatter.album}-${frontmatter.slug}-${stamp}`
}

/**
 * Builds commit message, PR title, and PR markdown summary for a draft submission.
 */
export function buildDraftPrMetadata(fm: TrackFrontmatter): {
  commitMessage: string
  title: string
  body: string
} {
  const commitMessage = `draft(${fm.album}/${fm.chapter}): ${fm.title} [${fm.slug}]`
  const title = `[Draft] ${fm.title} (${fm.album}/${fm.chapter})`
  const body = [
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
  return { commitMessage, title, body }
}

/**
 * Writes prepared submission files and updated index.json into a local draft directory.
 */
export function writeLocalDraft(
  prepared: PrepareResult,
  indexEntry: IndexEntry,
  branchName: string,
  localDraftDir: string,
): PushResult {
  const fm = prepared.frontmatter
  const draftRoot = path.resolve(localDraftDir)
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

/**
 * Submits prepared article and assets via multipart POST /drafts to the Cloudflare Worker gateway.
 */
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

  for (const asset of listSubmissionAssets(prepared.submissionDir)) {
    const buf = fs.readFileSync(asset.absPath)
    form.append('assets', new Blob([buf], { type: asset.mime }), asset.name)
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

/**
 * Creates a single atomic commit via GitHub Git Trees API and opens a draft PR.
 */
export async function pushToGitHubAtomicPr(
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

  const prMeta = buildDraftPrMetadata(prepared.frontmatter)
  const newCommit = await githubRequest<{ sha: string }>(`${basePrefix}/git/commits`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      message: prMeta.commitMessage,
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

  const prRes = await githubRequest<{ html_url: string }>(`${basePrefix}/pulls`, options.pat, {
    method: 'POST',
    body: JSON.stringify({
      title: prMeta.title,
      head: options.branchName,
      base: options.base,
      body: prMeta.body,
    }),
  })

  return {
    prUrl: prRes.html_url,
    committedPaths: treeItems.map((i) => i.path),
  }
}
