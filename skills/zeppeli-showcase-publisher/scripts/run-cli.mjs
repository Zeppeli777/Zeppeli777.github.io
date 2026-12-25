#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const DEFAULT_REPO = path.join(os.homedir(), 'Desktop', 'Zeppeli777.github.io')
const repoDir = process.env.ZEPPELI_SHOWCASE_REPO || DEFAULT_REPO

if (!fs.existsSync(path.join(repoDir, 'package.json'))) {
  console.error(
    `[ERROR] 未找到 Zeppeli Showcase 仓库 (${repoDir})。请设置环境变量 ZEPPELI_SHOWCASE_REPO。`,
  )
  process.exit(1)
}

const [subcommand, ...rest] = process.argv.slice(2)
const scriptMap = {
  submit: 'submit',
  publish: 'publish',
  'search:index': 'search:index',
  search: 'search:index',
  validate: 'validate',
}

const npmScript = scriptMap[subcommand]
if (!npmScript) {
  console.error('用法: node run-cli.mjs <submit|publish|search|validate> [args...]')
  process.exit(1)
}

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const args = ['run', npmScript, ...(rest.length ? ['--', ...rest] : [])]
const res = spawnSync(npmCmd, args, {
  cwd: repoDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
})

process.exit(res.status ?? 1)
