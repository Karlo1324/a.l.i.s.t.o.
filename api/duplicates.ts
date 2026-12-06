import type { IncomingMessage, ServerResponse } from 'node:http'
import { withApiMiddleware } from '../server/middleware.ts'

const unavailable = { message: 'ML duplicate detection is unavailable. Nearby suggestions are still shown.' }

async function duplicates(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(body))
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(405, { message: 'Use POST.' })
  }
  const authorization = req.headers.authorization
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return send(401, { message: 'Staff sign-in is required.' })

  const { ALISTO_ML_URL, ALISTO_ML_SECRET } = process.env
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

  if (!url || !key || !ALISTO_ML_URL || !ALISTO_ML_SECRET) return send(503, unavailable)

  try {
    const profile = await fetch(new URL('/rest/v1/rpc/current_staff_profile', url), {
      method: 'POST', headers: { authorization, apikey: key }, redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    if (profile.status >= 500) return send(503, unavailable)
    if (!profile.ok) return send(403, { message: 'An active staff account is required.' })
    const staff = await profile.json()
    if (!(Array.isArray(staff) ? staff[0]?.id : staff?.id)) return send(403, { message: 'An active staff account is required.' })

    const limit = 128 * 1024
    let body = req.body
    if (body === undefined) {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        const bytes = Buffer.from(chunk)
        size += bytes.length
        if (size > limit) return send(413, { message: 'Too many report details.' })
        chunks.push(bytes)
      }
      body = Buffer.concat(chunks).toString('utf8')
    }
    if (Buffer.byteLength(typeof body === 'string' ? body : JSON.stringify(body)) > limit) return send(413, { message: 'Too many report details.' })
    let input
    try { input = typeof body === 'string' ? JSON.parse(body) : body } catch { return send(400, { message: 'Invalid JSON.' }) }
    const validReport = (r: unknown) => {
      if (!r || typeof r !== 'object') return false
      const { id, category, title, description, latitude, longitude, created_at, status } = r as Record<string, unknown>
      return typeof id === 'string' && id.length > 0 && id.length <= 64 &&
        typeof category === 'string' && category.length <= 64 && typeof title === 'string' && title.length <= 160 &&
        typeof description === 'string' && description.length <= 800 && typeof status === 'string' && status.length <= 32 &&
        typeof latitude === 'number' && Math.abs(latitude) <= 90 && typeof longitude === 'number' && Math.abs(longitude) <= 180 &&
        typeof created_at === 'string' && created_at.length <= 32 && Number.isFinite(Date.parse(created_at))
    }
    if (!validReport(input?.report) || !Array.isArray(input?.candidates) || input.candidates.length > 50 || !input.candidates.every(validReport) ||
        typeof input.max_distance_m !== 'number' || !(input.max_distance_m > 0 && input.max_distance_m <= 10000)) {
      return send(400, { message: 'Invalid duplicate check input.' })
    }
    const fields = ({ id, category, title, description, latitude, longitude, created_at, status }: typeof input.report) =>
      ({ id, category, title, description, latitude, longitude, created_at, status })
    const response = await fetch(new URL('/functions/v1/incident-assist', ALISTO_ML_URL), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-ML-Secret': ALISTO_ML_SECRET },
      body: JSON.stringify({ task: 'duplicate', input: { report: fields(input.report), candidates: input.candidates.map(fields), max_distance_m: input.max_distance_m, time_window_hours: 24 } }),
      redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return send(503, unavailable)
    const result = await response.json()
    if (!Array.isArray(result?.suggestion?.candidates)) return send(503, unavailable)
    return send(200, { candidates: result.suggestion.candidates })
  } catch {
    return send(503, unavailable)
  }
}

export default withApiMiddleware(duplicates, unavailable.message)
