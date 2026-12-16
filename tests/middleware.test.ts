import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import test from 'node:test'
import duplicates from '../api/duplicates.ts'
import { withApiMiddleware } from '../server/http/middleware.ts'

function response() {
  const headers = new Map<string, unknown>()
  const mock = {
    statusCode: 200,
    body: '',
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    setHeader(name: string, value: unknown) { headers.set(name.toLowerCase(), value) },
    writeHead(status: number, extra: Record<string, unknown>) {
      this.statusCode = status
      for (const [name, value] of Object.entries(extra)) this.setHeader(name, value)
      this.headersSent = true
    },
    end(body: string) {
      assert.equal(this.writableEnded, false)
      this.body = body
      this.headersSent = this.writableEnded = true
    },
    destroy() { this.destroyed = true },
  }
  return { headers, mock, res: mock as unknown as ServerResponse }
}

const request = { method: 'GET', headers: { 'x-request-id': 'caller-supplied' } } as unknown as IncomingMessage

test('middleware adds privacy headers and keeps the endpoint method response', async () => {
  const { headers, mock, res } = response()
  await duplicates(request, res)
  assert.equal(mock.statusCode, 405)
  assert.equal(headers.get('allow'), 'POST')
  assert.match(String(headers.get('cache-control')), /\bno-store\b/)
  assert.equal(headers.get('referrer-policy'), 'no-referrer')
  assert.equal(headers.get('x-content-type-options'), 'nosniff')
  assert.match(String(headers.get('x-request-id')), /^[\da-f-]{36}$/)
})

test('unexpected failures return a public message and the matching request ID', async () => {
  const { headers, mock, res } = response()
  const handler = withApiMiddleware(async () => { throw new Error('private backend details') }, 'Service unavailable.')
  await handler(request, res)
  assert.equal(mock.statusCode, 503)
  assert.deepEqual(JSON.parse(mock.body), { message: 'Service unavailable.', requestId: headers.get('x-request-id') })
})

test('middleware does not send JSON after a response has started', async () => {
  const { mock, res } = response()
  const handler = withApiMiddleware(async () => {
    res.writeHead(200, { 'Content-Type': 'image/png' })
    throw new Error('stream interrupted')
  }, 'Service unavailable.')
  await handler(request, res)
  assert.equal(mock.destroyed, true)
  assert.equal(mock.body, '')
})
