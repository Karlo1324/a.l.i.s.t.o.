import { createPublicKey, verify, type KeyObject } from 'node:crypto'
import { HttpError } from '../evidence/evidence.ts'

const JWKS_TTL_MS = 5 * 60_000
const REFRESH_INTERVAL_MS = 30_000
const MAX_JWKS_BYTES = 64_000
const invalid = () => new HttpError(401, 'Your session has expired. Sign in again.')
const unavailable = () => new HttpError(503, 'Cognito verification is temporarily unavailable.')
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function decodePart(part: string): unknown {
  if (!/^[A-Za-z0-9_-]+$/.test(part) || part.length % 4 === 1) throw invalid()
  const bytes = Buffer.from(part, 'base64url')
  if (bytes.toString('base64url') !== part) throw invalid()
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
  catch { throw invalid() }
}

async function readJwks(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) throw unavailable()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_JWKS_BYTES) throw unavailable()
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) }
  catch { throw unavailable() }
}

/** Creates an isolated verifier; fetch is injectable for offline tests. */
export function createCognitoAuthenticator(env: NodeJS.ProcessEnv = process.env, fetchJwks: typeof fetch = fetch): (token: string) => Promise<string> {
  const region = env.COGNITO_REGION
  const pool = env.COGNITO_USER_POOL_ID
  const client = env.COGNITO_APP_CLIENT_ID
  if (!region || !/^[a-z]{2}(?:-gov)?-[a-z]+-\d+$/.test(region) || !pool || !pool.startsWith(`${region}_`)
    || !/^[A-Za-z0-9]+$/.test(pool.slice(region.length + 1)) || !client || !/^[A-Za-z0-9]+$/.test(client)) {
    throw new HttpError(503, 'Cognito verification is not configured.')
  }
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${pool}`
  const jwksUrl = `${issuer}/.well-known/jwks.json`
  let keys = new Map<string, KeyObject>()
  let fetchedAt = 0
  let expiresAt = 0
  let pending: Promise<void> | undefined

  function refresh(): Promise<void> {
    if (pending) return pending
    pending = (async () => {
      try {
        const response = await fetchJwks(jwksUrl, { redirect: 'error', signal: AbortSignal.timeout(5_000) })
        const jwks = await readJwks(response)
        if (!isObject(jwks) || !Array.isArray(jwks.keys) || !jwks.keys.length || jwks.keys.length > 32) throw unavailable()
        const next = new Map<string, KeyObject>()
        for (const raw of jwks.keys) {
          if (!isObject(raw) || raw.kty !== 'RSA' || typeof raw.kid !== 'string' || !raw.kid || raw.kid.length > 256
            || typeof raw.n !== 'string' || typeof raw.e !== 'string' || raw.alg !== undefined && raw.alg !== 'RS256'
            || raw.use !== undefined && raw.use !== 'sig' || raw.key_ops !== undefined && (!Array.isArray(raw.key_ops) || !raw.key_ops.includes('verify'))
            || next.has(raw.kid)) throw unavailable()
          const key = createPublicKey({ key: { kty: 'RSA', n: raw.n, e: raw.e }, format: 'jwk' })
          if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw unavailable()
          next.set(raw.kid, key)
        }
        keys = next
        fetchedAt = Date.now()
        expiresAt = fetchedAt + JWKS_TTL_MS
      } catch { throw unavailable() }
    })().finally(() => { pending = undefined })
    return pending
  }

  return async (token: string): Promise<string> => {
    if (typeof token !== 'string' || token.length > 16_384) throw invalid()
    const parts = token.split('.')
    if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) throw invalid()
    const header = decodePart(parts[0])
    const claims = decodePart(parts[1])
    if (!isObject(header) || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || header.kid.length > 256
      || header.crit !== undefined || !isObject(claims)) throw invalid()
    const now = Math.floor(Date.now() / 1000)
    if (claims.iss !== issuer || claims.token_use !== 'access' || claims.client_id !== client
      || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 256
      || !Number.isSafeInteger(claims.exp) || Number(claims.exp) <= now
      || claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || Number(claims.nbf) > now)) throw invalid()
    const signature = Buffer.from(parts[2], 'base64url')
    if (signature.toString('base64url') !== parts[2]) throw invalid()
    if (Date.now() >= expiresAt) await refresh()
    let key = keys.get(header.kid)
    if (!key && Date.now() - fetchedAt >= REFRESH_INTERVAL_MS) {
      await refresh()
      key = keys.get(header.kid)
    }
    if (!key || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, signature)) throw invalid()
    return claims.sub
  }
}

let defaultAuthenticator: ReturnType<typeof createCognitoAuthenticator> | undefined
/** Verifies a raw Cognito access JWT and returns its subject (not a Bearer header). */
export function authenticateCognitoAccessToken(token: string): Promise<string> {
  defaultAuthenticator ??= createCognitoAuthenticator()
  return defaultAuthenticator(token)
}
