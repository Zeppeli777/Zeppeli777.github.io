#!/usr/bin/env node
/**
 * Zero-dependency remote client for Zeppeli Showcase Cloudflare Worker Gateway (Phase 2).
 * Uses Node 22+ built-in fetch, FormData, and Blob so any machine/agent can submit or search
 * without cloning the Zeppeli777.github.io repository.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function loadConfig() {
  const cfgPath = path.join(os.homedir(), '.zeppeli-showcase.json')
  let fileCfg = {}
  if (fs.existsSync(cfgPath)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'))
    } catch {
      // Ignore malformed optional config
    }
  }
  return {
    gatewayUrl: (process.env.SHOWCASE_GATEWAY_URL || fileCfg.gatewayUrl || '').replace(/\/+$/, ''),
    agentToken: process.env.SHOWCASE_AGENT_TOKEN || fileCfg.agentToken || '',
  }
}

function parseFlags(args) {
  const positional = []
  const flags = {}
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--overwrite' || a === '--json') {
      flags[a.slice(2)] = true
    } else if (a.startsWith('--')) {
      flags[a.slice(2)] = args[++i]
    } else {
      positional.push(a)
    }
  }
  return { positional, flags }
}

async function runPush(submissionDir, flags, cfg) {
  if (!submissionDir) throw new Error('用法: node gateway-client.mjs push <submissionDir> [--overwrite]')
  const absDir = path.resolve(submissionDir)
  const articlePath = path.join(absDir, 'article.md')
  if (!fs.existsSync(articlePath)) {
    throw new Error(`投稿目录缺少 article.md: ${articlePath}`)
  }

  const form = new FormData()
  form.set('article', fs.readFileSync(articlePath, 'utf-8'))
  if (flags.overwrite) form.set('overwrite', 'true')

  const assetsDir = path.join(absDir, 'assets')
  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const buf = fs.readFileSync(path.join(assetsDir, entry.name))
      const mime = entry.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'application/octet-stream'
      form.append('assets', new Blob([buf], { type: mime }), entry.name)
    }
  }

  const res = await fetch(`${cfg.gatewayUrl}/drafts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.agentToken}` },
    body: form,
  })
  const data = await res.json()
  if (!res.ok || !data.ok) {
    throw new Error(`POST /drafts 失败 (${res.status}): ${data.error?.message || JSON.stringify(data)}`)
  }
  console.log(`[OK] 已通过 Gateway 原子提交草稿 PR: ${data.prUrl}`)
  console.log(`  - 分支: ${data.branchName}`)
  console.log(`  - 文件: ${(data.committedPaths || []).join(', ')}`)
}

async function runSearch(flags, cfg) {
  const params = new URLSearchParams()
  for (const key of ['album', 'chapter', 'tag', 'q', 'status', 'limit']) {
    if (flags[key]) params.set(key, flags[key])
  }
  const res = await fetch(`${cfg.gatewayUrl}/notes?${params.toString()}`, {
    headers: { Authorization: `Bearer ${cfg.agentToken}` },
  })
  const data = await res.json()
  if (!res.ok || !Array.isArray(data.entries)) {
    throw new Error(`GET /notes 失败 (${res.status}): ${data.error?.message || JSON.stringify(data)}`)
  }
  if (flags.json) {
    console.log(JSON.stringify(data.entries, null, 2))
    return
  }
  if (data.entries.length === 0) {
    console.log('未匹配到符合条件的曲目索引。')
    return
  }
  console.log(`命中 ${data.entries.length} 条轻量索引（按需拉取正文，请使用 fetch <contentPath>）：\n`)
  for (const item of data.entries) {
    console.log(`- [${item.album}/${item.chapter}] ${item.title} (${item.status})`)
    console.log(`  摘要: ${item.summary}`)
    console.log(`  标签: ${(item.tags || []).join(', ')} | 作者: ${item.authorName}`)
    console.log(`  路径: ${item.contentPath}\n`)
  }
}

async function runFetch(contentPath, flags, cfg) {
  if (!contentPath) throw new Error('用法: node gateway-client.mjs fetch <contentPath>')
  const res = await fetch(`${cfg.gatewayUrl}/notes/content?path=${encodeURIComponent(contentPath)}`, {
    headers: { Authorization: `Bearer ${cfg.agentToken}` },
  })
  const data = await res.json()
  if (!res.ok || typeof data.content !== 'string') {
    throw new Error(`GET /notes/content 失败 (${res.status}): ${data.error?.message || JSON.stringify(data)}`)
  }
  if (flags.json) {
    console.log(JSON.stringify(data, null, 2))
  } else {
    console.log(data.content)
  }
}

const [cmd, ...rest] = process.argv.slice(2)
const { positional, flags } = parseFlags(rest)
const envCfg = loadConfig()
const cfg = {
  gatewayUrl: (flags.gateway || envCfg.gatewayUrl).replace(/\/+$/, ''),
  agentToken: flags['agent-token'] || envCfg.agentToken,
}

if (!cmd || !['push', 'search', 'fetch'].includes(cmd)) {
  console.error(
    '用法:\n  node gateway-client.mjs push <submissionDir> [--overwrite]\n  node gateway-client.mjs search [--album notes] [--tag X] [--q kw] [--status published|draft|all]\n  node gateway-client.mjs fetch <contentPath>',
  )
  process.exit(1)
}

if (!cfg.gatewayUrl || !cfg.agentToken) {
  console.error('[ERROR] 请先配置 SHOWCASE_GATEWAY_URL 与 SHOWCASE_AGENT_TOKEN（或 ~/.zeppeli-showcase.json）')
  process.exit(1)
}

try {
  if (cmd === 'push') await runPush(positional[0], flags, cfg)
  else if (cmd === 'search') await runSearch(flags, cfg)
  else await runFetch(positional[0], flags, cfg)
} catch (err) {
  console.error(`[ERROR] ${err.message}`)
  process.exit(1)
}
