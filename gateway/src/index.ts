import { handlePostDrafts } from './routes/drafts'
import { handleGetNoteContent, handleGetNotes } from './routes/notes'
import { HttpError, jsonResponse, type GatewayEnv } from './types'

export default {
  async fetch(request: Request, env: GatewayEnv, _ctx: ExecutionContext): Promise<Response> {
    const requestId = crypto.randomUUID()
    const startedAt = Date.now()
    const url = new URL(request.url)
    let agentId: string | undefined

    try {
      let response: Response

      if (request.method === 'GET' && url.pathname === '/health') {
        response = jsonResponse({
          ok: true,
          service: 'zeppeli-showcase-gateway',
          draftRepo: env.DRAFT_REPO,
          publicRepo: env.PUBLIC_REPO,
        })
      } else if (request.method === 'POST' && url.pathname === '/drafts') {
        const res = await handlePostDrafts(request, env)
        agentId = res.agentId
        response = res.response
      } else if (request.method === 'GET' && url.pathname === '/notes') {
        const res = await handleGetNotes(request, env)
        agentId = res.agentId
        response = res.response
      } else if (request.method === 'GET' && url.pathname === '/notes/content') {
        const res = await handleGetNoteContent(request, env)
        agentId = res.agentId
        response = res.response
      } else {
        throw new HttpError(404, 'NOT_FOUND', `Route ${request.method} ${url.pathname} not found`)
      }

      console.log(
        JSON.stringify({
          level: 'info',
          requestId,
          method: request.method,
          path: url.pathname,
          agentId: agentId ?? null,
          status: response.status,
          durationMs: Date.now() - startedAt,
        }),
      )
      return response
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      const code = error instanceof HttpError ? error.code : 'INTERNAL_ERROR'
      const message = error instanceof Error ? error.message : 'Unknown internal error'
      const details = error instanceof HttpError ? error.details : undefined

      console.error(
        JSON.stringify({
          level: status >= 500 ? 'error' : 'warn',
          requestId,
          method: request.method,
          path: url.pathname,
          agentId: agentId ?? null,
          status,
          code,
          error: message,
          durationMs: Date.now() - startedAt,
        }),
      )

      return jsonResponse(
        {
          ok: false,
          requestId,
          error: { code, message, ...(details ? { details } : {}) },
        },
        status,
      )
    }
  },
} satisfies ExportedHandler<GatewayEnv>
