import test from 'node:test'
import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import handler from '../api/duplicates.ts'

const report = { id: 'source', title: 'Flood', category: 'flooding', description: 'Water', latitude: 6, longitude: 125, created_at: '2026-01-01T00:00:00Z', status: 'review' }
const pair = { candidate_id: 'other', source_image_id: 'a', candidate_image_id: 'b', exact_match: true, distance: null }

test('duplicate API checks photo history separately from text', async t => {
  const original = process.env
  process.env = { SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'public' }
  t.after(() => { process.env = original })
  let coverage: boolean | null = true
  let pairs: Array<typeof pair & {distance: null} | Omit<typeof pair, 'distance'> & {distance: number}> = [pair]
  let authorized = true
  let role: unknown = 'ADMIN'
  let unavailable = false
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    const name = url.pathname.split('/').pop()!
    calls.push(name)
    if (name === 'incident-assist') return Response.json({ suggestion: { candidates: [{ candidate_id: 'other', score: .75, text_similarity: .8, hours_apart: 12, distance_m: 30 }] } })
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer session')
    if (name === 'current_staff_profile') return Response.json(authorized ? [{ id: 'staff', role }] : [])
    assert.deepEqual(JSON.parse(String(init.body)), { p_report_id: report.id })
    if (unavailable) return new Response(null, { status: 503 })
    return Response.json(name === 'report_photo_matches' ? pairs : coverage)
  })
  async function check() {
    let status = 0, body = ''
    const req = { method: 'POST', headers: { authorization: 'Bearer session' }, body: { report, candidates: [], max_distance_m: 150 } }
    const res = { setHeader() {}, writeHead(code: number) { status = code }, end(data: string) { body = data } }
    await handler(req as unknown as IncomingMessage, res as unknown as ServerResponse)
    return { status, ...JSON.parse(body) }
  }
  assert.deepEqual(await check(), { status: 200, candidates: null, photo_matches: [pair], photo_status: 'ready' })
  process.env.ALISTO_ML_URL = 'https://ml.invalid'
  process.env.ALISTO_ML_SECRET = 'offline-test-secret-at-least-32-characters'
  pairs = [{ ...pair, exact_match: false, distance: 4 }]
  coverage = false
  const partial = await check()
  assert.equal(partial.photo_status, 'incomplete')
  assert.equal(partial.candidates[0].score, .825)
  pairs = []
  coverage = null
  const none = await check()
  assert.equal(none.photo_status, 'no_photos')
  assert.equal(none.candidates[0].score, .75)
  unavailable = true
  assert.equal((await check()).photo_status, 'unavailable')
  for (const denied of ['RESIDENT', undefined, 'admin']) {
    role = denied
    calls.length = 0
    assert.equal((await check()).status, 403)
    assert.deepEqual(calls, ['current_staff_profile'])
  }
  role = 'OFFICIAL'
  assert.equal((await check()).status, 200)
  authorized = false
  calls.length = 0
  assert.equal((await check()).status, 403)
  assert.deepEqual(calls, ['current_staff_profile'])
})
