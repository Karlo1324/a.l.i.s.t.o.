import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { HttpError, MAX_PHOTO_BYTES, isUuid, validateImage } from './evidence.ts'
import type { ProfilePhotoServices } from './profilePhotoServices.ts'

const ticketSeconds = 300
const endpoint = '/api/profile-photo'
type Ticket = { profileId: string; photoId: string; expires: number }
type Request = IncomingMessage & { body?: unknown }

function signature(payload: string, secret: string) {
  if (!secret) throw new HttpError(503, 'Profile photo service is not configured.')
  return createHmac('sha256', secret).update('alisto:profile-photo-ticket:v1:' + payload).digest()
}
function makeTicket(profileId: string, photoId: string, secret: string) {
  const payload = Buffer.from(JSON.stringify({ profileId, photoId, expires: Math.floor(Date.now() / 1000) + ticketSeconds })).toString('base64url')
  return `${payload}.${signature(payload, secret).toString('base64url')}`
}
function parseTicket(ticket: string, secret: string): Ticket {
  const invalid = () => new HttpError(403, 'This profile photo link is invalid or expired.')
  if (ticket.length > 1024) throw invalid()
  const [payload, supplied, extra] = ticket.split('.')
  if (!payload || !supplied || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(supplied)) throw invalid()
  const expected = signature(payload, secret)
  const actual = Buffer.from(supplied, 'base64url')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid()
  let parsed: unknown
  try { parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) } catch { throw invalid() }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw invalid()
  const value = parsed as Partial<Ticket>
  const now = Math.floor(Date.now() / 1000)
  if (!isUuid(value.profileId) || !isUuid(value.photoId) || !Number.isInteger(value.expires)
    || Number(value.expires) <= now || Number(value.expires) > now + ticketSeconds) throw invalid()
  return value as Ticket
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
}
async function readBody(req: Request): Promise<Buffer> {
  const length = Number(req.headers['content-length'] ?? 0)
  if (!Number.isFinite(length) || length < 0 || length >= MAX_PHOTO_BYTES) throw new HttpError(413, 'Choose a photo under 4 MB.')
  if (req.body !== undefined) {
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
    if (!bytes.length || bytes.length >= MAX_PHOTO_BYTES) throw new HttpError(413, 'Choose a photo under 4 MB.')
    return bytes
  }
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += part.length
    if (total >= MAX_PHOTO_BYTES) throw new HttpError(413, 'Choose a photo under 4 MB.')
    chunks.push(part)
  }
  if (!total) throw new HttpError(400, 'Choose a profile photo first.')
  return Buffer.concat(chunks)
}

export function createProfilePhotoHandler(services: ProfilePhotoServices, ticketSecret: string) {
  return async (req: Request, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0')
    res.setHeader('CDN-Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      const url = new URL(req.url ?? '', 'http://localhost')
      const action = url.searchParams.get('action')
      if (action === 'view') {
        if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); throw new HttpError(405, 'Method not allowed.') }
        const ticket = parseTicket(url.searchParams.get('ticket') ?? '', ticketSecret)
        const photo = await services.current(ticket.profileId)
        if (!photo || photo.id !== ticket.photoId) throw new HttpError(404, 'Profile photo not found.')
        const result = await services.download(photo)
        validateImage(result.bytes, result.mime)
        res.statusCode = 200
        res.setHeader('Content-Type', result.mime)
        res.setHeader('Content-Length', result.bytes.length)
        res.setHeader('Content-Disposition', 'inline')
        res.end(result.bytes)
        return
      }
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new HttpError(405, 'Method not allowed.') }
      const authorization = req.headers.authorization
      if (typeof authorization !== 'string' || !/^Bearer \S+$/i.test(authorization) || authorization.length > 16_384) {
        throw new HttpError(401, 'Sign in to manage your profile photo.')
      }
      const actorId = await services.authenticate(authorization.slice(7).trim())
      if (action === 'link') {
        const photo = await services.current(actorId)
        const link = photo ? `${endpoint}?action=view&ticket=${encodeURIComponent(makeTicket(actorId, photo.id, ticketSecret))}` : null
        send(res, 200, { url: link })
        return
      }
      if (action !== 'upload') throw new HttpError(404, 'Unknown profile photo operation.')
      const mime = req.headers['content-type']?.split(';')[0].trim() ?? ''
      const bytes = await readBody(req)
      validateImage(bytes, mime)
      const photo = await services.upload(actorId, bytes, mime)
      send(res, 201, { url: `${endpoint}?action=view&ticket=${encodeURIComponent(makeTicket(actorId, photo.id, ticketSecret))}` })
    } catch (error) {
      send(res, error instanceof HttpError ? error.status : 502, {
        message: error instanceof HttpError ? error.message : 'Profile photo service is temporarily unavailable. Please retry.',
      })
    }
  }
}
