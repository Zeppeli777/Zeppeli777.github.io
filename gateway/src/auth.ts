import { z } from 'zod'
import { HttpError, type AgentIdentity, type AgentScope, type GatewayEnv } from './types'

const AgentTokenRecordSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    tokenSha256: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/i, 'tokenSha256 must be a 64-char hex SHA-256 digest')
      .optional(),
    token: z.string().trim().min(16).optional(),
    scopes: z.array(z.enum(['draft:write', 'notes:read', 'drafts:read'])).min(1),
    enabled: z.boolean().default(true),
  })
  .refine((r) => Boolean(r.tokenSha256 || r.token), 'Each agent record requires tokenSha256 or token')

const AgentTokenListSchema = z.array(AgentTokenRecordSchema)

const textEncoder = new TextEncoder()

async function sha256Bytes(input: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', textEncoder.encode(input))
}

function hexToBytes(hex: string): ArrayBuffer {
  const normalized = hex.toLowerCase()
  const bytes = new Uint8Array(normalized.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes.buffer
}

async function constantTimeMatchesRecord(
  providedToken: string,
  record: z.infer<typeof AgentTokenRecordSchema>,
): Promise<boolean> {
  const providedDigest = await sha256Bytes(providedToken)
  const expectedDigest = record.tokenSha256
    ? hexToBytes(record.tokenSha256)
    : await sha256Bytes(record.token!)
  return crypto.subtle.timingSafeEqual(providedDigest, expectedDigest)
}

export function extractBearerToken(request: Request): string {
  const header = request.headers.get('Authorization')
  if (!header) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Missing Authorization header')
  }
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match || !match[1].trim()) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authorization header must use Bearer token')
  }
  return match[1].trim()
}

export async function authenticateAgent(
  request: Request,
  env: GatewayEnv,
  requiredScope: AgentScope,
): Promise<AgentIdentity> {
  const rawToken = extractBearerToken(request)
  if (!env.AGENT_TOKENS_JSON) {
    throw new HttpError(500, 'MISCONFIGURED', 'Gateway AGENT_TOKENS_JSON secret is not configured')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(env.AGENT_TOKENS_JSON)
  } catch {
    throw new HttpError(500, 'MISCONFIGURED', 'Gateway AGENT_TOKENS_JSON is invalid JSON')
  }

  const parsedRecords = AgentTokenListSchema.safeParse(parsedJson)
  if (!parsedRecords.success) {
    throw new HttpError(500, 'MISCONFIGURED', 'Gateway AGENT_TOKENS_JSON failed schema validation')
  }

  let matchedRecord: z.infer<typeof AgentTokenRecordSchema> | undefined
  for (const record of parsedRecords.data) {
    const isMatch = await constantTimeMatchesRecord(rawToken, record)
    if (isMatch) {
      matchedRecord = record
    }
  }

  if (!matchedRecord) {
    throw new HttpError(401, 'INVALID_TOKEN', 'Invalid agent bearer token')
  }

  if (!matchedRecord.enabled) {
    throw new HttpError(403, 'TOKEN_REVOKED', `Agent credential "${matchedRecord.id}" has been revoked`)
  }

  if (!matchedRecord.scopes.includes(requiredScope)) {
    throw new HttpError(
      403,
      'INSUFFICIENT_SCOPE',
      `Agent "${matchedRecord.id}" lacks required scope "${requiredScope}"`,
    )
  }

  return {
    id: matchedRecord.id,
    name: matchedRecord.name,
    scopes: matchedRecord.scopes,
  }
}
