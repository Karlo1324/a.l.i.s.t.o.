import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return reply({ message: 'Method not allowed.' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return reply({ message: 'Sign in as an administrator.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

  const { data: identity, error: identityError } = await caller.auth.getUser()
  if (identityError || !identity.user) return reply({ message: 'Your administrator session is invalid.' }, 401)
  const { data: profile } = await admin.from('profiles').select('role,account_status,barangay_id').eq('id', identity.user.id).single()
  if (profile?.role !== 'ADMIN' || profile.account_status !== 'ACTIVE') return reply({ message: 'Administrator access is required.' }, 403)
  if (!profile.barangay_id) return reply({ message: 'Assign your administrator account to a barangay before registering responders.' }, 400)

  const body = await request.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : ''
  if (!/^[^\s@]+@gmail\.com$/i.test(email)) return reply({ message: 'Enter a valid Gmail address.' }, 400)
  if (fullName.length < 2 || fullName.length > 80) return reply({ message: 'Responder name must be 2–80 characters.' }, 400)

  const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName, requested_role: 'OFFICIAL' },
  })
  if (inviteError || !invitation.user) {
    const message = inviteError?.message?.toLowerCase().includes('already')
      ? 'This Gmail is already registered. Use Promote registered account instead.'
      : inviteError?.message || 'Could not send the responder invitation.'
    return reply({ message }, 400)
  }

  const { error: profileError } = await admin.from('profiles').upsert({
    id: invitation.user.id,
    full_name: fullName,
    role: 'OFFICIAL',
    account_status: 'ACTIVE',
    barangay_id: profile.barangay_id,
  })
  if (profileError) return reply({ message: 'The invitation was sent, but the responder profile could not be completed.' }, 500)

  return reply({ id: invitation.user.id, email, full_name: fullName })
})

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}
