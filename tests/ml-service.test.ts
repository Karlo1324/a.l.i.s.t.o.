import test from 'node:test'
import assert from 'node:assert/strict'
import { queryDuplicateModel } from '../server/ml/duplicates.ts'

const secret = 'synthetic-test-secret-with-at-least-32-chars'
const savedEnv = { url: process.env.ALISTO_ML_URL, secret: process.env.ALISTO_ML_SECRET }

test('posts duplicate input to compatible local ML route and returns candidates', async t => {
  process.env.ALISTO_ML_URL = 'http://127.0.0.1:8000'
  process.env.ALISTO_ML_SECRET = secret
  t.after(() => {
    if (savedEnv.url === undefined) delete process.env.ALISTO_ML_URL
    else process.env.ALISTO_ML_URL = savedEnv.url
    if (savedEnv.secret === undefined) delete process.env.ALISTO_ML_SECRET
    else process.env.ALISTO_ML_SECRET = savedEnv.secret
  })
  const input = { report: { id: 'synthetic-a' }, candidates: [] }
  const originalFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.href, 'http://127.0.0.1:8000/functions/v1/incident-assist')
    assert.equal(init.method, 'POST')
    assert.equal(new Headers(init.headers).get('x-ml-secret'), secret)
    assert.equal(init.redirect, 'error')
    assert.deepEqual(JSON.parse(String(init.body)), { task: 'duplicate', input })
    return Response.json({ suggestion: { candidates: [{ candidate_id: 'synthetic-b', score: 0.8 }] } })
  })
  t.after(() => { globalThis.fetch = originalFetch })
  assert.deepEqual(await queryDuplicateModel(input), [{ candidate_id: 'synthetic-b', score: 0.8 }])
})

test('fails closed on insecure origins, weak secrets, malformed responses and network failures', async t => {
  process.env.ALISTO_ML_URL = 'http://ml.example.test'
  process.env.ALISTO_ML_SECRET = secret
  assert.equal(await queryDuplicateModel({}), null)

  process.env.ALISTO_ML_URL = 'https://ml.example.test'
  process.env.ALISTO_ML_SECRET = 'weak'
  assert.equal(await queryDuplicateModel({}), null)

  process.env.ALISTO_ML_SECRET = secret
  t.mock.method(globalThis, 'fetch', async () => Response.json({ suggestion: { candidates: 'invalid' } }))
  assert.equal(await queryDuplicateModel({}), null)
})

test('returns null when the ML service request fails', async t => {
  process.env.ALISTO_ML_URL = 'https://ml.example.test'
  process.env.ALISTO_ML_SECRET = secret
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('synthetic network failure') })
  assert.equal(await queryDuplicateModel({}), null)
})
