import type { SupabaseClient } from '@supabase/supabase-js'
import { HttpError } from '../http/response.ts'

export async function activeAccount(identity: SupabaseClient, admin: SupabaseClient, token: string) {
  // Identity always comes from Supabase Auth, never an unverified token payload.
  const { data, error } = await identity.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Sign in again.')
  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('account_status').eq('id', data.user.id).maybeSingle()
  if (profileError) throw new HttpError(503, 'Account verification is temporarily unavailable.')
  if (profile?.account_status !== 'ACTIVE') throw new HttpError(403, 'An active account is required.')
  return data.user.id
}
