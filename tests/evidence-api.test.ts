import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  createEvidenceHandler, createTicket, readTicket, validateImage, validateReport,
  HttpError, MAX_PHOTO_BYTES, TICKET_SECONDS,
} from '../server/evidence/evidence.ts'
import type { EvidenceServices, Photo, ReportInput } from '../server/evidence/evidence.ts'

const ACTOR = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const REPORT = '33333333-3333-4333-8333-333333333333'
const PHOTO = '44444444-4444-4444-8444-444444444444'
const SECRET = 'unit-test-only-not-a-real-ticket-secret'
const NOW = 1_800_000_000_000
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01])
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const WEBP = Buffer.from('RIFF\x04\x00\x00\x00WEBP', 'binary')
const report: ReportInput = {
  id: REPORT, title: 'Flooded road', description: 'Water blocks the road.',
  category: 'flooding', lat: 14.6, lng: 121, source: 'GPS', landmark: '',
  affected: 3, danger: true, anonymous: false,
}
const photo: Photo = {
  id: PHOTO, report_id: REPORT, cloudinary_public_id: 'private/test/public-id',
  cloudinary_asset_id: 'private-asset-id', format: 'jpg', version: 12345, byte_size: JPEG.length,
}
const httpError = (status: number) => (error: unknown) => error instanceof HttpError && error.status === status

