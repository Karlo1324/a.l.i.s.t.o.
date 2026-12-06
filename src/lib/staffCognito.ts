const clientId = import.meta.env.VITE_COGNITO_APP_CLIENT_ID?.trim()
const domain = import.meta.env.VITE_COGNITO_DOMAIN?.trim()
const attemptKey = 'alisto:cognito-staff-attempt'
const statePrefix = 'alisto-staff.'

function hostedOrigin() {
  try {
    const url = new URL(domain ?? '')
    if (url.protocol === 'https:' && url.href === `${url.origin}/`) return url.origin
  } catch { /* Invalid configuration leaves the pilot disabled. */ }
}

const origin = hostedOrigin()
export const staffPilotEnabled = Boolean(origin && clientId)
const redirectUri = () => new URL(window.location.pathname, window.location.origin).href

export function isStaffPilotCallback() {
  return staffPilotEnabled && new URLSearchParams(window.location.search).get('state')?.startsWith(statePrefix) === true
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function startStaffPilotLogin() {
  const state = statePrefix + base64url(crypto.getRandomValues(new Uint8Array(32)))
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  const redirect = redirectUri()
  sessionStorage.setItem(attemptKey, JSON.stringify({ state, verifier, redirect, expires: Date.now() + 10 * 60_000 }))
  const url = new URL('/oauth2/authorize', origin)
  url.search = new URLSearchParams({ client_id: clientId!, redirect_uri: redirect, response_type: 'code', scope: 'openid', state, code_challenge_method: 'S256', code_challenge: challenge }).toString()
  window.location.assign(url)
}

export async function finishStaffPilotLogin(): Promise<{ token: string; expiresAt: number }> {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  for (const field of ['code', 'state', 'error', 'error_description']) url.searchParams.delete(field)
  url.hash = 'staff-pilot'
  window.history.replaceState(window.history.state, '', url)

  const raw = sessionStorage.getItem(attemptKey)
  const attempt = raw && JSON.parse(raw)
  if (!attempt || attempt.state !== state || attempt.redirect !== redirectUri() || !(attempt.expires > Date.now())) {
    throw new Error('This sign-in link has expired. Please start again.')
  }
  sessionStorage.removeItem(attemptKey)
  if (!code) throw new Error('Sign-in wasn’t completed. Please try again.')

  const requestedAt = Date.now()
  const response = await fetch(new URL('/oauth2/token', origin), {
    method: 'POST', cache: 'no-store',
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId!, code, redirect_uri: attempt.redirect, code_verifier: attempt.verifier }),
  })
  if (!response.ok) throw new Error('Couldn’t complete sign-in. Please try again.')
  const { access_token, expires_in } = await response.json()
  if (typeof access_token !== 'string' || !access_token || !Number.isFinite(expires_in) || expires_in <= 0) throw new Error('Couldn’t verify your session. Please try again.')
  return { token: access_token, expiresAt: requestedAt + expires_in * 1000 }
}

export function signOutStaffPilot() {
  const url = new URL('/logout', origin)
  url.search = new URLSearchParams({ client_id: clientId!, logout_uri: redirectUri() }).toString()
  window.location.replace(url)
}
