export interface SecurityFinding {
  rule: string
  line: number
  severity: 'error'
  message: string
  snippet: string
}

interface PatternRule {
  rule: string
  message: string
  pattern: RegExp
}

const SECRET_AND_PATH_RULES: PatternRule[] = [
  {
    rule: 'github-pat',
    message: '检测到疑似 GitHub Token / PAT，已强制阻断',
    pattern: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gho_[A-Za-z0-9]{20,}|ghu_[A-Za-z0-9]{20,}|ghs_[A-Za-z0-9]{20,})\b/g,
  },
  {
    rule: 'api-secret-key',
    message: '检测到疑似 API Secret Key (sk-...)，已强制阻断',
    pattern: /\bsk-(?:proj-|ant-api\d*-)?[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    rule: 'google-api-key',
    message: '检测到疑似 Google API Key (AIza...)，已强制阻断',
    pattern: /\bAIza[0-9A-Za-z\-_]{30,}\b/g,
  },
  {
    rule: 'aws-access-key',
    message: '检测到疑似 AWS Access Key ID (AKIA...)，已强制阻断',
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    rule: 'private-key-block',
    message: '检测到私钥 PEM 块，严禁提交至仓库',
    pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g,
  },
  {
    rule: 'jwt-token',
    message: '检测到疑似真实 JWT Token，已强制阻断',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    rule: 'sensitive-env-assignment',
    message: '检测到敏感环境变量硬编码赋值',
    pattern: /\b(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|PRIVATE_KEY|PASSWORD|CLIENT_SECRET|GITHUB_PAT|DRAFT_GITHUB_PAT)\s*[:=]\s*["']?(?!your_|example|placeholder|xxx|\$\{|<)[A-Za-z0-9_\-./+=]{12,}/gi,
  },
  {
    rule: 'windows-user-path',
    message: '检测到本地 Windows 用户绝对路径，请脱敏为相对路径或占位符',
    pattern: /[A-Za-z]:\\Users\\[^\\\s"'`<>|]+(?:\\[^\s"'`<>|]*)?/g,
  },
  {
    rule: 'unix-home-path',
    message: '检测到本地 Unix/macOS 用户目录绝对路径，请脱敏为相对路径或占位符',
    pattern: /(?:^|[\s("'`])\/(?:Users|home)\/[A-Za-z0-9._-]+(?:\/[^\s"'`<>|]*)?/g,
  },
  {
    rule: 'private-ipv4',
    message: '检测到内网私有 IPv4 地址，已强制阻断',
    pattern: /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})\b/g,
  },
  {
    rule: 'internal-domain',
    message: '检测到疑似内网域名 (.corp / .internal / .lan / .local)',
    pattern: /https?:\/\/[A-Za-z0-9.-]+\.(?:corp|internal|lan|local)(?::\d+)?(?:\/[^\s)]*)?/gi,
  },
]

const UNSAFE_MARKUP_RULES: PatternRule[] = [
  {
    rule: 'unsafe-html-tag',
    message: '安全渲染边界禁止正文出现原生 <script> / <iframe> / <object> / <embed> 标签',
    pattern: /<\s*(?:script|iframe|object|embed)\b/gi,
  },
  {
    rule: 'unsafe-inline-handler',
    message: '安全渲染边界禁止内联事件处理器 (on*=)',
    pattern: /<[^>]*\bon[a-z]+\s*=/gi,
  },
  {
    rule: 'unsafe-js-uri',
    message: '安全渲染边界禁止 javascript: 或 vbscript: 协议',
    pattern: /\b(?:javascript|vbscript):/gi,
  },
  {
    rule: 'unsafe-mdx-module',
    message: '安全渲染边界禁止正文包含 MDX import/export 语句',
    pattern: /^\s*(?:import|export)\s+(?:default\s+|{[^}]*}|\*\s+as\s+|\w+\s+from\s+)/gm,
  },
]

function redactSnippet(raw: string): string {
  return raw
    .trim()
    .slice(0, 120)
    .replace(/(ghp_|github_pat_|gho_|sk-|AIza|AKIA)[A-Za-z0-9_-]{6,}/g, '$1***REDACTED***')
}

function stripFencedCodeBlocks(markdownBody: string): string[] {
  const lines = markdownBody.split(/\r?\n/)
  let inFence = false
  let fenceChar = ''
  return lines.map((line) => {
    const trimmed = line.trimStart()
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1][0]
      if (!inFence) {
        inFence = true
        fenceChar = marker
        return ''
      }
      if (marker === fenceChar) {
        inFence = false
        fenceChar = ''
        return ''
      }
    }
    if (inFence) return ''
    // Also strip inline code spans `...` before checking HTML/MDX injection rules
    return line.replace(/`[^`]+`/g, '``')
  })
}

export function scanContentSecurity(rawFileText: string, markdownBody: string): SecurityFinding[] {
  const findings: SecurityFinding[] = []
  const rawLines = rawFileText.split(/\r?\n/)

  rawLines.forEach((line, index) => {
    for (const rule of SECRET_AND_PATH_RULES) {
      rule.pattern.lastIndex = 0
      if (rule.pattern.test(line)) {
        findings.push({
          rule: rule.rule,
          line: index + 1,
          severity: 'error',
          message: rule.message,
          snippet: redactSnippet(line),
        })
      }
    }
  })

  const frontmatterLineCount = Math.max(0, rawLines.length - markdownBody.split(/\r?\n/).length)
  const sanitizedBodyLines = stripFencedCodeBlocks(markdownBody)
  sanitizedBodyLines.forEach((line, idx) => {
    for (const rule of UNSAFE_MARKUP_RULES) {
      rule.pattern.lastIndex = 0
      if (rule.pattern.test(line)) {
        findings.push({
          rule: rule.rule,
          line: frontmatterLineCount + idx + 1,
          severity: 'error',
          message: rule.message,
          snippet: redactSnippet(line),
        })
      }
    }
  })

  return findings
}
