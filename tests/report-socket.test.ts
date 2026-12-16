import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { io } from 'socket.io-client'
import { attachReportSocket } from '../server/realtime/reportSocket.ts'

test('production origin checks precede authorization and expiring sessions disconnect', { timeout: 5000 }, async t => {
  const saved = process.env
  process.env = { ...saved, NODE_ENV: 'production', SOCKET_ALLOWED_ORIGINS: 'https://app.example' }
  t.after(() => { process.env = saved })
  const server = createServer()
  let checks = 0
  const hub = attachReportSocket(server, async () => {
    checks++
    return { userId: 'staff', area: 'north', expiresAt: Date.now() + 250 }
  })
  t.after(async () => { await hub.io.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const client = (origin: string) => io(`http://127.0.0.1:${address.port}`, {
    transports: ['websocket'], auth: { token: 'session' }, extraHeaders: { Origin: origin }, reconnection: false,
  })
  const blocked = client('https://other.example')
  t.after(() => { blocked.disconnect() })
  await once(blocked, 'connect_error')
  assert.equal(checks, 0)
  const allowed = client('https://app.example')
  t.after(() => { allowed.disconnect() })
  await once(allowed, 'connect')
  assert.equal(checks, 1)
  assert.equal((await once(allowed, 'disconnect'))[0], 'io server disconnect')
})

test('report updates reach only the reporter and matching staff, without payloads', { timeout: 5000 }, async t => {
  const server = createServer()
  const hub = attachReportSocket(server, async token => {
    if (token === 'invalid') throw new Error()
    return { userId: token, area: token === 'staff' ? 'north' : null, expiresAt: Date.now() + (token === 'expired' ? -1 : 60000) }
  })
  t.after(async () => { await hub.io.close() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const received: Record<string, unknown[][]> = {}
  await Promise.all(['reporter', 'staff', 'other', 'invalid', 'expired'].map(async token => {
    const client = io(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], auth: { token, area: 'north' }, reconnection: false })
    t.after(() => { client.disconnect() })
    received[token] = []
    client.on('reports:changed', (...args) => received[token].push(args))
    await once(client, ['invalid', 'expired'].includes(token) ? 'connect_error' : 'connect')
  }))
  hub.notify({})
  hub.notify({ reporter_id: 'reporter', barangay_id: 'north' })
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.deepEqual(received, { reporter: [[]], staff: [[]], other: [], invalid: [], expired: [] })
})
