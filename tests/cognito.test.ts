import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { createCognitoAuthenticator } from '../server/auth/cognito.ts'
import { HttpError } from '../server/evidence/evidence.ts'

const env = {
  COGNITO_REGION: 'us-east-1',
  COGNITO_USER_POOL_ID: 'us-east-1_example',
  COGNITO_APP_CLIENT_ID: 'appclient123',
}
const issuer = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_example'
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'first', alg: 'RS256', use: 'sig' }
const now = () => Math.floor(Date.now() / 1000)
const claims = () => ({ iss: issuer, token_use: 'access', client_id: env.COGNITO_APP_CLIENT_ID, sub: 'subject-123', exp: now() + 300, nbf: now() - 1 })
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
function token(payload: unknown = claims(), header: unknown = { alg: 'RS256', kid: 'first' }) {
  const data = `${encode(header)}.${encode(payload)}`
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')}`
}
const rejectsAuth = (error: unknown) => error instanceof HttpError && error.status === 401
const rejectsService = (error: unknown) => error instanceof HttpError && error.status === 503
function stub(keys: unknown[] = [jwk]) {
  let calls = 0
  const fetcher: typeof fetch = async (input, init) => {
    calls++
    assert.equal(input, `${issuer}/.well-known/jwks.json`)
    assert.equal(init?.redirect, 'error')
    return Response.json({ keys })
  }
  return { fetcher, calls: () => calls }
}

test('verifies a Cognito access token and reuses the bounded JWKS cache', async () => {
  const remote = stub()
  const authenticate = createCognitoAuthenticator(env, remote.fetcher)
  assert.equal(await authenticate(token()), 'subject-123')
  assert.equal(await authenticate(token()), 'subject-123')
  assert.equal(remote.calls(), 1)
  await assert.rejects(authenticate(token(claims(), { alg: 'RS256', kid: 'unknown' })), rejectsAuth)
  assert.equal(remote.calls(), 1)
})

test('refreshes JWKS after the five-minute cache lifetime', async () => {
  const remote = stub()
  const authenticate = createCognitoAuthenticator(env, remote.fetcher)
  const accessToken = token({ ...claims(), exp: now() + 3600 })
  const originalNow = Date.now
  let clock = originalNow()
  try {
    Date.now = () => clock
    assert.equal(await authenticate(accessToken), 'subject-123')
    clock += 299_999
    assert.equal(await authenticate(accessToken), 'subject-123')
    assert.equal(remote.calls(), 1)
    clock += 1
    assert.equal(await authenticate(accessToken), 'subject-123')
    assert.equal(remote.calls(), 2)
  } finally { Date.now = originalNow }
})

test('rejects invalid signatures, malformed encodings, and algorithm confusion', async () => {
  const authenticate = createCognitoAuthenticator(env, stub().fetcher)
  const valid = token()
  const parts = valid.split('.')
  for (const bad of [
    '', 'abc.def', `${valid}.extra`, 'a'.repeat(16_385),
    `${parts[0]}.${parts[1]}.${'A'.repeat(342)}`,
    `${parts[0]}=.${parts[1]}.${parts[2]}`,
    `${encode({ alg: 'none', kid: 'first' })}.${parts[1]}.${parts[2]}`,
    `${encode({ alg: 'HS256', kid: 'first' })}.${parts[1]}.${parts[2]}`,
    `${encode({ alg: 'RS256', kid: 'first', crit: ['b64'] })}.${parts[1]}.${parts[2]}`,

  ]) await assert.rejects(authenticate(bad), rejectsAuth)
  const other = token({ ...claims(), sub: 'other' }).split('.')
  await assert.rejects(authenticate(`${parts[0]}.${other[1]}.${parts[2]}`), rejectsAuth)
})

test('checks issuer, access use, client, subject and time boundaries', async () => {
  const authenticate = createCognitoAuthenticator(env, stub().fetcher)
  for (const patch of [
    { iss: 'https://another.example' }, { token_use: 'id' }, { client_id: 'other' },
    { sub: '' }, { exp: now() }, { exp: 'tomorrow' }, { nbf: now() + 60 }, { nbf: 'later' },
  ]) await assert.rejects(authenticate(token({ ...claims(), ...patch })), rejectsAuth)
  assert.equal(await authenticate(token({ ...claims(), nbf: now() })), 'subject-123')
})

test('fails closed on missing configuration, invalid JWKS, and unreachable JWKS', async () => {
  assert.throws(() => createCognitoAuthenticator({}, stub().fetcher), rejectsService)
  assert.throws(() => createCognitoAuthenticator({ ...env, COGNITO_REGION: 'example.com/x' }, stub().fetcher), rejectsService)
  for (const keys of [[], [{ ...jwk, kty: 'oct' }], [jwk, jwk], Array(33).fill(jwk)]) {
    await assert.rejects(createCognitoAuthenticator(env, stub(keys).fetcher)(token()), rejectsService)
  }
  const unreachable: typeof fetch = async () => { throw new Error('network error') }
  await assert.rejects(createCognitoAuthenticator(env, unreachable)(token()), rejectsService)
  const oversized: typeof fetch = async () => new Response(JSON.stringify({ keys: [jwk], padding: 'x'.repeat(64_000) }))
  await assert.rejects(createCognitoAuthenticator(env, oversized)(token()), rejectsService)
})
