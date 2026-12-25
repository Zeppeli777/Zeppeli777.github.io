import type { IndexEntry, TrackFrontmatter } from '../../shared/schema'
import type { MediaProcessResult } from '../lib/media'

export interface SubmissionFile {
  relPosixPath: string
  absPath: string
}

export interface PrepareResult {
  submissionDir: string
  frontmatter: TrackFrontmatter
  media: MediaProcessResult
  warnings: string[]
  files: SubmissionFile[]
}

export interface PushOptions {
  dryRun?: boolean
  localDraftDir?: string
  gateway?: string
  agentToken?: string
  overwrite?: boolean
  repo?: string
  base?: string
  branch?: string
  pat?: string
}

export interface PushResult {
  mode: 'dry-run' | 'local-draft' | 'github-pr' | 'gateway-pr'
  branchName: string
  indexEntry: IndexEntry
  committedPaths: string[]
  prUrl?: string
  localTargetDir?: string
}

export interface DraftConfig {
  repo?: string
  pat?: string
  base?: string
  gatewayUrl?: string
  agentToken?: string
}
