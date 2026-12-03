import type { IncomingMessage, ServerResponse } from 'node:http'
import { createEvidenceHandler, HttpError } from '../../server/evidence.ts'
import { createServices } from '../../server/services.ts'

let handler: ReturnType<typeof createEvidenceHandler> | undefined

export default async function evidence(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (!handler) {
      const { services, ticketSecret } = createServices()
      handler = createEvidenceHandler(services, ticketSecret)
    }
    await handler(req, res)
  } catch (error) {
    res.statusCode = error instanceof HttpError ? error.status : 503
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ message: error instanceof HttpError ? error.message : 'Evidence service is unavailable.' }))
  }
}
