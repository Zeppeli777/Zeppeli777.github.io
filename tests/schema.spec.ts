import { describe, expect, it } from 'vitest'
import { FrontmatterSchema, validateReportSections } from '../scripts/lib/schema'

const validBase = {
  title: '测试曲目',
  album: 'notes',
  chapter: 'engineering',
  slug: 'test-track',
  layout: 'article',
  summary: '这是一段符合长度要求的测试摘要，用于验证 Frontmatter 契约在各种版式下的校验规则。',
  tags: ['Test', 'Vue3'],
  authorType: 'human',
  authorName: '本人',
  visibility: 'public',
  createdAt: '2026-12-11',
}

describe('FrontmatterSchema & Report Section Validation', () => {
  it('accepts all 5 valid layouts with matching album/chapter', () => {
    expect(FrontmatterSchema.safeParse(validBase).success).toBe(true)

    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        album: 'notes',
        chapter: 'agent-reports',
        layout: 'report',
        authorType: 'agent',
        authorName: 'Antigravity',
        reviewer: '本人',
      }).success,
    ).toBe(true)

    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        album: 'works',
        chapter: 'launched',
        layout: 'showcase',
        cover: 'assets/cover.webp',
        coverAlt: '作品首页展示截图',
      }).success,
    ).toBe(true)

    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        album: 'arsenal',
        chapter: 'skills',
        layout: 'skill',
        visibility: 'private-card',
        applicableAgents: ['Antigravity', 'Codex'],
      }).success,
    ).toBe(true)

    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        album: 'samples',
        chapter: 'repos',
        layout: 'sample',
        sourceUrl: 'https://github.com/Zeppeli777/Zeppeli-Style',
      }).success,
    ).toBe(true)
  })

  it('rejects unregistered album/chapter combination', () => {
    const res = FrontmatterSchema.safeParse({
      ...validBase,
      album: 'works',
      chapter: 'agent-reports',
    })
    expect(res.success).toBe(false)
  })

  it('requires reviewer when authorType is agent', () => {
    const res = FrontmatterSchema.safeParse({
      ...validBase,
      chapter: 'agent-reports',
      layout: 'report',
      authorType: 'agent',
      authorName: 'Codex',
    })
    expect(res.success).toBe(false)
  })

  it('requires coverAlt when cover is specified', () => {
    const res = FrontmatterSchema.safeParse({
      ...validBase,
      cover: 'assets/cover.webp',
    })
    expect(res.success).toBe(false)
  })

  it('rejects invalid slug and missing sample sourceUrl', () => {
    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        slug: 'Invalid_Slug',
      }).success,
    ).toBe(false)

    expect(
      FrontmatterSchema.safeParse({
        ...validBase,
        album: 'samples',
        chapter: 'readings',
        layout: 'sample',
      }).success,
    ).toBe(false)
  })

  it('validates mandatory 4-section headings for report layout', () => {
    const full = `## 原任务是什么\nA\n## 我做了什么\nB\n## 怎么验证的\nC\n## 还剩什么\nD`
    expect(validateReportSections(full)).toEqual([])

    const incomplete = `## 原任务是什么\nA\n## 我做了什么\nB`
    expect(validateReportSections(incomplete)).toEqual(['怎么验证的', '还剩什么'])
  })
})
