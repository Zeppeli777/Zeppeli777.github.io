import fs from 'node:fs'
import path from 'node:path'
import type { IndexEntry } from './lib/schema'

export interface SearchQuery {
  album?: string
  chapter?: string
  tag?: string
  q?: string
  indexPath?: string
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

function parseSearchArgs(argv: string[]) {
  const query: SearchQuery = {}
  let asJson = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--album') query.album = argv[++i]
    else if (arg === '--chapter') query.chapter = argv[++i]
    else if (arg === '--tag') query.tag = argv[++i]
    else if (arg === '--q') query.q = argv[++i]
    else if (arg === '--index') query.indexPath = argv[++i]
    else if (arg === '--json') asJson = true
  }
  return { query, asJson }
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  try {
    const { query, asJson } = parseSearchArgs(process.argv.slice(2))
    const matches = searchIndex(query)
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
