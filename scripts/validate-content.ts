import { loadAndValidateContent } from './lib/content-loader'

function main() {
  const result = loadAndValidateContent(process.cwd())

  for (const warning of result.warnings) {
    console.warn(`[WARN] ${warning}`)
  }

  if (result.errors.length > 0) {
    console.error(`\n[ERROR] 内容校验失败，共 ${result.errors.length} 处错误：`)
    for (const err of result.errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }

  console.log(`[OK] 校验通过：共检查 ${result.tracks.length} 首曲目，0 处安全或契约错误。`)
}

main()
