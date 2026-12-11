import { authenticateAgent } from '../auth'
import { createAtomicDraftPr } from '../github'
import { HttpError, jsonResponse, type GatewayEnv } from '../types'
import { validateMultipartSubmission } from '../validation'

export async function handlePostDrafts(
  request: Request,
  env: GatewayEnv,
): Promise<{ response: Response; agentId: string }> {
  const agent = await authenticateAgent(request, env, 'draft:write')

  if (!env.GITHUB_DRAFT_PAT) {
    throw new HttpError(500, 'MISCONFIGURED', 'Gateway GITHUB_DRAFT_PAT secret is not configured')
  }

  const contentType = request.headers.get('Content-Type') || ''
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    throw new HttpError(400, 'INVALID_CONTENT_TYPE', 'POST /drafts requires multipart/form-data')
  }

  const maxPayloadBytes = Number(env.MAX_PAYLOAD_BYTES || 5 * 1024 * 1024)
  const maxAssetBytes = Number(env.MAX_ASSET_BYTES || 512 * 1024)

  const contentLength = Number(request.headers.get('Content-Length') || 0)
  if (contentLength > maxPayloadBytes) {
    throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds MAX_PAYLOAD_BYTES')
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    throw new HttpError(400, 'INVALID_MULTIPART', 'Failed to parse multipart/form-data payload')
  }

  const overwriteFlag = formData.get('overwrite')
  const overwrite = typeof overwriteFlag === 'string' && overwriteFlag.toLowerCase() === 'true'

  const submission = await validateMultipartSubmission(formData, {
    maxPayloadBytes,
    maxAssetBytes,
  })

  const result = await createAtomicDraftPr({
    repo: env.DRAFT_REPO,
    baseBranch: env.DRAFT_BASE_BRANCH || 'main',
    pat: env.GITHUB_DRAFT_PAT,
    agent,
    submission,
    overwrite,
  })

  return {
    agentId: agent.id,
    response: jsonResponse(
      {
        ok: true,
        submittedBy: { id: agent.id, name: agent.name },
        ...result,
      },
      201,
    ),
  }
}
