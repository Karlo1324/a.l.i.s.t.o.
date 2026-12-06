import { createServer } from 'node:http'
import dotenv from 'dotenv'
import evidence from '../api/evidence.ts'
import operations from '../api/operations.ts'
import duplicates from '../api/duplicates.ts'
import weather from '../api/weather.ts'
import profilePhoto from '../api/profile-photo.ts'

dotenv.config({ path: ['.env.local', '.env'], quiet: true })
const port = Number(process.env.API_PORT || 8787)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid port.')

const server = createServer((req, res) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
  if (pathname === '/api/evidence') { void evidence(req, res); return }
  if (pathname === '/api/operations') { void operations(req, res); return }
  if (pathname === '/api/duplicates') { void duplicates(req, res); return }
  if (pathname === '/api/weather') { void weather(req, res); return }
  if (pathname === '/api/profile-photo') { void profilePhoto(req, res); return }
  res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ message: 'Not found.' }))
})
server.requestTimeout = 45_000
server.headersTimeout = 10_000
server.listen(port, '127.0.0.1', () => console.log(`API listening on http://127.0.0.1:${port}`))
