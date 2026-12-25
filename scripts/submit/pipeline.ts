import fs from 'node:fs'
import path from 'node:path'
import { buildIndexEntry } from '../../shared/schema'
import {
  buildDraftBranchName,
  loadDraftConfig,
  pushToGateway,
  pushToGitHubAtomicPr,
  writeLocalDraft,
} from './draft-pr'
import { collectSubmissionFiles, compressSubmissionMedia } from './media'
import { verifySubmissionPackage } from './sanitize'
import type { PrepareResult, PushOptions, PushResult } from './types'

/**
 * Compresses submission media, validates frontmatter/security, and collects files to commit.
 */
export async function prepareSubmission(rawDir: string): Promise<PrepareResult> {
  const submissionDir = path.resolve(rawDir)
  if (!fs.existsSync(submissionDir)) {
    throw new Error(`投稿目录不存在: ${submissionDir}`)
  }

  const media = await compressSubmissionMedia(submissionDir)
  const validation = verifySubmissionPackage(submissionDir)
  const warnings = [...media.warnings, ...validation.warnings]
  const files = collectSubmissionFiles(submissionDir, validation.frontmatter)

  return {
    submissionDir,
    frontmatter: validation.frontmatter,
    media,
    warnings,
    files,
  }
}

/**
 * Prepares a submission package and delivers it via dry-run, local draft, Gateway, or GitHub PR.
 */
export async function pushSubmission(rawDir: string, options: PushOptions = {}): Promise<PushResult> {
  const prepared = await prepareSubmission(rawDir)
  const fm = prepared.frontmatter
  const indexEntry = buildIndexEntry(fm, 'draft')
  const branchName = buildDraftBranchName(fm, options.branch)

  if (options.dryRun) {
    return {
      mode: 'dry-run',
      branchName,
      indexEntry,
      committedPaths: [...prepared.files.map((f) => f.relPosixPath), 'index.json'],
    }
  }

  if (options.localDraftDir) {
    return writeLocalDraft(prepared, indexEntry, branchName, options.localDraftDir)
  }

  const cfg = loadDraftConfig()
  const gatewayUrl = options.gateway || cfg.gatewayUrl
  const agentToken = options.agentToken || cfg.agentToken
  if (gatewayUrl && agentToken && !options.repo && !options.pat) {
    return pushToGateway(prepared, {
      gatewayUrl,
      agentToken,
      overwrite: options.overwrite,
    })
  }

  const repo = options.repo || cfg.repo
  const pat = options.pat || cfg.pat
  const base = options.base || cfg.base || 'main'

  if (!repo || !pat) {
    throw new Error(
      '未配置 Gateway (SHOWCASE_GATEWAY_URL + SHOWCASE_AGENT_TOKEN) 或私有草稿仓凭据 (DRAFT_REPO + DRAFT_GITHUB_PAT)。本地验证可加 --local-draft-dir .drafts-local 或 --dry-run。',
    )
  }

  const { prUrl, committedPaths } = await pushToGitHubAtomicPr(prepared, indexEntry, {
    repo,
    pat,
    base,
    branchName,
  })

  return {
    mode: 'github-pr',
    branchName,
    indexEntry,
    committedPaths,
    prUrl,
  }
}
