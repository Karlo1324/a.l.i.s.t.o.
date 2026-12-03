import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

export const MAX_PHOTO_BYTES = 4_000_000
export const TICKET_SECONDS = 300
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value)
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type Photo = {
  id: string
  report_id: string
  cloudinary_public_id: string
  cloudinary_asset_id: string
  format: string
  version: number
  byte_size: number
}
export type ReportInput = {
  id: string; title: string; description: string; category: string
  lat: number; lng: number; source: 'GPS' | 'MANUAL'; landmark: string
  affected: number; danger: boolean; anonymous: boolean
}
export interface EvidenceServices {
  authenticate(token: string): Promise<string>
  upload(actorId: string, reportId: string, bytes: Buffer, mime: string): Promise<string>
  submit(token: string, report: ReportInput, photoIds: string[]): Promise<string>
  list(actorId: string, filter: { reportIds?: string[]; photoId?: string }): Promise<Photo[]>
  download(photo: Photo): Promise<{ bytes: Buffer; mime: string }>
}

type Ticket = { actorId: string; photoId: string; expires: number }
function signature(payload: string, secret: string): Buffer {
  if (!secret) throw new HttpError(503, 'Evidence service is not configured.')
  // Purpose separation: a photo ticket must never be usable as a Cloudinary signature.
  return createHmac('sha256', secret).update('alisto:photo-ticket:v1:' + payload).digest()
}
export function createTicket(actorId: string, photoId: string, secret: string, now = Date.now()): string {
  if (!isUuid(actorId) || !isUuid(photoId)) throw new HttpError(500, 'Invalid evidence metadata.')
  const payload = Buffer.from(JSON.stringify({ actorId, photoId, expires: Math.floor(now / 1000) + TICKET_SECONDS })).toString('base64url')
  return payload + '.' + signature(payload, secret).toString('base64url')
}
export function readTicket(ticket: string, secret: string, now = Date.now()): Ticket {
  const invalid = () => new HttpError(403, 'This photo link is invalid or expired. Refresh the report.')
  if (ticket.length > 1024) throw invalid()
  const [payload, supplied, extra] = ticket.split('.')
  if (!payload || !supplied || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(supplied)) throw invalid()
  const expected = signature(payload, secret)
  const actual = Buffer.from(supplied, 'base64url')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid()
  let value: unknown
  try { value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) } catch { throw invalid() }
  if (!isObject(value) || !isUuid(value.actorId) || !isUuid(value.photoId) || !Number.isInteger(value.expires)
    || Number(value.expires) <= Math.floor(now / 1000) || Number(value.expires) > Math.floor(now / 1000) + TICKET_SECONDS) throw invalid()
  return value as Ticket
}

export function validateImage(bytes: Buffer, mime: string): void {
  if (!bytes.length || bytes.length >= MAX_PHOTO_BYTES) throw new HttpError(413, 'Choose a photo under 4 MB.')
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const webp = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (!(mime === 'image/jpeg' && jpeg || mime === 'image/png' && png || mime === 'image/webp' && webp)) {
    throw new HttpError(415, 'Choose a valid JPEG, PNG, or WebP photo.')
  }
}

export function validateReport(value: unknown): ReportInput {
  if (!isObject(value) || !isUuid(value.id)) throw new HttpError(400, 'Invalid report ID.')
  const text = (key: string, min: number, max: number) => {
    const field = value[key]
    if (typeof field !== 'string' || field.trim().length < min || field.length > max) throw new HttpError(400, `Invalid report ${key}.`)
    return field.trim()
  }
  if (typeof value.lat !== 'number' || !Number.isFinite(value.lat) || Math.abs(value.lat) > 90
    || typeof value.lng !== 'number' || !Number.isFinite(value.lng) || Math.abs(value.lng) > 180) throw new HttpError(400, 'Invalid report location.')
  if (value.source !== 'GPS' && value.source !== 'MANUAL') throw new HttpError(400, 'Invalid location source.')
  if (!Number.isInteger(value.affected) || Number(value.affected) < 0 || Number(value.affected) > 1_000_000
    || typeof value.danger !== 'boolean' || typeof value.anonymous !== 'boolean') throw new HttpError(400, 'Invalid report details.')
  const category = text('category', 1, 30)
  if (!['flooding', 'road', 'building', 'tree', 'landslide', 'electrical', 'other'].includes(category)) throw new HttpError(400, 'Invalid report category.')
  return {
    id: value.id, title: text('title', 3, 180), description: text('description', 3, 10_000),
    category, lat: value.lat, lng: value.lng, source: value.source,
    landmark: typeof value.landmark === 'string' ? text('landmark', 0, 500) : '',
    affected: Number(value.affected), danger: value.danger, anonymous: value.anonymous,
  }
}

