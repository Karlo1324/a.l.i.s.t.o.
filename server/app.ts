import { createServer, type RequestListener } from 'node:http'
import evidence from '../api/evidence.ts'
import operations from '../api/operations.ts'
import duplicates from '../api/duplicates.ts'
import weather from '../api/weather.ts'
import profilePhoto from '../api/profile-photo.ts'
import health from '../api/health.ts'
import diagnostics from '../api/diagnostics.ts'
import { withApiMiddleware } from './http/middleware.ts'
import { sendJson } from './http/response.ts'

const routes = new Map<string, RequestListener>([
  ['/api/evidence', evidence], ['/api/operations', operations], ['/api/duplicates', duplicates],
  ['/api/weather', weather], ['/api/profile-photo', profilePhoto], ['/api/health', health],
  ['/api/diagnostics', diagnostics],
])
const notFound = withApiMiddleware((_req, res) => sendJson(res, 404, { message: 'Not found.' }), 'Service unavailable.')

export function createApiServer() {
  const server = createServer((req, res) => {
    const path = (req.url ?? '').split('?', 1)[0]
    const handle = routes.get(path) ?? notFound
    void handle(req, res)
  })
  server.requestTimeout = 45_000
  server.headersTimeout = 10_000
  return server
}
