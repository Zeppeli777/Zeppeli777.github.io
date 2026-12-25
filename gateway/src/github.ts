import { buildIndexEntry, upsertIndexEntries } from '../../shared/schema'
import type { ValidatedSubmission } from './validation'
import { HttpError, type AgentIdentity, type IndexEntry } from './types'

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function base64ToUtf8(base64Content: string): string {
  const cleaned = base64Content.replace(/\s+/g, '')
  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder().decode(bytes)
}

async function githubRequest<T>(
  endpoint: string,
  token: string | undefined,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/vnd.github+json')
  headers.set('X-GitHub-Api-Version', '2022-11-28')
  headers.set('User-Agent', 'zeppeli-showcase-gateway')
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(`https://api.github.com${endpoint}`, { ...init, headers })
  if (!res.ok) {
    const bodyText = await res.text()
    throw new HttpError(
      res.status === 404 ? 404 : 502,
      'GITHUB_API_ERROR',
      `GitHub API ${res.status} (${endpoint}): ${bodyText.slice(0, 300)}`,
    )
  }
  return (await res.json()) as T
}

function splitOwnerRepo(repo: string): { owner: string; name: string } {
  const [owner, name] = repo.split('/')
  if (!owner || !name) {
    throw new HttpError(500, 'MISCONFIGURED', `Invalid repository slug "${repo}"`)
  }
  return { owner, name }
}

export async function readRepoTextFile(
  repo: string,
  filePath: string,
  ref: string,
  token?: string,
): Promise<string> {
  const { owner, name } = splitOwnerRepo(repo)
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/')
  if (!token) {
    const encodedRef = ref.split('/').map(encodeURIComponent).join('/')
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/${encodedRef}/${encodedPath}`
    const res = await fetch(rawUrl, {
      headers: { Accept: 'text/plain', 'User-Agent': 'zeppeli-showcase-gateway' },
    })
    if (!res.ok) {
      const bodyText = await res.text()
      throw new HttpError(
        res.status === 404 ? 404 : 502,
        'GITHUB_RAW_ERROR',
        `GitHub raw ${res.status} (${rawUrl}): ${bodyText.slice(0, 300)}`,
      )
    }
    return await res.text()
  }
  const data = await githubRequest<{ content: string; encoding: string }>(
    `/repos/${owner}/${name}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    token,
  )
  if (data.encoding !== 'base64') {
    return data.content
  }
  return base64ToUtf8(data.content)
}

export async function readDraftIndex(repo: string, ref: string, token: string): Promise<IndexEntry[]> {
  try {
    const raw = await readRepoTextFile(repo, 'index.json', ref, token)
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as IndexEntry[]) : []
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) {
      return []
    }
    throw err
  }
}

