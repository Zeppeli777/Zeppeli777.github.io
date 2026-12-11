import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import { searchIndex } from '../scripts/search-index'
import { prepareSubmission, pushSubmission } from '../scripts/submit-draft'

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

describe('CLI Submission & Index Search Pipeline', () => {
  it('converts oversized PNGs to <=1600px WebP, rewrites Markdown, pushes local draft, and searches index.json', async () => {
    const submissionDir = makeTempDir('zp-sub-')
    const draftDir = makeTempDir('zp-draft-')
    const assetsDir = path.join(submissionDir, 'assets')
    fs.mkdirSync(assetsDir, { recursive: true })

    await sharp({
      create: {
        width: 2000,
        height: 1000,
        channels: 3,
        background: { r: 46, g: 138, b: 102 },
      },
    })
      .png()
      .toFile(path.join(assetsDir, 'shot.png'))

    const md = [
      '---',
      'title: 端到端测试曲目',
      'album: notes',
      'chapter: ai-practice',
      'slug: e2e-pipeline-test',
      'layout: article',
      'summary: 这是一条端到端集成测试曲目，验证图片压缩转码、路径重写、本地模拟投递以及轻量索引检索是否正常。',
      'tags:',
      '  - Vitest',
      '  - WebP',
      'authorType: human',
      'authorName: 本人',
      'visibility: public',
      'cover: assets/shot.png',
      'coverAlt: 测试截图封面',
      'createdAt: "2026-12-11"',
      '---',
      '',
      '## 测试正文',
      '',
      '![示例截图](assets/shot.png)',
    ].join('\n')

    fs.writeFileSync(path.join(submissionDir, 'article.md'), md, 'utf-8')

    const prepared = await prepareSubmission(submissionDir)
    expect(prepared.media.processed).toHaveLength(1)
    expect(prepared.media.processed[0].webpRef).toBe('assets/shot.webp')
    expect(prepared.media.processed[0].width).toBe(1600)
    expect(fs.existsSync(path.join(assetsDir, 'shot.webp'))).toBe(true)

    const updatedMd = fs.readFileSync(path.join(submissionDir, 'article.md'), 'utf-8')
    expect(updatedMd).toContain('assets/shot.webp')
    expect(updatedMd).not.toContain('assets/shot.png')

    const pushed = await pushSubmission(submissionDir, { localDraftDir: draftDir })
    expect(pushed.mode).toBe('local-draft')
    expect(pushed.indexEntry.status).toBe('draft')

    const indexPath = path.join(draftDir, 'index.json')
    expect(fs.existsSync(indexPath)).toBe(true)
    const indexRaw = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as Record<string, unknown>[]
    expect(indexRaw).toHaveLength(1)
    expect(indexRaw[0]).not.toHaveProperty('html')
    expect(indexRaw[0]).not.toHaveProperty('markdownBody')

    const found = searchIndex({ album: 'notes', tag: 'WebP', q: '端到端', indexPath })
    expect(found).toHaveLength(1)
    expect(found[0].contentPath).toBe('drafts/notes/ai-practice/e2e-pipeline-test/article.md')
  })
})