type ApiRequest = IncomingMessage & { body?: unknown }
async function readBody(req: ApiRequest, max: number): Promise<Buffer> {
  const length = Number(req.headers['content-length'] ?? 0)
  if (!Number.isFinite(length) || length < 0 || length > max) throw new HttpError(413, 'Request is too large.')
  // Vercel may have already parsed the request; the local Node server streams it.
  if (req.body !== undefined) {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
    if (body.length > max) throw new HttpError(413, 'Request is too large.')
    return body
  }
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > max) throw new HttpError(413, 'Request is too large.')
    parts.push(bytes)
  }
  return Buffer.concat(parts)
}
async function readJson(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new HttpError(415, 'Use application/json.')
  let value: unknown
  try { value = JSON.parse((await readBody(req, 64_000)).toString('utf8')) }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'Invalid JSON request.') }
  if (!isObject(value)) throw new HttpError(400, 'Expected a JSON object.')
  return value
}
const json = (res: ServerResponse, status: number, data: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
}

export function createEvidenceHandler(services: EvidenceServices, ticketSecret: string, now = () => Date.now()) {
  return async (req: ApiRequest, res: ServerResponse): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0')
    res.setHeader('CDN-Cache-Control', 'no-store')
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      const url = new URL(req.url ?? '', 'http://localhost')
      const action = url.searchParams.get('action')
      if (action === 'view') {
        if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); throw new HttpError(405, 'Method not allowed.') }
        const ticket = readTicket(url.searchParams.get('ticket') ?? '', ticketSecret, now())
        // A valid ticket is not enough: recheck the active account/report permission.
        const rows = await services.list(ticket.actorId, { photoId: ticket.photoId })
        const photo = rows.find(row => row.id === ticket.photoId)
        if (!photo) throw new HttpError(404, 'Photo not found or access is no longer permitted.')
        const { bytes, mime } = await services.download(photo)
        validateImage(bytes, mime)
        res.statusCode = 200
        res.setHeader('Content-Type', mime)
        res.setHeader('Content-Length', bytes.length)
        res.setHeader('Content-Disposition', 'inline')
        res.end(bytes)
        return
      }
      if (!['upload', 'submit', 'links'].includes(action ?? '')) throw new HttpError(404, 'Unknown evidence operation.')
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new HttpError(405, 'Method not allowed.') }
      const authorization = req.headers.authorization
      if (!authorization?.startsWith('Bearer ') || authorization.length > 16_384) throw new HttpError(401, 'Sign in to access report evidence.')
      const token = authorization.slice(7).trim()
      if (!token) throw new HttpError(401, 'Sign in to access report evidence.')
      const actorId = await services.authenticate(token)
      if (action === 'upload') {
        const reportId = url.searchParams.get('reportId')
        if (!isUuid(reportId)) throw new HttpError(400, 'Invalid report ID.')
        const mime = req.headers['content-type']?.split(';')[0].trim() ?? ''
        const bytes = await readBody(req, MAX_PHOTO_BYTES - 1)
        validateImage(bytes, mime)
        json(res, 201, { id: await services.upload(actorId, reportId, bytes, mime) })
      } else if (action === 'submit') {
        const body = await readJson(req)
        const report = validateReport(body.report)
        if (!Array.isArray(body.photoIds) || body.photoIds.length > 6 || !body.photoIds.every(isUuid)
          || new Set(body.photoIds).size !== body.photoIds.length) throw new HttpError(400, 'Choose up to six distinct photos.')
        const code = await services.submit(token, report, body.photoIds)
        json(res, 200, { id: report.id, code })
      } else {
        const body = await readJson(req)
        if (!Array.isArray(body.reportIds) || body.reportIds.length > 100 || !body.reportIds.every(isUuid)) throw new HttpError(400, 'Provide at most 100 report IDs.')
        const rows = body.reportIds.length ? await services.list(actorId, { reportIds: [...new Set(body.reportIds)] }) : []
        json(res, 200, { photos: rows.map(photo => ({
          id: photo.id, reportId: photo.report_id,
          url: '/api/evidence?action=view&ticket=' + encodeURIComponent(createTicket(actorId, photo.id, ticketSecret, now())),
        })) })
      }
    } catch (error) {
      // Never return upstream error bodies, signed Cloudinary URLs, tokens or secrets.
      json(res, error instanceof HttpError ? error.status : 502, {
        message: error instanceof HttpError ? error.message : 'The evidence service is temporarily unavailable. Please retry.',
      })
    }
  }
}