type Call = { method: keyof EvidenceServices; args: unknown[] }
function fixture(overrides: Partial<EvidenceServices> = {}) {
  const calls: Call[] = []
  const implementations: EvidenceServices = {
    authenticate: async () => ACTOR,
    upload: async () => PHOTO,
    submit: async () => 'ALISTO-TEST',
    list: async () => [photo],
    download: async () => ({ bytes: JPEG, mime: 'image/jpeg' }),
    ...overrides,
  }
  const services: EvidenceServices = {
    authenticate: (...args) => { calls.push({ method: 'authenticate', args }); return implementations.authenticate(...args) },
    upload: (...args) => { calls.push({ method: 'upload', args }); return implementations.upload(...args) },
    submit: (...args) => { calls.push({ method: 'submit', args }); return implementations.submit(...args) },
    list: (...args) => { calls.push({ method: 'list', args }); return implementations.list(...args) },
    download: (...args) => { calls.push({ method: 'download', args }); return implementations.download(...args) },
  }
  const handler = createEvidenceHandler(services, SECRET, () => NOW)
  async function request(action: string, options: {
    method?: string; authorization?: string | null; mime?: string;
    body?: unknown; bytes?: Buffer; length?: string; query?: string;
  } = {}) {
    const headers: IncomingMessage['headers'] = {
      'content-type': options.mime ?? 'application/json',
    }
    if (options.authorization !== null) headers.authorization = options.authorization ?? 'Bearer test-token'
    if (options.length !== undefined) headers['content-length'] = options.length
    const stream = Object.assign(new PassThrough(), {
      method: options.method ?? 'POST',
      url: `/api/evidence?action=${action}${options.query ?? ''}`,
      headers,
      ...(options.body === undefined ? {} : { body: options.body }),
    })
    stream.end(options.bytes)
    const captured = {
      statusCode: 200,
      headers: new Map<string, string>(),
      body: Buffer.alloc(0),
      ended: false,
      setHeader(name: string, value: string | number | readonly string[]) {
        this.headers.set(name.toLowerCase(), String(value))
        return this
      },
      end(value?: string | Uint8Array) {
        this.body = value === undefined ? Buffer.alloc(0) : Buffer.from(value)
        this.ended = true
        return this
      },
    }
    // Only the HTTP members used by the handler are modeled; no sockets are opened.
    await handler(stream as unknown as IncomingMessage, captured as unknown as ServerResponse)
    assert.equal(captured.ended, true)
    assert.equal(captured.headers.get('cache-control'), 'private, no-store, max-age=0')
    assert.equal(captured.headers.get('cdn-cache-control'), 'no-store')
    assert.equal(captured.headers.get('vercel-cdn-cache-control'), 'no-store')
    assert.equal(captured.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(captured.headers.has('location'), false)
    return { ...captured, json: () => JSON.parse(captured.body.toString('utf8')) }
  }
  return { calls, request }
}
const viewQuery = (ticket = createTicket(ACTOR, PHOTO, SECRET, NOW)) => `&ticket=${encodeURIComponent(ticket)}`

test('tickets round-trip and expire at the exact five-minute boundary', () => {
  const ticket = createTicket(ACTOR, PHOTO, SECRET, NOW)
  assert.deepEqual(readTicket(ticket, SECRET, NOW), { actorId: ACTOR, photoId: PHOTO, expires: NOW / 1000 + TICKET_SECONDS })
  assert.equal(readTicket(ticket, SECRET, NOW + TICKET_SECONDS * 1000 - 1).photoId, PHOTO)
  assert.throws(() => readTicket(ticket, SECRET, NOW + TICKET_SECONDS * 1000), httpError(403))
  assert.throws(() => createTicket('invalid', PHOTO, SECRET, NOW), httpError(500))
  assert.throws(() => createTicket(ACTOR, PHOTO, '', NOW), httpError(503))
})

test('tickets reject altered payloads, signatures, wrong secrets, and malformed encodings', () => {
  const ticket = createTicket(ACTOR, PHOTO, SECRET, NOW)
  const [payload, signature] = ticket.split('.')
  const alteredPayload = Buffer.from(JSON.stringify({ actorId: OTHER, photoId: PHOTO, expires: NOW / 1000 + 300 })).toString('base64url')
  for (const invalid of ['', 'x', 'x.y', `${ticket}.extra`, 'a'.repeat(1025), `${alteredPayload}.${signature}`, `${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`]) {
    assert.throws(() => readTicket(invalid, SECRET, NOW), httpError(403))
  }
  assert.throws(() => readTicket(ticket, 'another-test-secret', NOW), httpError(403))
})

test('image validation accepts supported signatures and rejects MIME/magic mismatches', () => {
  for (const [bytes, mime] of [[JPEG, 'image/jpeg'], [PNG, 'image/png'], [WEBP, 'image/webp']] as const) {
    assert.doesNotThrow(() => validateImage(bytes, mime))
  }
  for (const [bytes, mime] of [[JPEG, 'image/png'], [PNG, 'text/plain'], [Buffer.from('not an image'), 'image/jpeg'], [Buffer.from([0xff, 0xd8]), 'image/jpeg']] as const) {
    assert.throws(() => validateImage(bytes, mime), httpError(415))
  }
  for (const bytes of [Buffer.alloc(0), Buffer.alloc(MAX_PHOTO_BYTES), Buffer.alloc(MAX_PHOTO_BYTES + 1)]) {
    assert.throws(() => validateImage(bytes, 'image/jpeg'), httpError(413))
  }
  const boundary = Buffer.alloc(MAX_PHOTO_BYTES - 1)
  JPEG.copy(boundary)
  assert.doesNotThrow(() => validateImage(boundary, 'image/jpeg'))
})

test('report validation trims text and strips untrusted actor fields', () => {
  assert.deepEqual(validateReport({ ...report, title: '  Flooded road  ', actorId: OTHER, user_id: OTHER }), report)
  assert.equal(validateReport({ ...report, source: 'MANUAL', landmark: '  bridge  ' }).landmark, 'bridge')
})

test('report validation rejects invalid IDs, text, coordinates, category, source, and details', () => {
  const invalid: unknown[] = [null, [], {}, { ...report, id: undefined }]
  for (const patch of [
    { id: 'invalid' }, { title: '  ' }, { title: 'a'.repeat(181) }, { description: 'ab' },
    { description: 'a'.repeat(10001) }, { category: 'unknown' }, { lat: NaN }, { lat: 91 },
    { lng: Infinity }, { lng: -181 }, { lat: '14' }, { source: 'BODY' },
    { affected: -1 }, { affected: 1.5 }, { affected: 1000001 }, { danger: 'true' },
    { anonymous: 0 }, { landmark: 'a'.repeat(501) },
  ]) invalid.push({ ...report, ...patch })
  for (const value of invalid) assert.throws(() => validateReport(value), httpError(400))
})

test('missing or malformed authorization denies before authentication or upload', async () => {
  for (const authorization of [null, '', 'Basic test-token', 'Bearer ', `Bearer ${'x'.repeat(16384)}`]) {
    const f = fixture()
    const response = await f.request('upload', { authorization, mime: 'image/jpeg', bytes: JPEG, query: `&reportId=${REPORT}` })
    assert.equal(response.statusCode, 401)
    assert.deepEqual(f.calls, [])
  }
})

test('invalid credentials deny before upload', async () => {
  const f = fixture({ authenticate: async () => { throw new HttpError(401, 'Invalid credentials.') } })
  const response = await f.request('upload', { mime: 'image/jpeg', bytes: JPEG, query: `&reportId=${REPORT}` })
  assert.equal(response.statusCode, 401)
  assert.deepEqual(f.calls, [{ method: 'authenticate', args: ['test-token'] }])
})

test('upload rejects missing/invalid report UUID and malformed images before service upload', async () => {
  const cases = [
    { query: '', bytes: JPEG, mime: 'image/jpeg', status: 400 },
    { query: '&reportId=invalid', bytes: JPEG, mime: 'image/jpeg', status: 400 },
    { query: `&reportId=${REPORT}`, bytes: PNG, mime: 'image/jpeg', status: 415 },
    { query: `&reportId=${REPORT}`, bytes: JPEG, mime: 'text/plain', status: 415 },
    { query: `&reportId=${REPORT}`, bytes: Buffer.from('bad'), mime: 'image/jpeg', status: 415 },
    { query: `&reportId=${REPORT}`, bytes: Buffer.alloc(0), mime: 'image/jpeg', status: 413 },
    { query: `&reportId=${REPORT}`, bytes: Buffer.alloc(MAX_PHOTO_BYTES), mime: 'image/jpeg', status: 413 },
  ]
  for (const options of cases) {
    const f = fixture()
    assert.equal((await f.request('upload', options)).statusCode, options.status)
    assert.deepEqual(f.calls.map(call => call.method), ['authenticate'])
  }
})

test('upload uses the authenticated actor, not a caller-supplied actor', async () => {
  const f = fixture()
  const response = await f.request('upload', { mime: 'image/jpeg', bytes: JPEG, query: `&reportId=${REPORT}&actorId=${OTHER}` })
  assert.equal(response.statusCode, 201)
  assert.deepEqual(response.json(), { id: PHOTO })
  assert.deepEqual(f.calls[1], { method: 'upload', args: [ACTOR, REPORT, JPEG, 'image/jpeg'] })
})

test('links expose only authorized list rows and no Cloudinary metadata', async () => {
  const f = fixture()
  const response = await f.request('links', { body: { reportIds: [REPORT, OTHER, REPORT], actorId: OTHER } })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(f.calls[1], { method: 'list', args: [ACTOR, { reportIds: [REPORT, OTHER] }] })
  assert.deepEqual(response.json(), { photos: [{ id: PHOTO, reportId: REPORT, url: `/api/evidence?action=view&ticket=${encodeURIComponent(createTicket(ACTOR, PHOTO, SECRET, NOW))}` }] })
  for (const sensitive of ['cloudinary', photo.cloudinary_public_id, photo.cloudinary_asset_id, 'byte_size', 'version', 'format']) {
    assert.equal(response.body.toString().includes(sensitive), false)
  }
  const denied = fixture({ list: async () => [] })
  assert.deepEqual((await denied.request('links', { body: { reportIds: [REPORT] } })).json(), { photos: [] })
})

test('each link carries only its report ID, photo ID and matching actor-bound ticket', async () => {
  const rows = [{ ...photo, id: '55555555-5555-4555-8555-555555555555', report_id: OTHER }, photo]
  const f = fixture({ list: async () => rows })
  const response = await f.request('links', { body: { reportIds: [REPORT, OTHER] } })
  assert.deepEqual(response.json(), { photos: rows.map(row => ({
    id: row.id, reportId: row.report_id,
    url: `/api/evidence?action=view&ticket=${createTicket(ACTOR, row.id, SECRET, NOW)}`,
  })) })
})

test('links validate report IDs and skip list for an empty selection', async () => {
  for (const reportIds of [undefined, ['invalid'], Array(101).fill(REPORT)]) {
    const f = fixture()
    assert.equal((await f.request('links', { body: { reportIds } })).statusCode, 400)
    assert.deepEqual(f.calls.map(call => call.method), ['authenticate'])
  }
  const f = fixture()
  assert.deepEqual((await f.request('links', { body: { reportIds: [] } })).json(), { photos: [] })
  assert.deepEqual(f.calls.map(call => call.method), ['authenticate'])
})

test('tampered and expired view tickets fail before authorization lookup or download', async () => {
  for (const ticket of [createTicket(ACTOR, PHOTO, SECRET, NOW) + '.tampered', createTicket(ACTOR, PHOTO, SECRET, NOW - TICKET_SECONDS * 1000)]) {
    const f = fixture()
    assert.equal((await f.request('view', { method: 'GET', authorization: null, query: viewQuery(ticket) })).statusCode, 403)
    assert.deepEqual(f.calls, [])
  }
})

test('valid view tickets recheck list and deny revoked access or a different photo', async () => {
  for (const rows of [[], [{ ...photo, id: OTHER }]]) {
    const f = fixture({ list: async () => rows })
    const response = await f.request('view', { method: 'GET', authorization: null, query: viewQuery() })
    assert.equal(response.statusCode, 404)
    assert.deepEqual(f.calls, [{ method: 'list', args: [ACTOR, { photoId: PHOTO }] }])
  }
})

test('view proxies exact bytes without redirect and uses private no-store headers', async () => {
  const f = fixture()
  const response = await f.request('view', { method: 'GET', authorization: null, query: viewQuery() })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.body, JPEG)
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.equal(response.headers.get('content-length'), String(JPEG.length))
  assert.equal(response.headers.get('content-disposition'), 'inline')
  assert.deepEqual(f.calls, [
    { method: 'list', args: [ACTOR, { photoId: PHOTO }] },
    { method: 'download', args: [photo] },
  ])
})

