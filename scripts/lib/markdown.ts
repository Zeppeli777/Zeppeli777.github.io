import MarkdownIt from 'markdown-it'
import { createHighlighter, type Highlighter } from 'shiki'
import type { TocItem } from '../../shared/schema'

let highlighterPromise: Promise<Highlighter> | undefined

async function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: ['github-dark'],
      langs: [
        'ts',
        'tsx',
        'js',
        'jsx',
        'vue',
        'html',
        'css',
        'json',
        'yaml',
        'markdown',
        'bash',
        'sh',
        'powershell',
        'python',
        'text',
      ],
    })
  }
  return highlighterPromise
}

function slugifyHeading(text: string, seen: Map<string, number>): string {
  const base =
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'section'
  const count = seen.get(base) ?? 0
  seen.set(base, count + 1)
  return count === 0 ? base : `${base}-${count + 1}`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function renderSafeMarkdown(
  markdownBody: string,
  routeBasePath: string,
): Promise<{ html: string; toc: TocItem[]; readingMinutes: number }> {
  const highlighter = await getHighlighter()
  const toc: TocItem[] = []
  const seenHeadingIds = new Map<string, number>()

  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: false,
  })

  // Rewrite relative asset URLs to route-scoped static asset URLs
  const defaultImageRender =
    md.renderer.rules.image ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const src = String(token.attrGet('src') ?? '')
    if (src && !/^https?:\/\//i.test(src) && !src.startsWith('/')) {
      const clean = src.replace(/^\.\//, '')
      const normalizedBase = routeBasePath.endsWith('/') ? routeBasePath : `${routeBasePath}/`
      token.attrSet('src', `${normalizedBase}${clean}`)
    }
    token.attrSet('loading', 'lazy')
    token.attrSet('decoding', 'async')
    return defaultImageRender(tokens, idx, options, env, self)
  }

  // Open external links safely
  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const href = String(token.attrGet('href') ?? '')
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('target', '_blank')
      token.attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  // Extract TOC for h2 and h3 and assign unique IDs + tabindex="-1"
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const level = Number(token.tag.slice(1))
    const inlineToken = tokens[idx + 1]
    const text = inlineToken?.children?.map((c) => c.content).join('') || inlineToken?.content || ''
    if (level === 2 || level === 3) {
      const id = slugifyHeading(text, seenHeadingIds)
      token.attrSet('id', id)
      token.attrSet('tabindex', '-1')
      toc.push({ id, level: level as 2 | 3, text })
    }
    return self.renderToken(tokens, idx, options)
  }

  // Custom fenced code block matching Zeppeli-Style ZpCodeBlock aesthetic + copy button
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx]
    const langRaw = token.info.trim().split(/\s+/)[0] || 'text'
    const loadedLangs = highlighter.getLoadedLanguages()
    const lang = loadedLangs.includes(langRaw) ? langRaw : 'text'
    const highlighted = highlighter.codeToHtml(token.content, {
      lang,
      theme: 'github-dark',
    })
    const safeLang = escapeHtml(langRaw.toUpperCase())
    const encodedCode = escapeHtml(token.content)
    return [
      `<figure class="zp-code-block track-code-block">`,
      `<figcaption>`,
      `<span>${safeLang}</span>`,
      `<button type="button" data-copy-code="true" data-code="${encodedCode}">复制代码</button>`,
      `</figcaption>`,
      `<div class="track-code-body">${highlighted}</div>`,
      `<span class="zp-copy-feedback" role="status"></span>`,
      `</figure>`,
    ].join('')
  }

  const html = md.render(markdownBody)
  const plainText = markdownBody.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*`[\]()\-]/g, ' ')
  const cjkCount = (plainText.match(/[\u4e00-\u9fff]/g) || []).length
  const wordCount = (plainText.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length
  const readingMinutes = Math.max(1, Math.ceil((cjkCount + wordCount) / 360))

  return { html, toc, readingMinutes }
}
