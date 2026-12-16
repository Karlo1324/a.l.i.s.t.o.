import { once } from 'node:events'
import type { IncomingMessage } from 'node:http'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiServer } from '../server/app.ts'
import { clientAddress, createLimiter } from '../server/http/limits.ts'

test('bounded rate windows expire and forwarded IPs require a trusted direct proxy', t => {
  const limit = createLimiter(1)
  assert.equal(limit('one', 1, 0), 0)
  assert.equal(limit('one', 1, 5000), 55)
  assert.equal(limit('two', 1, 5000), 60)
  assert.equal(limit('two', 1, 60000), 0)
  const env = process.env
  t.after(() => { process.env = env })
  process.env = {}
  const req = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-real-ip': '192.0.2.1' } } as IncomingMessage
  assert.equal(clientAddress(req), '127.0.0.1')
  process.env.TRUSTED_PROXY_IP = '127.0.0.1'
  assert.equal(clientAddress(req), '192.0.2.1')
})

test('HTTP routes: public health, private diagnostics, bounded traffic and no sensitive error details', { timeout: 10000 }, async t => {
  const server = createApiServer()
  const env = process.env
  process.env = { SUPABASE_URL: 'https://database.invalid', SUPABASE_ANON_KEY: 'mock' }
  t.after(() => { server.close(); process.env = env })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const request = fetch.bind(globalThis)
  const base = `http://127.0.0.1:${address.port}/api/`
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.pathname, '/rest/v1/rpc/current_staff_profile')
    const admin = new Headers(init.headers).get('authorization') === 'Bearer admin'
    return Response.json([{ id: 'user', role: admin ? 'ADMIN' : 'OFFICIAL' }])
  })
  const health = await request(base + 'health')
  assert.equal((await health.json()).status, 'ok')
  assert.ok(health.headers.get('x-request-id'))
  assert.equal((await request(base + 'health', { method: 'POST' })).status, 405)
  assert.equal((await request(base + 'unknown')).status, 404)
  assert.equal((await request(base + 'diagnostics')).status, 401)
  const diagnostics = (role: string) => request(base + 'diagnostics', { headers: { authorization: 'Bearer ' + role } })
  assert.equal((await diagnostics('official')).status, 403)
  const result = await diagnostics('admin')
  assert.equal(result.status, 200)
  const body = await result.json()
  assert.equal(body.ml, 'not_configured')
  assert.equal(body.realtime, null)
  assert.doesNotMatch(JSON.stringify(body), /database.invalid|mock|Bearer/)
  for (let i = 0; i < 12; i++) await request(base + 'diagnostics')
  const limited = await request(base + 'diagnostics')
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)
  assert.equal((await request(base + 'health')).status, 200)
})
