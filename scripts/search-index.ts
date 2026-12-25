import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { IndexEntry } from '../shared/schema'

export interface SearchQuery {
  album?: string
  chapter?: string
  tag?: string
  q?: string
  status?: 'published' | 'draft' | 'all'
  indexPath?: string
  gateway?: string
  agentToken?: string
}

function loadGatewayConfig(repoRoot = process.cwd()): { gatewayUrl?: string; agentToken?: string } {
  let fileCfg: { gatewayUrl?: string; agentToken?: string } = {}
  for (const dir of [os.homedir(), repoRoot]) {
    const candidate = path.join(dir, '.zeppeli-showcase.json')
    if (fs.existsSync(candidate)) {
      try {
        fileCfg = { ...fileCfg, ...(JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Record<string, string>) }
      } catch {
        // Ignore malformed config
      }
    }
  }
  return {
    gatewayUrl: process.env.SHOWCASE_GATEWAY_URL || fileCfg.gatewayUrl,
    agentToken: process.env.SHOWCASE_AGENT_TOKEN || fileCfg.agentToken,
  }
}

export function searchIndex(query: SearchQuery = {}, repoRoot = process.cwd()): IndexEntry[] {
  const indexPath = path.resolve(repoRoot, query.indexPath || 'public/index.json')
  if (!fs.existsSync(indexPath)) {
    throw new Error(`索引文件不存在: ${indexPath}（请先运行 npm run build:content）`)
  }

  const entries = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as IndexEntry[]
  const qLower = query.q?.trim().toLowerCase()
  const tagLower = query.tag?.trim().toLowerCase()

  return entries.filter((entry) => {
    if (query.album && entry.album !== query.album) return false
    if (query.chapter && entry.chapter !== query.chapter) return false
    if (tagLower && !entry.tags.some((t) => t.toLowerCase() === tagLower)) return false
    if (qLower) {
      const haystack = `${entry.title} ${entry.summary} ${entry.tags.join(' ')} ${entry.authorName}`.toLowerCase()
      if (!haystack.includes(qLower)) return false
    }
    return true
  })
}

export async function searchGatewayIndex(query: SearchQuery): Promise<{
  entries: IndexEntry[]
  draftsIncluded: boolean
}> {
  const cfg = loadGatewayConfig()
  const gatewayUrl = (query.gateway || cfg.gatewayUrl || '').replace(/\/+$/, '')
  const agentToken = query.agentToken || cfg.agentToken
  if (!gatewayUrl || !agentToken) {
    throw new Error('远程检索需要 SHOWCASE_GATEWAY_URL 与 SHOWCASE_AGENT_TOKEN（或 --gateway / --agent-token）')
  }

  const params = new URLSearchParams()
  if (query.album) params.set('album', query.album)
  if (query.chapter) params.set('chapter', query.chapter)
  if (query.tag) params.set('tag', query.tag)
  if (query.q) params.set('q', query.q)
  if (query.status) params.set('status', query.status)

  const res = await fetch(`${gatewayUrl}/notes?${params.toString()}`, {
    headers: { Authorization: `Bearer ${agentToken}` },
  })
  const body = (await res.json()) as {
    entries?: IndexEntry[]
    draftsIncluded?: boolean
    error?: { message?: string }
  }
  if (!res.ok || !body.entries) {
    throw new Error(`Gateway GET /notes 失败 (${res.status}): ${body.error?.message || res.statusText}`)
  }
  return {
    entries: body.entries,
    draftsIncluded: Boolean(body.draftsIncluded),
  }
}

export async function fetchNoteContent(
  contentPath: string,
  options: { gateway?: string; agentToken?: string } = {},
  repoRoot = process.cwd(),
): Promise<{ path: string; content: string; source: string }> {
  const cfg = loadGatewayConfig(repoRoot)
  const gatewayUrl = (options.gateway || cfg.gatewayUrl || '').replace(/\/+$/, '')
  const agentToken = options.agentToken || cfg.agentToken

  if (gatewayUrl && agentToken) {
    const res = await fetch(`${gatewayUrl}/notes/content?path=${encodeURIComponent(contentPath)}`, {
      headers: { Authorization: `Bearer ${agentToken}` },
    })
    const body = (await res.json()) as { path?: string; content?: string; source?: string; error?: { message?: string } }
    if (!res.ok || typeof body.content !== 'string') {
      throw new Error(`Gateway GET /notes/content 失败 (${res.status}): ${body.error?.message || res.statusText}`)
    }
    return { path: body.path || contentPath, content: body.content, source: body.source || 'gateway' }
  }

  const clean = contentPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (clean.includes('..') || !clean.endsWith('/article.md')) {
    throw new Error(`非法 contentPath: ${contentPath}`)
  }
  const absPath = path.resolve(repoRoot, clean)
  if (!fs.existsSync(absPath)) {
    throw new Error(`本地未找到正文文件: ${absPath}`)
  }
  return { path: clean, content: fs.readFileSync(absPath, 'utf-8'), source: 'local' }
}

function parseSearchArgs(argv: string[]) {
  const query: SearchQuery = {}
  let asJson = false
  let fetchPath: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--album') query.album = argv[++i]
    else if (arg === '--chapter') query.chapter = argv[++i]
    else if (arg === '--tag') query.tag = argv[++i]
    else if (arg === '--q') query.q = argv[++i]
    else if (arg === '--status') query.status = argv[++i] as SearchQuery['status']
    else if (arg === '--index') query.indexPath = argv[++i]
    else if (arg === '--gateway') query.gateway = argv[++i]
    else if (arg === '--agent-token') query.agentToken = argv[++i]
    else if (arg === '--fetch') fetchPath = argv[++i]
    else if (arg === '--json') asJson = true
  }
  return { query, asJson, fetchPath }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  try {
    const { query, asJson, fetchPath } = parseSearchArgs(process.argv.slice(2))
    if (fetchPath) {
      const note = await fetchNoteContent(fetchPath, {
        gateway: query.gateway,
        agentToken: query.agentToken,
      })
      if (asJson) {
        console.log(JSON.stringify(note, null, 2))
      } else {
        console.log(`=== ${note.path} (source: ${note.source}) ===\n`)
        console.log(note.content)
      }
      process.exit(0)
    }

    const cfg = loadGatewayConfig()
    const useGateway = Boolean(query.gateway || (cfg.gatewayUrl && cfg.agentToken && !query.indexPath))
    const matches = useGateway
      ? (await searchGatewayIndex(query)).entries
      : searchIndex(query)

    if (asJson) {
      console.log(JSON.stringify(matches, null, 2))
    } else if (matches.length === 0) {
      console.log('未匹配到符合条件的曲目索引。')
    } else {
      console.log(`命中 ${matches.length} 条轻量索引（按需拉取正文，请按 contentPath 读取）：\n`)
      for (const item of matches) {
        console.log(`- [${item.album}/${item.chapter}] ${item.title}`)
        console.log(`  摘要: ${item.summary}`)
        console.log(`  标签: ${item.tags.join(', ')} | 作者: ${item.authorName} (${item.authorType})`)
        console.log(`  路径: ${item.contentPath}\n`)
      }
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