export async function createAtomicDraftPr(params: {
  repo: string
  baseBranch: string
  pat: string
  agent: AgentIdentity
  submission: ValidatedSubmission
  overwrite: boolean
}): Promise<{
  prUrl: string
  prNumber: number
  branchName: string
  indexEntry: IndexEntry
  committedPaths: string[]
}> {
  const { owner, name } = splitOwnerRepo(params.repo)
  const basePrefix = `/repos/${owner}/${name}`
  const fm = params.submission.frontmatter
  const id = `${fm.album}/${fm.chapter}/${fm.slug}`

  const existingIndex = await readDraftIndex(params.repo, params.baseBranch, params.pat)
  const slugConflict = existingIndex.find(
    (item) => item.album === fm.album && item.slug === fm.slug && item.id !== id,
  )
  if (slugConflict) {
    throw new HttpError(
      409,
      'SLUG_CONFLICT',
      `专辑 "${fm.album}" 中已存在 slug "${fm.slug}" (${slugConflict.id})`,
    )
  }
  const sameIdExists = existingIndex.some((item) => item.id === id)
  if (sameIdExists && !params.overwrite) {
    throw new HttpError(
      409,
      'DRAFT_EXISTS',
      `曲目 "${id}" 已存在。如需更新覆盖，请附带 overwrite=true。`,
    )
  }

  const refData = await githubRequest<{ object: { sha: string } }>(
    `${basePrefix}/git/ref/heads/${encodeURIComponent(params.baseBranch)}`,
    params.pat,
  )
  const baseCommitSha = refData.object.sha

  const commitData = await githubRequest<{ tree: { sha: string } }>(
    `${basePrefix}/git/commits/${baseCommitSha}`,
    params.pat,
  )
  const baseTreeSha = commitData.tree.sha

  const draftPrefix = `drafts/${fm.album}/${fm.chapter}/${fm.slug}`
  const indexEntry = buildIndexEntry(fm, 'draft')
  const nextIndex = upsertIndexEntries(existingIndex, indexEntry)

  const treeItems: { path: string; mode: '100644'; type: 'blob'; sha: string }[] = []

  const articleBytes = new TextEncoder().encode(params.submission.rawArticle)
  const articleBlob = await githubRequest<{ sha: string }>(`${basePrefix}/git/blobs`, params.pat, {
    method: 'POST',
    body: JSON.stringify({ content: bytesToBase64(articleBytes), encoding: 'base64' }),
  })
  treeItems.push({ path: `${draftPrefix}/article.md`, mode: '100644', type: 'blob', sha: articleBlob.sha })

  for (const asset of params.submission.assets) {
    const assetBlob = await githubRequest<{ sha: string }>(`${basePrefix}/git/blobs`, params.pat, {
      method: 'POST',
      body: JSON.stringify({ content: bytesToBase64(asset.bytes), encoding: 'base64' }),
    })
    treeItems.push({
      path: `${draftPrefix}/${asset.relPath}`,
      mode: '100644',
      type: 'blob',
      sha: assetBlob.sha,
    })
  }

  const indexBytes = new TextEncoder().encode(JSON.stringify(nextIndex, null, 2) + '\n')
  const indexBlob = await githubRequest<{ sha: string }>(`${basePrefix}/git/blobs`, params.pat, {
    method: 'POST',
    body: JSON.stringify({ content: bytesToBase64(indexBytes), encoding: 'base64' }),
  })
  treeItems.push({ path: 'index.json', mode: '100644', type: 'blob', sha: indexBlob.sha })

  const treeRes = await githubRequest<{ sha: string }>(`${basePrefix}/git/trees`, params.pat, {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems }),
  })

  const commitMessage = `draft(${fm.album}/${fm.chapter}): ${fm.title} [${fm.slug}] via ${params.agent.id}`
  const newCommit = await githubRequest<{ sha: string }>(`${basePrefix}/git/commits`, params.pat, {
    method: 'POST',
    body: JSON.stringify({
      message: commitMessage,
      tree: treeRes.sha,
      parents: [baseCommitSha],
    }),
  })

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const shortUuid = crypto.randomUUID().slice(0, 8)
  const branchName = `draft/${fm.album}-${fm.slug}-${stamp}-${shortUuid}`

  await githubRequest(`${basePrefix}/git/refs`, params.pat, {
    method: 'POST',
    body: JSON.stringify({
      ref: `refs/heads/${branchName}`,
      sha: newCommit.sha,
    }),
  })

  const prBody = [
    `## Gateway 投稿摘要`,
    `- **标题**：${fm.title}`,
    `- **归属**：\`${id}\` (版式: \`${fm.layout}\`)`,
    `- **作者**：${fm.authorName} (${fm.authorType})${fm.reviewer ? ` / 审阅: ${fm.reviewer}` : ''}`,
    `- **投递凭证**：Agent \`${params.agent.name}\` (\`${params.agent.id}\`)`,
    `- **可见性**：\`${fm.visibility}\``,
    `- **摘要**：${fm.summary}`,
    ``,
    `## 网关防线检查`,
    `- [x] Agent Bearer Token 鉴权与 \`draft:write\` 权限校验通过`,
    `- [x] Frontmatter、专辑章节与版式校验通过`,
    `- [x] 确定性敏感信息与安全边界扫描通过`,
    `- [x] 附件校验通过并完成单次 Git Trees 原子提交`,
  ].join('\n')

  const prRes = await githubRequest<{ html_url: string; number: number }>(`${basePrefix}/pulls`, params.pat, {
    method: 'POST',
    body: JSON.stringify({
      title: `[Draft] ${fm.title} (${fm.album}/${fm.chapter})`,
      head: branchName,
      base: params.baseBranch,
      body: prBody,
    }),
  })

  return {
    prUrl: prRes.html_url,
    prNumber: prRes.number,
    branchName,
    indexEntry,
    committedPaths: treeItems.map((i) => i.path),
  }
}
