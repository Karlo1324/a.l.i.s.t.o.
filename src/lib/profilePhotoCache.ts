type CachedPhoto = { url: string | null; expiresAt: number }

const cache = new Map<string, CachedPhoto>()
const pending = new Map<string, Promise<string | null>>()
const linkLifetimeMs = 4 * 60_000
const emptyLifetimeMs = 15_000

function profileId(token: string) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(payload)) as { sub?: unknown }
    if (typeof claims.sub === 'string' && claims.sub) return claims.sub
  } catch { /* Use the token as a session-specific fallback key. */ }
  return token
}

export function getCachedProfilePhoto(token: string) {
  return getCachedProfilePhotoForUser(profileId(token))
}

export function getCachedProfilePhotoForUser(userId: string) {
  const entry = cache.get(userId)
  return entry && entry.expiresAt > Date.now() ? entry.url : undefined
}

export function loadProfilePhoto(token: string): Promise<string | null> {
  const key = profileId(token)
  const existing = cache.get(key)
  if (existing && existing.expiresAt > Date.now()) return Promise.resolve(existing.url)
  const request = pending.get(key)
  if (request) return request

  const loading = (async () => {
    const response = await fetch('/api/profile-photo?action=link', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store',
    })
    const result = await response.json().catch(() => null)
    if (!response.ok) throw new Error(result?.message || 'Could not load your profile photo.')
    if (typeof result?.url !== 'string') {
      cache.set(key, { url: null, expiresAt: Date.now() + emptyLifetimeMs })
      return null
    }
    const imageResponse = await fetch(result.url, { cache: 'no-store' })
    if (!imageResponse.ok) throw new Error('Could not load your profile photo.')
    const blob = await imageResponse.blob()
    const objectUrl = URL.createObjectURL(blob)
    const previous = cache.get(key)?.url
    cache.set(key, { url: objectUrl, expiresAt: Date.now() + linkLifetimeMs })
    if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous)
    return objectUrl
  })().finally(() => { pending.delete(key) })
  pending.set(key, loading)
  return loading
}

export function cacheUploadedProfilePhoto(token: string, url: string) {
  const key = profileId(token)
  const loading = fetch(url, { cache: 'no-store' }).then(response => {
    if (!response.ok) throw new Error('Could not load the saved profile photo.')
    return response.blob()
  }).then(blob => {
    const objectUrl = URL.createObjectURL(blob)
    const previous = cache.get(key)?.url
    cache.set(key, { url: objectUrl, expiresAt: Date.now() + linkLifetimeMs })
    if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous)
    return objectUrl
  })
  return loading
}
