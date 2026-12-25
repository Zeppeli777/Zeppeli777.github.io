import { prepareSubmission, pushSubmission } from './pipeline'
import type { PushOptions } from './types'

const VALUE_FLAGS: Record<string, keyof Pick<PushOptions, 'localDraftDir' | 'gateway' | 'agentToken' | 'repo' | 'base' | 'branch'>> = {
  '--local-draft-dir': 'localDraftDir',
  '--gateway': 'gateway',
  '--agent-token': 'agentToken',
  '--repo': 'repo',
  '--base': 'base',
  '--branch': 'branch',
}

/**
 * Parses CLI arguments for `submit prepare` and `submit push`.
 */
export function parseSubmitArgs(argv: string[]): {
  command?: string
  targetDir?: string
  options: PushOptions
} {
  const [command, targetDir, ...rest] = argv
  const options: PushOptions = {}
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--dry-run') {
      options.dryRun = true
    } else if (arg === '--overwrite') {
      options.overwrite = true
    } else if (arg in VALUE_FLAGS) {
      const key = VALUE_FLAGS[arg]
      options[key] = rest[++i]
    }
  }
  return { command, targetDir, options }
}

/**
 * Returns CLI usage instructions for the submit command.
 */
export function formatSubmitUsage(): string {
  return [
    '用法:',
    '  npm run submit -- prepare <submissionDir>',
    '  npm run submit -- push <submissionDir> [--dry-run | --local-draft-dir .drafts-local | --gateway <url> | --repo owner/repo]',
  ].join('\n')
}

/**
 * Executes the submit CLI command from argv and exits non-zero on validation or delivery errors.
 */
export async function runSubmitCli(argv: string[]): Promise<void> {
  const { command, targetDir, options } = parseSubmitArgs(argv)
  if (!command || !targetDir || !['prepare', 'push'].includes(command)) {
    console.error(formatSubmitUsage())
    process.exit(1)
  }

  try {
    if (command === 'prepare') {
      const res = await prepareSubmission(targetDir)
      for (const w of res.warnings) console.warn(`[WARN] ${w}`)
      console.log(`[OK] 投稿包预处理完成 (${res.frontmatter.album}/${res.frontmatter.chapter}/${res.frontmatter.slug})`)
      console.log(`  - 图片处理: ${res.media.processed.length} 张 WebP`)
      console.log(`  - 文件清单: ${res.files.map((f) => f.relPosixPath).join(', ')}`)
    } else {
      const res = await pushSubmission(targetDir, options)
      console.log(`[OK] 投递完成 (${res.mode})`)
      console.log(`  - 分支: ${res.branchName}`)
      console.log(`  - 原子文件清单:\n${res.committedPaths.map((p) => `      * ${p}`).join('\n')}`)
      if (res.localTargetDir) console.log(`  - 本地草稿路径: ${res.localTargetDir}`)
      if (res.prUrl) console.log(`  - PR 地址: ${res.prUrl}`)
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
