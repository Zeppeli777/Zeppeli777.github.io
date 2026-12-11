import { describe, expect, it } from 'vitest'
import { authenticateAgent } from '../src/auth'
import { HttpError, type GatewayEnv } from '../src/types'

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function makeEnv(): Promise<{ env: GatewayEnv; writeToken: string; readAllToken: string; revokedToken: string }> {
  const writeToken = 'zsg_test_write_token_0123456789abcdef'
  const readAllToken = 'zsg_test_read_all_token_0123456789abcdef'
  const revokedToken = 'zsg_test_revoked_token_0123456789abcdef'

  const records = [
    {
      id: 'codex',
      name: 'Codex',
      tokenSha256: await sha256Hex(writeToken),
      scopes: ['draft:write', 'notes:read'],
      enabled: true,
    },
    {
      id: 'antigravity',
      name: 'Antigravity',
      tokenSha256: await sha256Hex(readAllToken),
      scopes: ['draft:write', 'notes:read', 'drafts:read'],
      enabled: true,
    },
    {
      id: 'old-bot',
      name: 'OldBot',
      tokenSha256: await sha256Hex(revokedToken),
      scopes: ['draft:write', 'notes:read'],
      enabled: false,
    },
  ]

  const env: GatewayEnv = {
    DRAFT_REPO: 'Zeppeli777/zeppeli-showcase-drafts',
    DRAFT_BASE_BRANCH: 'main',
    PUBLIC_REPO: 'Zeppeli777/Zeppeli777.github.io',
    PUBLIC_INDEX_URL: 'https://zeppeli777.github.io/index.json',
    MAX_PAYLOAD_BYTES: '5242880',
    MAX_ASSET_BYTES: '524288',
    GITHUB_DRAFT_PAT: 'ghp_test_dummy_pat_value',
    AGENT_TOKENS_JSON: JSON.stringify(records),
  }
  return { env, writeToken, readAllToken, revokedToken }
}

describe('Gateway Agent Auth (Web Crypto timingSafeEqual)', () => {
  it('authenticates valid SHA-256 bearer token with matching scope', async () => {
    const { env, writeToken } = await makeEnv()
    const req = new Request('https://gateway.example/drafts', {
      headers: { Authorization: `Bearer ${writeToken}` },
    })
    const identity = await authenticateAgent(req, env, 'draft:write')
    expect(identity.id).toBe('codex')
    expect(identity.name).toBe('Codex')
  })

  it('rejects missing or invalid bearer token with 401', async () => {
    const { env } = await makeEnv()
    const req = new Request('https://gateway.example/drafts', {
      headers: { Authorization: 'Bearer zsg_wrong_token_000000000000' },
    })
    await expect(authenticateAgent(req, env, 'draft:write')).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_TOKEN',
    } satisfies Partial<HttpError>)
  })

  it('rejects revoked (enabled: false) agent credential with 403', async () => {
    const { env, revokedToken } = await makeEnv()
    const req = new Request('https://gateway.example/drafts', {
      headers: { Authorization: `Bearer ${revokedToken}` },
    })
    await expect(authenticateAgent(req, env, 'draft:write')).rejects.toMatchObject({
      status: 403,
      code: 'TOKEN_REVOKED',
    } satisfies Partial<HttpError>)
  })

  it('rejects missing scope (drafts:read) with 403', async () => {
    const { env, writeToken } = await makeEnv()
    const req = new Request('https://gateway.example/notes?status=draft', {
      headers: { Authorization: `Bearer ${writeToken}` },
    })
    await expect(authenticateAgent(req, env, 'drafts:read')).rejects.toMatchObject({
      status: 403,
      code: 'INSUFFICIENT_SCOPE',
    } satisfies Partial<HttpError>)
  })
})
