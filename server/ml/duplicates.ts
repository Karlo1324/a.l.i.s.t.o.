const ENDPOINT_PATH = '/functions/v1/incident-assist'
const REQUEST_TIMEOUT_MS = 8_000
const MAX_RESPONSE_BYTES = 256 * 1024
const MIN_SECRET_LENGTH = 32

export function configuredEndpoint(): URL | null {
  const rawUrl = process.env.ALISTO_ML_URL
  const secret = process.env.ALISTO_ML_SECRET
  if (!rawUrl || !secret || secret.length < MIN_SECRET_LENGTH || /[\r\n]/.test(secret)) return null

  try {
    const base = new URL(rawUrl)
    const loopback = base.hostname === 'localhost' || base.hostname === '127.0.0.1' || base.hostname === '[::1]'
    if (base.username || base.password || base.search || base.hash) return null
    if (base.protocol !== 'https:' && !(loopback && base.protocol === 'http:')) return null
    return new URL(ENDPOINT_PATH, base)
  } catch {
    return null
  }
}

/** Requests duplicate suggestions from the configured, authenticated ML service. */
export async function queryDuplicateModel(input: unknown): Promise<unknown[] | null> {
  const endpoint = configuredEndpoint()
  const secret = process.env.ALISTO_ML_SECRET
  if (!endpoint || !secret) return null

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-ML-Secret': secret },
      body: JSON.stringify({ task: 'duplicate', input }),
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const contentLength = Number(response.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) return null
    const payload: unknown = await response.json()
    if (!payload || typeof payload !== 'object' || !('suggestion' in payload)) return null
    const suggestion = payload.suggestion
    if (!suggestion || typeof suggestion !== 'object' || !('candidates' in suggestion) || !Array.isArray(suggestion.candidates)) return null
    return suggestion.candidates
  } catch {
    return null
  }
}
