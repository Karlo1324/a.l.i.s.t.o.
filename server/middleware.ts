import { randomUUID } from 'node:crypto'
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
      await handler(req, res)
    } catch {
      if (res.writableEnded || res.destroyed) return
      if (res.headersSent) {
        res.destroy()
        return
      }
      res.statusCode = 503
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ message: unavailableMessage, requestId }))
    }
  }
}
