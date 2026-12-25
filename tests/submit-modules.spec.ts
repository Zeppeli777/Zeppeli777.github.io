import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSubmitArgs } from '../scripts/submit/cli'
import { buildDraftBranchName, buildDraftPrMetadata } from '../scripts/submit/draft-pr'
import { pushSubmission } from '../scripts/submit/pipeline'
import { scanSubmissionArticle } from '../scripts/submit/sanitize'
import type { TrackFrontmatter } from '../shared/schema'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
  }
})

const sampleFrontmatter: TrackFrontmatter = {
  title: '模块化拆分测试',
  album: 'notes',
  chapter: 'engineering',
  slug: 'submit-module-split',
  layout: 'article',
  summary: '这是一条用于验证投稿模块拆分、参数解析、脱敏扫描和 PR 元数据生成逻辑的测试摘要文本。',
  tags: ['CLI', 'Testing'],
  authorType: 'agent',
  authorName: 'Codex',
  reviewer: '本人',
  visibility: 'public',
  createdAt: '2026-12-13',
}

describe('Submit Modules', () => {
  it('parses CLI flags and positional arguments via parseSubmitArgs', () => {
    const parsed = parseSubmitArgs([
      'push',
      './tmp-sub',
      '--dry-run',
      '--overwrite',
      '--local-draft-dir',
      '.drafts-local',
      '--gateway',
      'https://gw.example',
      '--agent-token',
      'zsg_tok',
      '--repo',
      'Zeppeli777/drafts',
      '--base',
      'develop',
      '--branch',
      'draft/custom',
    ])

    expect(parsed.command).toBe('push')
    expect(parsed.targetDir).toBe('./tmp-sub')
    expect(parsed.options).toEqual({
      dryRun: true,
      overwrite: true,
      localDraftDir: '.drafts-local',
      gateway: 'https://gw.example',
      agentToken: 'zsg_tok',
      repo: 'Zeppeli777/drafts',
      base: 'develop',
      branch: 'draft/custom',
    })
  })

  it('builds deterministic branch names and PR metadata', () => {
    const now = new Date('2026-12-13T10:00:00.000Z')
    expect(buildDraftBranchName(sampleFrontmatter, undefined, now)).toBe(
      'draft/notes-submit-module-split-20261213',
    )
    expect(buildDraftBranchName(sampleFrontmatter, 'draft/override', now)).toBe('draft/override')

    const meta = buildDraftPrMetadata(sampleFrontmatter)
    expect(meta.commitMessage).toBe('draft(notes/engineering): 模块化拆分测试 [submit-module-split]')
    expect(meta.title).toBe('[Draft] 模块化拆分测试 (notes/engineering)')
    expect(meta.body).toContain('Codex (agent) / 审阅: 本人')
    expect(meta.body).toContain('notes/engineering/submit-module-split')
  })

  it('detects secrets via scanSubmissionArticle', () => {
    const subDir = makeTempDir('zp-scan-')
    const fakePat = 'ghp_' + 'AbCdEfGhIjKlMnOpQrStUvWxYz123456'
    fs.writeFileSync(
      path.join(subDir, 'article.md'),
      [
        '---',
        'title: Secret Test',
        '---',
        `leaked token: ${fakePat}`,
      ].join('\n'),
      'utf-8',
    )

    const findings = scanSubmissionArticle(subDir)
    expect(findings.some((f) => f.rule === 'github-pat')).toBe(true)
  })

  it('supports dry-run submission via pushSubmission', async () => {
    const subDir = makeTempDir('zp-dry-')
    fs.writeFileSync(
      path.join(subDir, 'article.md'),
      [
        '---',
        'title: Dry Run 模块测试',
        'album: notes',
        'chapter: engineering',
        'slug: dry-run-module-test',
        'layout: article',
        'summary: 这是一段满足长度要求的摘要，用于验证拆分后的 pushSubmission 在 dry-run 模式下正确组装索引与文件清单。',
        'tags:',
        '  - Vitest',
        'authorType: human',
        'authorName: 本人',
        'visibility: public',
        'createdAt: "2026-12-13"',
        '---',
        '',
        '## 正文',
        '安全内容。',
      ].join('\n'),
      'utf-8',
    )

    const res = await pushSubmission(subDir, { dryRun: true, branch: 'draft/test-dry' })
    expect(res.mode).toBe('dry-run')
    expect(res.branchName).toBe('draft/test-dry')
    expect(res.indexEntry.status).toBe('draft')
    expect(res.indexEntry.contentPath).toBe('drafts/notes/engineering/dry-run-module-test/article.md')
    expect(res.committedPaths).toEqual([
      'drafts/notes/engineering/dry-run-module-test/article.md',
      'index.json',
    ])
  })
})
