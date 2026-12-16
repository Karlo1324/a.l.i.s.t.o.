import { withApiMiddleware } from '../server/http/middleware.ts'
import { sendJson } from '../server/http/response.ts'

export default withApiMiddleware((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return sendJson(res, 405, { message: 'Use GET or HEAD.' })
  }
  sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() })
}, 'Health check unavailable.')