test('upstream errors are redacted instead of exposing URLs, tokens, or secrets', async () => {
  const leak = `https://res.cloudinary.com/private?signature=secret test-token ${SECRET}`
  const fail = async (): Promise<never> => { throw new Error(leak) }
  for (const method of ['authenticate', 'upload', 'submit', 'list', 'download'] as const) {
    const f = fixture({ [method]: fail })
    const response = method === 'download'
      ? await f.request('view', { method: 'GET', query: viewQuery() })
      : method === 'submit'
        ? await f.request('submit', { body: { report, photoIds: [] } })
        : method === 'list'
          ? await f.request('links', { body: { reportIds: [REPORT] } })
          : await f.request('upload', { mime: 'image/jpeg', bytes: JPEG, query: `&reportId=${REPORT}` })
    assert.equal(response.statusCode, 502)
    assert.deepEqual(response.json(), { message: 'The evidence service is temporarily unavailable. Please retry.' })
  }
})

test('submit accepts zero through six unique IDs and forwards auth token with sanitized report', async () => {
  const ids = [ACTOR, OTHER, REPORT, PHOTO, '55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666']
  for (let count = 0; count <= 6; count++) {
    const f = fixture()
    const photoIds = ids.slice(0, count)
    const response = await f.request('submit', { body: { report: { ...report, actorId: OTHER, user_id: OTHER }, photoIds, actorId: OTHER, token: 'forged-token' } })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { id: REPORT, code: 'ALISTO-TEST' })
    assert.deepEqual(f.calls, [
      { method: 'authenticate', args: ['test-token'] },
      { method: 'submit', args: ['test-token', report, photoIds] },
    ])
  }
})

