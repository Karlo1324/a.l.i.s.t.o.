import { withApiMiddleware } from '../server/http/middleware.ts'
import { authorizeStaff } from '../server/auth/staff.ts'
import { sendJson } from '../server/http/response.ts'
import { snapshot } from '../server/monitoring/metrics.ts'
import { configuredEndpoint } from '../server/ml/duplicates.ts'

export default withApiMiddleware(async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return sendJson(res, 405, { message: 'Use GET.' })
  }
  const start = performance.now()
  await authorizeStaff(req.headers.authorization, 'diagnostics')
  const databaseMs = Math.round(performance.now() - start)
  const endpoint = configuredEndpoint()
  let ml = 'not_configured'
  if (endpoint) {
    try {
      const check = await fetch(new URL('/health', endpoint), { redirect: 'error', signal: AbortSignal.timeout(2500) })
      ml = check.ok && (await check.json()).status === 'ok' ? 'available' : 'unavailable'
    } catch { ml = 'unavailable' }
  }
  const env = process.env
  sendJson(res, 200, { ...snapshot(), databaseMs, ml,
    cloudinaryConfigured: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) })
}, 'Diagnostics unavailable.')
