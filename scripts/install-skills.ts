import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SKILL_NAME = 'zeppeli-showcase-publisher'

export function installSkills(repoRoot = process.cwd()): string[] {
  const sourceDir = path.join(repoRoot, 'skills', SKILL_NAME)
  if (!fs.existsSync(path.join(sourceDir, 'SKILL.md'))) {
    throw new Error(`Skill 源码不存在: ${sourceDir}`)
  }

  const home = os.homedir()
  const targets = [
    path.join(home, '.gemini', 'config', 'skills', SKILL_NAME),
    path.join(home, '.codex', 'skills', SKILL_NAME),
  ]

  for (const targetDir of targets) {
    fs.mkdirSync(path.dirname(targetDir), { recursive: true })
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true })
    }
    fs.cpSync(sourceDir, targetDir, { recursive: true })
  }

  return targets
}

const isCliEntry = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isCliEntry) {
  try {
    const installed = installSkills()
    console.log('[OK] 全局 Skill 安装同步完成：')
    for (const dir of installed) {
      console.log(`  - ${dir}`)
    }
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`)
    process.exit(1)
  }
}
