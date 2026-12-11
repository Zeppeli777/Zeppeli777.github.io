import { authenticateAgent } from '../auth'
import { readDraftIndex, readRepoTextFile } from '../github'
import { HttpError, jsonResponse, type GatewayEnv, type IndexEntry } from '../types'

async function fetchPublishedIndex(env: GatewayEnv): Promise<IndexEntry[]> {
  const res = await fetch(env.PUBLIC_INDEX_URL, {
    headers: { Accept: 'application/json', 'User-Agent': 'zeppeli-showcase-gateway' },
  })
  if (!res.ok) {
    throw new HttpError(502, 'PUBLIC_INDEX_UNAVAILABLE', `Failed to fetch public index (${res.status})`)
  }
  const parsed = await res.json()
  return Array.isArray(parsed) ? (parsed as IndexEntry[]) : []
}

function mergeIndexes(published: IndexEntry[], drafts: IndexEntry[]): IndexEntry[] {
  const byId = new Map<string, IndexEntry>()
  for (const item of published) {
    byId.set(item.id, item)
  }
  for (const item of drafts) {
    if (!byId.has(item.id) || item.status === 'draft') {
      if (!byId.has(item.id)) {
        byId.set(item.id, item)
      }
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
  )
}

export async function handleGetNotes(
  request: Request,
  env: GatewayEnv,
): Promise<{ response: Response; agentId: string }> {
  const agent = await authenticateAgent(request, env, 'notes:read')
  const url = new URL(request.url)

  const statusParam = (url.searchParams.get('status') || 'published').toLowerCase()
  if (!['published', 'draft', 'all'].includes(statusParam)) {
    throw new HttpError(400, 'INVALID_QUERY', 'status must be published, draft, or all')
  }

  const canReadDrafts = agent.scopes.includes('drafts:read')
  if (statusParam === 'draft' && !canReadDrafts) {
    throw new HttpError(403, 'INSUFFICIENT_SCOPE', 'Reading draft index requires drafts:read scope')
  }

  const publishedEntries = await fetchPublishedIndex(env)
  let entries: IndexEntry[] = publishedEntries
  let draftsIncluded = false

  if ((statusParam === 'draft' || statusParam === 'all') && canReadDrafts && env.GITHUB_DRAFT_PAT) {
    const draftEntries = await readDraftIndex(
      env.DRAFT_REPO,
      env.DRAFT_BASE_BRANCH || 'main',
      env.GITHUB_DRAFT_PAT,
    )
    if (statusParam === 'draft') {
      entries = draftEntries.filter((e) => e.status === 'draft')
    } else {
      entries = mergeIndexes(publishedEntries, draftEntries)
    }
    draftsIncluded = true
  }

  const album = url.searchParams.get('album')?.trim()
  const chapter = url.searchParams.get('chapter')?.trim()
  const tag = url.searchParams.get('tag')?.trim().toLowerCase()
  const q = url.searchParams.get('q')?.trim().toLowerCase()
  const limitRaw = url.searchParams.get('limit')
  const limit = limitRaw ? Math.min(100, Math.max(1, Number.parseInt(limitRaw, 10) || 20)) : 50

  const filtered = entries
    .filter((entry) => {
      if (album && entry.album !== album) return false
      if (chapter && entry.chapter !== chapter) return false
      if (tag && !entry.tags.some((t) => t.toLowerCase() === tag)) return false
      if (q) {
        const haystack = `${entry.title} ${entry.summary} ${entry.tags.join(' ')} ${entry.authorName}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
    .slice(0, limit)

  return {
    agentId: agent.id,
    response: jsonResponse({
      total: filtered.length,
      status: statusParam,
      draftsIncluded,
      entries: filtered,
    }),
  }
}

function validateContentPath(rawPath: string): { kind: 'public' | 'draft'; cleanPath: string } {
  const cleanPath = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!cleanPath || cleanPath.includes('..') || !cleanPath.endsWith('/article.md')) {
    throw new HttpError(
      400,
      'INVALID_CONTENT_PATH',
      'path must be content/{album}/{chapter}/{slug}/article.md or drafts/{album}/{chapter}/{slug}/article.md',
    )
  }
  if (/^content\/[a-z-]+\/[a-z0-9-]+\/[a-z0-9-]+\/article\.md$/.test(cleanPath)) {
    return { kind: 'public', cleanPath }
  }
  if (/^drafts\/[a-z-]+\/[a-z0-9-]+\/[a-z0-9-]+\/article\.md$/.test(cleanPath)) {
    return { kind: 'draft', cleanPath }
  }
  throw new HttpError(400, 'INVALID_CONTENT_PATH', `Unsupported content path: ${cleanPath}`)
}

export async function handleGetNoteContent(
  request: Request,
  env: GatewayEnv,
): Promise<{ response: Response; agentId: string }> {
  const agent = await authenticateAgent(request, env, 'notes:read')
  const url = new URL(request.url)
  const rawPath = url.searchParams.get('path')
  if (!rawPath) {
    throw new HttpError(400, 'MISSING_PATH', 'Missing required query parameter "path"')
  }

  const { kind, cleanPath } = validateContentPath(rawPath)
  if (kind === 'draft') {
    if (!agent.scopes.includes('drafts:read')) {
      throw new HttpError(403, 'INSUFFICIENT_SCOPE', 'Reading draft content requires drafts:read scope')
    }
    if (!env.GITHUB_DRAFT_PAT) {
      throw new HttpError(500, 'MISCONFIGURED', 'Gateway GITHUB_DRAFT_PAT secret is not configured')
    }
    const markdown = await readRepoTextFile(
      env.DRAFT_REPO,
      cleanPath,
      env.DRAFT_BASE_BRANCH || 'main',
      env.GITHUB_DRAFT_PAT,
    )
    return {
      agentId: agent.id,
      response: jsonResponse({ path: cleanPath, source: 'draft', content: markdown }),
    }
  }

  const markdown = await readRepoTextFile(
    env.PUBLIC_REPO,
    cleanPath,
    'main',
    env.GITHUB_PUBLIC_READ_TOKEN,
  )
  return {
    agentId: agent.id,
    response: jsonResponse({ path: cleanPath, source: 'public', content: markdown }),
  }
}
