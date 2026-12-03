const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const { test } = require('node:test')

const id = '11111111-1111-4111-8111-111111111111'
const photoId = '22222222-2222-4222-8222-222222222222'
const ticketUrl = '/api/evidence?action=view&ticket=expiring-ticket'
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })

function load(name, imports = {}, globals = {}, env = {}) {
  const source = fs.readFileSync(`src/lib/${name}.ts`, 'utf8').replaceAll('import.meta.env', '__env')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports, require: path => {
      assert.ok(path in imports, `Unexpected import ${path}`)
      return imports[path]
    },
    Blob, Response, URL, Map, Date, crypto: { randomUUID: () => photoId }, __env: env, ...globals,
  })
  return exports
}
const photo = load('reportPhoto')
const api = fetch => load('evidenceApi', { './reportPhoto': photo }, { fetch })
const small = new Blob(['photo'], { type: 'image/jpeg' })

test('upload sends a raw blob with header-only JWT, no cookies, and accepts UUID metadata only', async () => {
  assert.equal(photo.MAX_REPORT_PHOTO_BYTES, 4000000)
  let calls = 0
  const client = api(async (url, options) => {
    calls++
    assert.equal(url, `/api/evidence?action=upload&reportId=${id}`)
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.Authorization, 'Bearer secret-jwt')
    assert.equal(options.headers['Content-Type'], 'image/jpeg')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.body, small)
    return json({ id: photoId })
  })
  assert.equal(await client.uploadEvidence('secret-jwt', id, small), photoId)
  for (const blob of [new Blob([], { type: 'image/jpeg' }), new Blob([new Uint8Array(4000000)], { type: 'image/jpeg' })]) {
    await assert.rejects(client.uploadEvidence('secret-jwt', id, blob), /under 4 MB/)
  }
  await assert.rejects(client.uploadEvidence('secret-jwt', id, new Blob(['x'], { type: 'image/svg+xml' })), /JPEG/)
  await assert.rejects(client.uploadEvidence('secret-jwt', 'bad', small), /report ID/)
  await assert.rejects(client.uploadEvidence('', id, small), /Sign in/)
  assert.equal(calls, 1)
  for (const value of [{}, { id: 'https://cloudinary.com/image' }, { id: 42 }, null]) {
    await assert.rejects(api(async () => json(value)).uploadEvidence('jwt', id, small), /valid photo ID/)
  }
  for (const type of ['image/png', 'image/webp']) {
    assert.equal(await api(async () => json({ id: photoId })).uploadEvidence('jwt', id,
      new Blob([new Uint8Array(3999999)], { type })), photoId)
  }
})

test('submit includes report and IDs, including zero photos; validates reference', async () => {
  const report = { id, lat: 1, lng: 2, source: 'GPS', description: 'Details' }
  const client = api(async (url, options) => {
    assert.equal(url, '/api/evidence?action=submit')
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(options.body), { report, photoIds: [] })
    return json({ id, code: 'R-123' })
  })
  assert.equal((await client.submitEvidenceReport('jwt', report, [])).code, 'R-123')
  for (const result of [{ id, code: '' }, { id: photoId, code: 'wrong' }, { id: 'bad', code: 'R' }]) {
    await assert.rejects(api(async () => json(result)).submitEvidenceReport('jwt', report, []), /valid report reference/)
  }
  await assert.rejects(client.submitEvidenceReport('jwt', report, ['bad']), /photo ID/)
})

test('JSON service messages, non-JSON responses and offline errors are actionable', async () => {
  for (const [fetch, message] of [
    [async () => json({ message: 'Not your report' }, 403), /Not your report/],
    [async () => json({}, 500), /500/],
    [async () => new Response('<html>Oops</html>', { status: 502 }), /invalid response \(502\)/],
    [async () => { throw new TypeError('offline') }, /Check your connection/],
  ]) await assert.rejects(api(fetch).uploadEvidence('jwt', id, small), message)
})

