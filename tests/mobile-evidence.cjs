const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const { test } = require('node:test')

const id = '11111111-1111-4111-8111-111111111111'
const photoId = '22222222-2222-4222-8222-222222222222'
const session = { token: 'resident-token', uid: 'resident' }
const draft = { id: 1, category: 'Road', title: 'Test report', description: 'Test description', place: 'Test area', photos: ['data:image/jpeg;base64,AQID'] }
const json = (data, status = 200) => new Response(JSON.stringify(data), { status })
function backend(fetch, origin = 'https://app.example.test') {
  const code = ts.transpileModule(fs.readFileSync('apps/resident-mobile/backend.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  vm.runInNewContext(code, { exports, fetch, process: { env: {
    EXPO_PUBLIC_SUPABASE_URL: 'https://db.example.test', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'public-key', EXPO_PUBLIC_ALISTO_API_ORIGIN: origin,
  } }, require: path => {
    if (path === 'base64-js') return { toByteArray: data => new Uint8Array(Buffer.from(data, 'base64')) }
    if (path === './drafts') return { categories: ['Flood', 'Road'] }
    throw new Error('Unexpected import ' + path)
  } })
  return exports
}
function database() {
  return { runAsync: async () => {}, getFirstAsync: async () => ({ uuid: id, owner: session.uid, reference: null }) }
}
const send = (api, db = database(), report = draft) => api.send(db, report, session, '6.8,125.2', false, 0, false)

test('Android uploads only to the authenticated evidence API and reuses IDs when submit is retried', async () => {
  const calls = []
  let fail = true
  const api = backend(async (url, options) => {
    calls.push(url)
    assert.ok(url.startsWith('https://app.example.test/api/evidence?'))
    assert.equal(options.headers.Authorization, 'Bearer resident-token')
    assert.equal(options.headers.apikey, undefined)
    if (url.includes('action=upload')) {
      assert.equal(options.headers['Content-Type'], 'image/jpeg')
      return json({ id: photoId })
    }
    const body = JSON.parse(options.body)
    assert.deepEqual(body.photoIds, [photoId])
    assert.equal(body.report.paths, undefined)
    return fail ? json({ message: 'Unavailable' }, 503) : json({ id, code: 'ALI-test' })
  })
  const db = database()
  await assert.rejects(send(api, db), /Unavailable/)
  fail = false
  assert.equal(await send(api, db), 'ALI-test')
  assert.equal(calls.filter(url => url.includes('action=upload')).length, 1)
})

test('Android missing API configuration and upload failures never fall back to Supabase Storage', async () => {
  const missing = backend(async () => { throw new Error('Unexpected request') }, '')
  await assert.rejects(send(missing), /not configured/)
  const failed = backend(async url => {
    assert.ok(url.startsWith('https://app.example.test/api/evidence?'))
    return json({ message: 'Upload unavailable' }, 503)
  })
  await assert.rejects(send(failed), /Upload unavailable/)
})

test('Android photo-free reports continue to use the database RPC', async () => {
  const api = backend(async (url, options) => {
    assert.equal(url, 'https://db.example.test/rest/v1/rpc/submit_resident_report')
    assert.deepEqual(JSON.parse(options.body).d.paths, [])
    return json('ALI-test')
  }, '')
  assert.equal(await send(api, database(), { ...draft, photos: [] }), 'ALI-test')
})

test('Android reads private Cloudinary links alongside existing Supabase photos', async () => {
  const api = backend(async url => url.includes('/storage/')
    ? json({ signedURL: '/old-photo' })
    : json({ photos: [{ reportId: id, url: '/api/evidence?action=view&ticket=abc.def' }] }))
  const result = await api.reportEvidence(session, { id, paths: ['old/path'] })
  assert.deepEqual(Array.from(result.urls), ['https://db.example.test/storage/v1/old-photo', 'https://app.example.test/api/evidence?action=view&ticket=abc.def'])
  assert.equal(result.incomplete, false)
})

test('Android rejects untrusted private links while keeping legacy images visible', async () => {
  const api = backend(async url => url.includes('/storage/')
    ? json({ signedURL: '/old-photo' })
    : json({ photos: [{ reportId: id, url: 'https://evil.example/photo' }] }))
  const result = await api.reportEvidence(session, { id, paths: ['old/path'] })
  assert.equal(result.incomplete, true)
  assert.deepEqual(Array.from(result.urls), ['https://db.example.test/storage/v1/old-photo'])
})
