import type { IncomingMessage, ServerResponse } from 'node:http'
import { withApiMiddleware } from '../server/http/middleware.ts'
import { authorizeStaff } from '../server/auth/staff.ts'
import { sendJson } from '../server/http/response.ts'
import { queryDuplicateModel } from '../server/ml/duplicates.ts'

type PhotoPair = { candidate_id: string; exact_match: boolean; distance: number | null }
type TextCandidate = { candidate_id: string; score: number; text_similarity: number; distance_m: number; hours_apart: number }

const unavailable = { message: 'ML duplicate detection is unavailable. Nearby suggestions are still shown.' }

async function duplicates(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const send = (status: number, body: unknown) => sendJson(res, status, body)
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(405, { message: 'Use POST.' })
  }
  const { headers, url } = await authorizeStaff(req.headers.authorization, 'duplicates')
  try {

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
    const id = input.report.id
    if (input.report_id !== undefined && input.report_id !== id) return send(400, { message: 'Report IDs must match.' })
    const radius = input.max_distance_m
    const textInput = { report: fields(input.report), candidates: input.candidates.map(fields), max_distance_m: radius, time_window_hours: 24 }

    const rpc = async (name: string) => {
      const response = await fetch(new URL(`/rest/v1/rpc/${name}`, url), {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_report_id: id }), redirect: 'error', signal: AbortSignal.timeout(7000),
      })
      if (!response.ok) throw new Error('Photo check unavailable')
      return response.json()
    }
    const [text, photos, coverage] = await Promise.all([
      queryDuplicateModel(textInput), rpc('report_photo_matches').catch(() => null),
      rpc('report_photo_coverage').catch(() => undefined),
    ])
    const matches: PhotoPair[] = Array.isArray(photos) ? photos : []
    const status = !Array.isArray(photos) || coverage === undefined ? 'unavailable'
      : coverage === null && !matches.length ? 'no_photos' : coverage === true && matches.length < 50 ? 'ready' : 'incomplete'
    const candidates = text?.filter((value): value is TextCandidate => {
      const c = value as Partial<TextCandidate> | null
      return typeof c?.candidate_id === 'string' && typeof c.score === 'number' && c.score >= 0 && c.score <= 1 && Number.isFinite(c.distance_m)
    }).map(candidate => {
      const pair = matches.find(p => p.candidate_id === candidate.candidate_id)
      if (!pair || !Number.isFinite(candidate.text_similarity) || !Number.isFinite(candidate.hours_apart)) return candidate
      const photo = pair.exact_match ? 1 : 1 - (pair.distance ?? 64) / 64
      const score = .4 * photo + .25 * candidate.text_similarity + .25 * Math.max(0, 1 - candidate.distance_m / radius)
        + .1 * Math.max(0, 1 - candidate.hours_apart / 24)
      return { ...candidate, photo_score: photo, original_score: candidate.score, score: Math.round(score * 10000) / 10000 }
    }) ?? null
    return send(200, { candidates, photo_matches: matches, photo_status: status })
  } catch {
    return send(503, unavailable)
  }
}

export default withApiMiddleware(duplicates, unavailable.message)