test('links batch at 100 and accept only relative backend ticket view links', async () => {
  const ids = Array.from({ length: 201 }, (_, i) => `${i.toString(16).padStart(8, '0')}-1111-4111-8111-111111111111`)
  const sizes = []
  const client = api(async (url, options) => {
    assert.equal(url, '/api/evidence?action=links')
    const { reportIds } = JSON.parse(options.body)
    sizes.push(reportIds.length)
    return json({ photos: reportIds.map(reportId => ({ id: photoId, reportId, url: ticketUrl })) })
  })
  const links = await client.loadEvidenceLinks('jwt', [...ids, ids[0]])
  assert.deepEqual(sizes, [100, 100, 1])
  assert.equal(links.size, 201)
  assert.equal(links.get(ids[0])[0], ticketUrl)
  await client.loadEvidenceLinks('jwt', [])
  assert.equal(sizes.length, 3)
  for (const url of ['https://res.cloudinary.com/image', '//evil.test/image', '/other?ticket=x',
    '/api/evidence?action=upload&ticket=x', '/api/evidence?action=view',
    '/api/evidence?action=view&ticket=x#fragment', '/api/evidence?action=view&action=upload&ticket=x']) {
    await assert.rejects(api(async () => json({ photos: [{ id: photoId, reportId: id, url }] })).loadEvidenceLinks('jwt', [id]), /view link/)
  }
  for (const result of [{}, { photos: [{ id: 'bad', reportId: id, url: ticketUrl }] },
    { photos: [{ id: photoId, reportId: photoId, url: ticketUrl }] }]) {
    await assert.rejects(api(async () => json(result)).loadEvidenceLinks('jwt', [id]), /invalid photo/)
  }
})

function reports(enabled, fetch, rows = [], options = {}) {
  const calls = { sessions: 0, uploads: 0, rpcs: [], signed: 0 }
  const client = {
    auth: { getSession: async () => {
      calls.sessions++
      if (options.getSession) return options.getSession()
      return { data: { session: { user: { id: 'resident' }, access_token: 'resident-jwt' } } }
    } },
    rpc: async (name) => {
      calls.rpcs.push(name)
      return { data: name === 'submit_resident_report' ? 'LEGACY' : rows }
    },
    storage: { from: () => ({
      upload: async () => { calls.uploads++; return {} },
      createSignedUrls: async () => { calls.signed++; return { data: [{ signedUrl: 'legacy-signed' }] } },
    }) },
  }
  const module = load('submitResidentReport', {
    './reportPhoto': photo, './evidenceApi': api(fetch), './supabase': { supabase: client },
    './geo': { toLatLng: () => [1, 2], fromLatLng: () => ({ x: 3, y: 4 }) },
    '@supabase/supabase-js': { createClient: () => ({ ...client, auth: {
      getSession: () => { throw new Error('Official getSession must not be used') },
    } }) },
  }, { fetch }, {
    VITE_PHOTO_STORAGE: enabled ? 'cloudinary' : undefined,
    VITE_PRIVATE_PHOTOS_ENABLED: options.readFlag,
  })
  return { module, calls }
}

test('flagged submission reuses cached UUIDs and same session token; no-photo submissions use API', async () => {
  const requests = []
  const { module, calls } = reports(true, async (url, options) => {
    if (url === 'blob:preview') return new Response(small)
    requests.push(url)
    assert.equal(options.headers.Authorization, 'Bearer resident-jwt')
    if (url.includes('action=upload')) return json({ id: photoId })
    const body = JSON.parse(options.body)
    assert.equal(body.report.photos, undefined)
    assert.equal(body.report.lat, 1)
    assert.equal(body.report.source, 'GPS')
    return json({ id, code: 'NEW' })
  })
  const uploads = new Map()
  const report = { photos: ['blob:preview'], description: 'Details' }
  await module.submitResidentReport(id, 'resident', report, 'GPS', uploads)
  await module.submitResidentReport(id, 'resident', report, 'GPS', uploads)
  await module.submitResidentReport(id, 'resident', { photos: [] }, 'GPS', uploads)
  assert.equal(uploads.get('blob:preview'), photoId)
  assert.equal(requests.filter(url => url.includes('action=upload')).length, 1)
  assert.equal(requests.filter(url => url.includes('action=submit')).length, 3)
  assert.equal(calls.sessions, 3)
  assert.equal(calls.uploads, 0)
  assert.deepEqual(calls.rpcs, [])
})

