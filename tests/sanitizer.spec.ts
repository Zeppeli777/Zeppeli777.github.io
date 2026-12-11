import { describe, expect, it } from 'vitest'
import { scanContentSecurity } from '../scripts/lib/sanitizer'

describe('Deterministic Content Sanitizer', () => {
  it('blocks GitHub PAT, API keys, Windows paths, and private IPs', () => {
    const fakePat = 'ghp_' + 'AbCdEfGhIjKlMnOpQrStUvWxYz123456'
    const fakeSk = 'sk-' + 'proj-1234567890abcdefghijklmno'
    const fakeWinPath = 'C:\\Users\\alice\\Desktop\\secret.txt'
    const fakeIp = 'http://192.168.1.42:8080/internal'

    const raw = [
      '---',
      'title: Demo',
      '---',
      `token: ${fakePat}`,
      `key: ${fakeSk}`,
      `path: ${fakeWinPath}`,
      `url: ${fakeIp}`,
    ].join('\n')

    const findings = scanContentSecurity(raw, raw)
    const rules = findings.map((f) => f.rule)
    expect(rules).toContain('github-pat')
    expect(rules).toContain('api-secret-key')
    expect(rules).toContain('windows-user-path')
    expect(rules).toContain('private-ipv4')
  })

  it('blocks executable HTML tags, javascript: links, and MDX imports outside fenced code blocks', () => {
    const body = [
      '正文开始',
      '<script>alert(1)</script>',
      '[bad](javascript:alert(1))',
      'import SecretWidget from "./SecretWidget.vue"',
    ].join('\n')

    const findings = scanContentSecurity(body, body)
    const rules = findings.map((f) => f.rule)
    expect(rules).toContain('unsafe-html-tag')
    expect(rules).toContain('unsafe-js-uri')
    expect(rules).toContain('unsafe-mdx-module')
  })

  it('allows safe Markdown and fenced code blocks showing example imports', () => {
    const body = [
      '## 安全示例',
      '',
      '这里是一段安全的技术说明，占位符示例 `${API_KEY}` 不会触发硬编码拦截。',
      '',
      '```ts',
      "import { ZpPanel } from 'zeppeli-style'",
      'const safeExample = "<script>仅作为代码块内文本展示</script>"',
      '```',
    ].join('\n')

    const findings = scanContentSecurity(body, body)
    expect(findings).toEqual([])
  })
})
