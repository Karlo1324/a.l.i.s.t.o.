import { bearerToken, requireRole } from './token.ts'
import { HttpError } from '../http/response.ts'

const roles = { duplicates: ['ADMIN', 'OFFICIAL'], diagnostics: ['ADMIN'] } as const

export async function authorizeStaff(header: unknown, action: keyof typeof roles) {
  const authorization = `Bearer ${bearerToken(header, 'Staff sign-in is required.')}`
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const apikey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !apikey) throw new Error('Staff verification unavailable')
  const headers = { authorization, apikey }
  const response = await fetch(new URL('/rest/v1/rpc/current_staff_profile', url), {
    method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(5000),
  })
  if (response.status === 401) throw new HttpError(401, 'Staff session expired.')
  if (response.status === 403) throw new HttpError(403, 'Staff access is required.')
  if (!response.ok) throw new Error('Staff verification unavailable')
  const rows = await response.json()
  const actor = Array.isArray(rows) ? rows.length === 1 && rows[0] : rows
  if (!actor?.id) throw new HttpError(403, 'An active staff account is required.')
  requireRole(actor.role, roles[action])
  return { headers, url }
}