test('submit rejects duplicate, excessive, malformed IDs and invalid report input before service submit', async () => {
  for (const body of [
    { report, photoIds: [PHOTO, PHOTO] },
    { report, photoIds: [ACTOR, OTHER, REPORT, PHOTO, '55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666', '77777777-7777-4777-8777-777777777777'] },
    { report, photoIds: ['invalid'] }, { report, photoIds: PHOTO }, { report },
    { photoIds: [] }, { report: { ...report, id: undefined }, photoIds: [] },
    { report: { ...report, lat: 91 }, photoIds: [] },
    { report: { ...report, danger: 'true' }, photoIds: [] },
  ]) {
    const f = fixture()
    assert.equal((await f.request('submit', { body })).statusCode, 400)
    assert.deepEqual(f.calls.map(call => call.method), ['authenticate'])
  }
})

test('JSON endpoints reject malformed JSON, non-objects, and incorrect content types', async () => {
  for (const options of [
    { bytes: Buffer.from('{'), status: 400 },
    { body: [], status: 400 },
    { body: { report, photoIds: [] }, mime: 'text/plain', status: 415 },
  ]) {
    const f = fixture()
    assert.equal((await f.request('submit', options)).statusCode, options.status)
    assert.deepEqual(f.calls.map(call => call.method), ['authenticate'])
  }
})
