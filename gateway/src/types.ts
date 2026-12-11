import type { AlbumId, TrackLayout } from '../../config/albums'

export type GatewayEnv = Env & {
  readonly GITHUB_DRAFT_PAT?: string
  readonly AGENT_TOKENS_JSON?: string
  readonly GITHUB_PUBLIC_READ_TOKEN?: string
}

export type AgentScope = 'draft:write' | 'notes:read' | 'drafts:read'

export interface AgentIdentity {
  id: string
  name: string
  scopes: AgentScope[]
}

export interface IndexEntry {
  id: string
  title: string
  album: AlbumId
  chapter: string
  slug: string
  layout: TrackLayout
  authorType: 'human' | 'agent'
  authorName: string
  reviewer?: string
  visibility: 'public' | 'private-card'
  tags: string[]
  summary: string
  status: 'draft' | 'published'
  updatedAt: string
  contentPath: string
  relatedTracks?: string[]
}

export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function jsonResponse(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(data), { status, headers })
}
