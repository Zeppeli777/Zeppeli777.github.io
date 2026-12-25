import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'
import type { GatewayEnv } from '../src/types'

const TOKEN_CODEX = 'zsg_codex_runtime_test_token_123456'
const TOKEN_READER_ALL = 'zsg_reader_all_runtime_test_token_123456'

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function buildTestEnv(): Promise<GatewayEnv> {
  return {
    DRAFT_REPO: 'Zeppeli777/zeppeli-showcase-drafts',
    DRAFT_BASE_BRANCH: 'main',
    PUBLIC_REPO: 'Zeppeli777/Zeppeli777.github.io',
    PUBLIC_INDEX_URL: 'https://zeppeli777.github.io/index.json',
    MAX_PAYLOAD_BYTES: '5242880',
    MAX_ASSET_BYTES: '524288',
    GITHUB_DRAFT_PAT: 'github_pat_mocked_worker_secret_000000',
    AGENT_TOKENS_JSON: JSON.stringify([
      {
        id: 'codex',
        name: 'Codex',
        tokenSha256: await sha256Hex(TOKEN_CODEX),
        scopes: ['draft:write', 'notes:read'],
        enabled: true,
      },
      {
        id: 'antigravity',
        name: 'Antigravity',
        tokenSha256: await sha256Hex(TOKEN_READER_ALL),
        scopes: ['draft:write', 'notes:read', 'drafts:read'],
        enabled: true,
      },
    ]),
  }
}

const VALID_REPORT_MD = `---
title: Cloudflare Worker 网关联调述职
album: notes
chapter: agent-reports
slug: worker-gateway-smoke-test
layout: report
summary: 记录在 Cloudflare Workers 运行时内完成多 Agent 网关鉴权、脱敏与 Git Trees 原子提交的集成验证过程。
tags:
  - Cloudflare
  - Gateway
authorType: agent
authorName: Codex
reviewer: 本人
visibility: public
cover: assets/cover.webp
coverAlt: Worker 网关测试封面图
createdAt: "2026-12-11"
---

## 原任务是什么
验证 POST /drafts 与 GET /notes 网关契约。

## 我做了什么
搭建 Worker 路由、SHA-256 鉴权与原子 Git Trees PR 提交。

![验证截图](assets/shot-01.webp)

## 怎么验证的
通过 @cloudflare/vitest-plugin 在 workerd 中完成实测。

## 还剩什么
上线前通过 wrangler secret put 写入生产密钥。
`

