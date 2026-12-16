import dotenv from 'dotenv'
import { createApiServer } from './app.ts'
import { startReportSocket } from './realtime/reportSocket.ts'
import { startPhotoScheduler } from './jobs/photoScheduler.ts'
import { setRealtimeStats } from './monitoring/metrics.ts'
import { startLocalModel } from './ml/local.ts'

const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production'
if (production) process.env.NODE_ENV = 'production'
else dotenv.config({ path: ['.env.local', '.env'], quiet: true })
const port = Number(process.env.API_PORT || (production && process.env.PORT) || 8787)
const host = process.env.API_HOST || '127.0.0.1'
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API port.')
if (production && process.argv.includes('--ml')) throw new Error('Use a separately hosted model in production.')
if (production) {
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']) {
    if (!process.env[key]) throw new Error(`Missing server setting: ${key}`)
  }
  if (new URL(process.env.SUPABASE_URL!).protocol !== 'https:') throw new Error('Production Supabase requires HTTPS.')
}
const server = createApiServer()
const stopScheduler = startPhotoScheduler()
const realtime = startReportSocket(server)
setRealtimeStats(realtime?.stats)
const model = process.argv.includes('--ml') ? await startLocalModel() : undefined
server.listen(port, host, () => console.log(`API listening on http://${host}:${port}`))
let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  stopScheduler()
  model?.kill()
  setRealtimeStats(undefined)
  const deadline = setTimeout(() => process.exit(1), 30_000)
  deadline.unref()
  if (realtime) void realtime.close().catch(() => { process.exitCode = 1 })
  else server.close()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
process.once('exit', () => model?.kill())
