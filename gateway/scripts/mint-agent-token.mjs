#!/usr/bin/env node
import crypto from 'node:crypto'

const args = process.argv.slice(2)
let id = 'agent-1'
let name = 'Agent'
let scopes = ['draft:write', 'notes:read']

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--id') id = args[++i]
  else if (args[i] === '--name') name = args[++i]
  else if (args[i] === '--scopes') scopes = args[++i].split(',').map((s) => s.trim()).filter(Boolean)
}

const rawToken = `zsg_${crypto.randomBytes(32).toString('hex')}`
const tokenSha256 = crypto.createHash('sha256').update(rawToken, 'utf-8').digest('hex')

const record = {
  id,
  name,
  tokenSha256,
  scopes,
  enabled: true,
}

console.log('=== Agent Bearer Token (发给对应客户端环境变量 SHOWCASE_AGENT_TOKEN，只展示一次) ===')
console.log(rawToken)
console.log('\n=== 追加到 Worker Secret AGENT_TOKENS_JSON 数组中的记录 ===')
console.log(JSON.stringify(record, null, 2))