test('API errors never fall back; default flag preserves legacy submission', async () => {
  const failed = reports(true, async () => json({ message: 'Unavailable' }, 503))
  await assert.rejects(failed.module.submitResidentReport(id, 'resident', { photos: [] }, 'GPS', new Map()), /Unavailable/)
  assert.deepEqual(failed.calls.rpcs, [])
  const legacy = reports(false, async () => { throw new Error('Unexpected API request') })
  assert.equal((await legacy.module.submitResidentReport(id, 'resident', { photos: [] }, 'GPS', new Map())).code, 'LEGACY')
  assert.deepEqual(legacy.calls.rpcs, ['submit_resident_report'])
})

test('feeds retain legacy links and metadata, use explicit resident/official JWTs and existing RPCs', async () => {
  const row = { id, paths: ['old/path'], reporter: { name: 'Owner' }, lat: 1, lng: 2,
    createdAt: '2026-01-01', updatedAt: '2026-01-02', acceptedAt: '2026-01-03', assignedAt: null,
    status: 'under_review', description: 'Keep me', customMetadata: 'preserved' }
  const tokens = []
  const { module, calls } = reports(true, async (url, options) => {
    tokens.push(options.headers.Authorization)
    return json({ photos: [{ id: photoId, reportId: id, url: ticketUrl }] })
  }, [row])
  const resident = await module.loadResidentReports({ name: 'Resident' })
  const official = await module.loadOfficialReports('official-jwt')
  assert.deepEqual(tokens, ['Bearer resident-jwt', 'Bearer official-jwt'])
  assert.equal(calls.sessions, 1)
  assert.deepEqual(calls.rpcs, ['my_resident_reports', 'official_reports'])
  assert.equal(calls.signed, 2)
  for (const [mapped] of [resident, official]) {
    assert.deepEqual(Array.from(mapped.photos), ['legacy-signed', ticketUrl])
    assert.equal(mapped.description, row.description)
    assert.equal(mapped.customMetadata, 'preserved')
    assert.equal(mapped.status, 'review')
    assert.ok(mapped.acceptedAt instanceof Date)
    assert.equal(mapped.assignedAt, null)
    assert.equal(mapped.photoLoadError, undefined)
  }
  const legacy = reports(false, async () => { throw new Error('Unexpected API request') }, [row])
  assert.deepEqual(Array.from((await legacy.module.loadResidentReports(row.reporter))[0].photos), ['legacy-signed'])
  assert.equal(legacy.calls.sessions, 0)
})

const feedRows = [
  { id, paths: ['old/path'], reporter: { name: 'Owner' }, lat: 1, lng: 2,
    createdAt: '2026-01-01', updatedAt: '2026-01-02', status: 'under_review', description: 'Keep me' },
  { id: photoId, paths: [], reporter: { name: 'Other owner' }, lat: 3, lng: 4,
    createdAt: '2026-01-03', updatedAt: '2026-01-04', status: 'pending', description: 'No legacy photos' },
]

function assertPhotoWarnings(rows, session = false) {
  assert.equal(rows.length, 2)
  assert.deepEqual(Array.from(rows[0].photos), ['legacy-signed'])
  assert.deepEqual(Array.from(rows[1].photos), [])
  assert.equal(rows[0].status, 'review')
  for (let i = 0; i < rows.length; i++) {
    assert.equal(rows[i].id, feedRows[i].id)
    assert.equal(rows[i].description, feedRows[i].description)
    assert.ok(rows[i].createdAt instanceof Date)
    assert.match(rows[i].photoLoadError, /Private photos could not be loaded/)
    assert.match(rows[i].photoLoadError, /refresh reports to retry/i)
    if (session) assert.match(rows[i].photoLoadError, /Sign in again/)
  }
}

