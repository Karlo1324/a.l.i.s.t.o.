import { withApiMiddleware } from '../server/http/middleware.ts'
import { createClient } from '@supabase/supabase-js'
import { createOperationsHandler } from '../server/operations/operations.ts'

let handler: ReturnType<typeof createOperationsHandler> | undefined

export default withApiMiddleware(async (req, res) => {
  if (!handler) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key || !/^https:\/\//.test(url)) throw new Error('Operations backend not configured')
    const admin = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) }) },
    })
    handler = createOperationsHandler(admin)
  }
  await handler(req, res)
}, 'Operations are temporarily unavailable.')
