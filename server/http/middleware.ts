import { randomUUID } from 'node:crypto'
import { retryAfter } from './limits.ts'
import { HttpError, sendJson } from './response.ts'
import { monitor } from '../monitoring/metrics.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'

type ApiHandler<Request extends IncomingMessage> = (req: Request, res: ServerResponse) => void | Promise<void>

export function withApiMiddleware<Request extends IncomingMessage>(handler: ApiHandler<Request>, unavailableMessage: string): ApiHandler<Request> {
  return async (req, res) => {
    const requestId = randomUUID()
    res.setHeader('X-Request-Id', requestId)
    res.setHeader('Cache-Control', 'private, no-store, max-age=0')
    res.setHeader('CDN-Cache-Control', 'no-store')
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')

    try {
      const path = (req.url ?? '').split('?', 1)[0]
      monitor(res, requestId, path)
      const retry = retryAfter(req, path)
      if (retry) {
        res.setHeader('Retry-After', String(retry))
        return sendJson(res, 429, { message: 'Too many requests. Please retry later.', requestId })
      }
      const length = req.headers['content-length']
      if (length !== undefined && !/^\d+$/.test(length)) throw new HttpError(400, 'Invalid request length.')
      if (Number(length) > 4_000_000) throw new HttpError(413, 'Request is too large.')
      if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') throw new HttpError(415, 'Use an uncompressed request.')
      await handler(req, res)
    } catch (error) {
      if (res.writableEnded || res.destroyed) return
      if (res.headersSent) {
        res.destroy()
        return
      }
      const clientError = error instanceof HttpError && error.status >= 400 && error.status < 500
      sendJson(res, clientError ? error.status : 503, { message: clientError ? error.message : unavailableMessage, requestId })
    }
  }
}
