import { withApiMiddleware } from '../server/http/middleware.ts'
import { createEvidenceHandler } from '../server/evidence/evidence.ts'
import { createServices } from '../server/evidence/services.ts'

let handler: ReturnType<typeof createEvidenceHandler> | undefined

export default withApiMiddleware(async (req, res) => {
  if (!handler) {
    const { services, ticketSecret } = createServices()
    handler = createEvidenceHandler(services, ticketSecret)
  }
  await handler(req, res)
}, 'Evidence service is unavailable.')