test('links 503 preserves resident and official feeds, legacy images, and per-report retry warnings', async () => {
  let unavailable = true
  const { module } = reports(true, async () => unavailable
    ? json({ message: 'Unavailable' }, 503)
    : json({ photos: [{ id: photoId, reportId: id, url: ticketUrl }] }), feedRows)
  assertPhotoWarnings(await module.loadResidentReports({ name: 'Resident' }))
  assertPhotoWarnings(await module.loadOfficialReports('official-jwt'))
  unavailable = false
  const refreshed = await module.loadResidentReports({ name: 'Resident' })
  assert.deepEqual(Array.from(refreshed[0].photos), ['legacy-signed', ticketUrl])
  assert.ok(refreshed.every(row => row.photoLoadError === undefined))
})

test('photo-read session failures become warnings, not feed errors or anonymous API calls', async () => {
  for (const getSession of [
    async () => ({ data: { session: null }, error: new Error('Session failed') }),
    async () => ({ data: { session: null } }),
    async () => { throw new Error('Session offline') },
  ]) {
    let requests = 0
    const { module } = reports(false, async () => { requests++; throw new Error('Unexpected fetch') },
      feedRows, { readFlag: 'true', getSession })
    assertPhotoWarnings(await module.loadResidentReports({ name: 'Resident' }), true)
    assert.equal(requests, 0)
  }
})

test('independent read flag retains private reads while uploads and submission use Supabase', async () => {
  const tokens = []
  const { module, calls } = reports(false, async (url, options) => {
    if (url === 'blob:preview') return new Response(small)
    assert.equal(url, '/api/evidence?action=links')
    tokens.push(options.headers.Authorization)
    return json({ photos: [{ id: photoId, reportId: id, url: ticketUrl }] })
  }, feedRows, { readFlag: 'true' })
  for (const rows of [await module.loadResidentReports({ name: 'Resident' }), await module.loadOfficialReports('official-jwt')]) {
    assert.deepEqual(Array.from(rows[0].photos), ['legacy-signed', ticketUrl])
    assert.ok(rows.every(row => row.photoLoadError === undefined))
  }
  const uploads = new Map()
  const result = await module.submitResidentReport(id, 'resident', { photos: ['blob:preview'] }, 'GPS', uploads)
  assert.equal(result.code, 'LEGACY')
  assert.equal(calls.uploads, 1)
  assert.equal(uploads.get('blob:preview'), `resident/${id}/${photoId}`)
  assert.deepEqual(tokens, ['Bearer resident-jwt', 'Bearer official-jwt'])
  assert.deepEqual(calls.rpcs, ['my_resident_reports', 'official_reports', 'submit_resident_report'])
})

test('private reads are off by default and require the exact true read flag', async () => {
  for (const readFlag of [undefined, 'false', 'TRUE']) {
    let requests = 0
    const { module, calls } = reports(false, async () => { requests++; throw new Error('Unexpected fetch') }, feedRows, { readFlag })
    const rows = await module.loadResidentReports({ name: 'Resident' })
    assert.equal(rows.length, 2)
    assert.deepEqual(Array.from(rows[0].photos), ['legacy-signed'])
    assert.ok(rows.every(row => row.photoLoadError === undefined))
    assert.equal(calls.sessions, 0)
    assert.equal(requests, 0)
  }
})

test('photo displays expose per-report warnings as accessible status text', () => {
  const resident = fs.readFileSync('src/resident/Reports.tsx', 'utf8')
  const official = fs.readFileSync('src/admin/IncidentDrawer.tsx', 'utf8')
  assert.match(resident, /i\.photoLoadError && <p role="status"[^>]*>\{i\.photoLoadError\}/)
  assert.match(resident, /inc\.photoLoadError && <p role="status"[^>]*>\{inc\.photoLoadError\}/)
  assert.match(official, /inc\.photoLoadError && <p role="status"[^>]*>\{inc\.photoLoadError\}/)
})