function jsonReply(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('Zeppeli Showcase Worker Gateway', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('responds ok on GET /health', async () => {
    const env = await buildTestEnv()
    const ctx = createExecutionContext()
    const res = await worker.fetch(new Request('https://gateway.local/health'), env, ctx)
    await waitOnExecutionContext(ctx)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean; service: string }
    expect(body.ok).toBe(true)
    expect(body.service).toBe('zeppeli-showcase-gateway')
  })

  it('creates an atomic GitHub Trees PR on valid POST /drafts', async () => {
    const env = await buildTestEnv()
    let blobCount = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()

      if (url.endsWith('/contents/index.json?ref=main') && method === 'GET') {
        return jsonReply({ encoding: 'base64', content: utf8ToBase64('[]') })
      }
      if (url.endsWith('/git/ref/heads/main') && method === 'GET') {
        return jsonReply({ object: { sha: 'base-commit-sha' } })
      }
      if (url.endsWith('/git/commits/base-commit-sha') && method === 'GET') {
        return jsonReply({ tree: { sha: 'base-tree-sha' } })
      }
      if (url.endsWith('/git/blobs') && method === 'POST') {
        blobCount += 1
        return jsonReply({ sha: `blob-${blobCount}` }, 201)
      }
      if (url.endsWith('/git/trees') && method === 'POST') {
        return jsonReply({ sha: 'new-tree-sha' }, 201)
      }
      if (url.endsWith('/git/commits') && method === 'POST') {
        return jsonReply({ sha: 'new-commit-sha' }, 201)
      }
      if (url.endsWith('/git/refs') && method === 'POST') {
        return jsonReply({ ref: 'refs/heads/draft/test' }, 201)
      }
      if (url.endsWith('/pulls') && method === 'POST') {
        return jsonReply(
          { number: 42, html_url: 'https://github.com/Zeppeli777/zeppeli-showcase-drafts/pull/42' },
          201,
        )
      }
      return jsonReply({ error: `Unexpected fetch ${method} ${url}` }, 500)
    })

    const form = new FormData()
    form.set('article', VALID_REPORT_MD)
    form.append('assets', new File([new Uint8Array([1, 2, 3])], 'cover.webp', { type: 'image/webp' }))
    form.append('assets', new File([new Uint8Array([4, 5, 6])], 'shot-01.webp', { type: 'image/webp' }))

    const ctx = createExecutionContext()
    const res = await worker.fetch(
      new Request('https://gateway.local/drafts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
        body: form,
      }),
      env,
      ctx,
    )
    await waitOnExecutionContext(ctx)

    expect(res.status).toBe(201)
    const json = (await res.json()) as {
      ok: boolean
      prNumber: number
      prUrl: string
      committedPaths: string[]
      submittedBy: { id: string }
    }
    expect(json.ok).toBe(true)
    expect(json.prNumber).toBe(42)
    expect(json.submittedBy.id).toBe('codex')
    expect(blobCount).toBe(4)
    expect(json.committedPaths).toEqual([
      'drafts/notes/agent-reports/worker-gateway-smoke-test/article.md',
      'drafts/notes/agent-reports/worker-gateway-smoke-test/assets/cover.webp',
      'drafts/notes/agent-reports/worker-gateway-smoke-test/assets/shot-01.webp',
      'index.json',
    ])
  })

  it('blocks secret leaks and missing assets on POST /drafts with 422', async () => {
    const env = await buildTestEnv()

    const leakyMd = VALID_REPORT_MD.replace(
      '验证 POST /drafts 与 GET /notes 网关契约。',
      'Token ghp_1234567890abcdefghijklmnop leaked',
    )
    const formLeaky = new FormData()
    formLeaky.set('article', leakyMd)
    formLeaky.append('assets', new File([new Uint8Array([1])], 'cover.webp', { type: 'image/webp' }))
    formLeaky.append('assets', new File([new Uint8Array([2])], 'shot-01.webp', { type: 'image/webp' }))

    const ctx1 = createExecutionContext()
    const res1 = await worker.fetch(
      new Request('https://gateway.local/drafts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
        body: formLeaky,
      }),
      env,
      ctx1,
    )
    await waitOnExecutionContext(ctx1)
    expect(res1.status).toBe(422)
    const body1 = (await res1.json()) as { error: { code: string } }
    expect(body1.error.code).toBe('SECURITY_BLOCKED')

    const formMissingAsset = new FormData()
    formMissingAsset.set('article', VALID_REPORT_MD)
    formMissingAsset.append('assets', new File([new Uint8Array([1])], 'cover.webp', { type: 'image/webp' }))

    const ctx2 = createExecutionContext()
    const res2 = await worker.fetch(
      new Request('https://gateway.local/drafts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
        body: formMissingAsset,
      }),
      env,
      ctx2,
    )
    await waitOnExecutionContext(ctx2)
    expect(res2.status).toBe(422)
    const body2 = (await res2.json()) as { error: { code: string } }
    expect(body2.error.code).toBe('MISSING_ASSET')
  })

  it('returns 409 when slug already exists unless overwrite=true', async () => {
    const env = await buildTestEnv()
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonReply({
        encoding: 'base64',
        content: utf8ToBase64(
          JSON.stringify([
            {
              id: 'notes/agent-reports/worker-gateway-smoke-test',
              album: 'notes',
              chapter: 'agent-reports',
              slug: 'worker-gateway-smoke-test',
              status: 'draft',
              updatedAt: '2026-12-11',
            },
          ]),
        ),
      }),
    )

    const form = new FormData()
    form.set('article', VALID_REPORT_MD)
    form.append('assets', new File([new Uint8Array([1])], 'cover.webp', { type: 'image/webp' }))
    form.append('assets', new File([new Uint8Array([2])], 'shot-01.webp', { type: 'image/webp' }))

    const ctx = createExecutionContext()
    const res = await worker.fetch(
      new Request('https://gateway.local/drafts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
        body: form,
      }),
      env,
      ctx,
    )
    await waitOnExecutionContext(ctx)
    expect(res.status).toBe(409)
  })

  it('enforces notes:read and drafts:read scopes on GET /notes and GET /notes/content', async () => {
    const env = await buildTestEnv()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url === 'https://zeppeli777.github.io/index.json') {
        return jsonReply([
          {
            id: 'notes/engineering/arch',
            title: '架构手记',
            album: 'notes',
            chapter: 'engineering',
            slug: 'arch',
            layout: 'article',
            authorType: 'human',
            authorName: '本人',
            visibility: 'public',
            tags: ['Architecture'],
            summary: '公开架构手记摘要文本用于索引测试。',
            status: 'published',
            updatedAt: '2026-12-11',
            contentPath: 'content/notes/engineering/arch/article.md',
          },
        ])
      }
      if (url.includes('/contents/drafts/notes/agent-reports/test/article.md')) {
        return jsonReply({ encoding: 'base64', content: utf8ToBase64('# Draft Body') })
      }
      if (url === 'https://raw.githubusercontent.com/Zeppeli777/Zeppeli777.github.io/main/content/notes/engineering/arch/article.md') {
        return new Response('# Public Body', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }
      return jsonReply({ error: `Unexpected fetch ${url}` }, 404)
    })

    const ctx1 = createExecutionContext()
    const resPub = await worker.fetch(
      new Request('https://gateway.local/notes?album=notes&q=架构', {
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
      }),
      env,
      ctx1,
    )
    await waitOnExecutionContext(ctx1)
    expect(resPub.status).toBe(200)
    const pubJson = (await resPub.json()) as { total: number; entries: Array<{ id: string }> }
    expect(pubJson.total).toBe(1)
    expect(pubJson.entries[0].id).toBe('notes/engineering/arch')

    const ctx2 = createExecutionContext()
    const resDraftForbidden = await worker.fetch(
      new Request('https://gateway.local/notes?status=draft', {
        headers: { Authorization: `Bearer ${TOKEN_CODEX}` },
      }),
      env,
      ctx2,
    )
    await waitOnExecutionContext(ctx2)
    expect(resDraftForbidden.status).toBe(403)

    const ctx3 = createExecutionContext()
    const resContentForbidden = await worker.fetch(
      new Request(
        'https://gateway.local/notes/content?path=drafts/notes/agent-reports/test/article.md',
        { headers: { Authorization: `Bearer ${TOKEN_CODEX}` } },
      ),
      env,
      ctx3,
    )
    await waitOnExecutionContext(ctx3)
    expect(resContentForbidden.status).toBe(403)

    const ctx4 = createExecutionContext()
    const resTraversal = await worker.fetch(
      new Request('https://gateway.local/notes/content?path=content/../../secret/article.md', {
        headers: { Authorization: `Bearer ${TOKEN_READER_ALL}` },
      }),
      env,
      ctx4,
    )
    await waitOnExecutionContext(ctx4)
    expect(resTraversal.status).toBe(400)

    const ctx5 = createExecutionContext()
    const resDraftContent = await worker.fetch(
      new Request(
        'https://gateway.local/notes/content?path=drafts/notes/agent-reports/test/article.md',
        { headers: { Authorization: `Bearer ${TOKEN_READER_ALL}` } },
      ),
      env,
      ctx5,
    )
    await waitOnExecutionContext(ctx5)
    expect(resDraftContent.status).toBe(200)
    const draftJson = (await resDraftContent.json()) as { source: string; content: string }
    expect(draftJson.source).toBe('draft')
    expect(draftJson.content).toBe('# Draft Body')

    const ctx6 = createExecutionContext()
    const resPublicContent = await worker.fetch(
      new Request(
        'https://gateway.local/notes/content?path=content/notes/engineering/arch/article.md',
        { headers: { Authorization: `Bearer ${TOKEN_CODEX}` } },
      ),
      env,
      ctx6,
    )
    await waitOnExecutionContext(ctx6)
    expect(resPublicContent.status).toBe(200)
    const publicJson = (await resPublicContent.json()) as { source: string; content: string }
    expect(publicJson.source).toBe('public')
    expect(publicJson.content).toBe('# Public Body')
  })
})
