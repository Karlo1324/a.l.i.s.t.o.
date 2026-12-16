import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createProfilePhotoHandler } from '../server/profiles/profilePhotos.ts'
import type { ProfilePhoto, ProfilePhotoServices } from '../server/profiles/profilePhotoServices.ts'

const PROFILE = '11111111-1111-4111-8111-111111111111'
const PHOTO = '22222222-2222-4222-8222-222222222222'
const SECRET = 'profile-photo-test-secret'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01])
const photo: ProfilePhoto = {
  id: PHOTO, profile_id: PROFILE, cloudinary_public_id: 'alisto/profiles/private',
  cloudinary_asset_id: 'private-asset', format: 'jpg', version: 12,
  byte_size: JPEG.length, updated_at: new Date().toISOString(),
}

function fixture(overrides: Partial<ProfilePhotoServices> = {}) {
  const calls: string[] = []
  const services: ProfilePhotoServices = {
    authenticate: async token => { calls.push(`auth:${token}`); return PROFILE },
    current: async profileId => { calls.push(`current:${profileId}`); return photo },
    upload: async (profileId, bytes) => { calls.push(`upload:${profileId}:${bytes.length}`); return photo },
    download: async () => ({ bytes: JPEG, mime: 'image/jpeg' }),
    ...overrides,
  }
  const handler = createProfilePhotoHandler(services, SECRET)
  async function request(action: string, options: { method?: string; authorization?: string | null; mime?: string; bytes?: Buffer; query?: string } = {}) {
    const headers: IncomingMessage['headers'] = { 'content-type': options.mime ?? 'application/json' }
    if (options.authorization !== null) headers.authorization = options.authorization ?? 'Bearer test-token'
    const stream = Object.assign(new PassThrough(), {
      method: options.method ?? 'POST', url: `/api/profile-photo?action=${action}${options.query ?? ''}`, headers,
    })
    stream.end(options.bytes)
    const result = {
      statusCode: 200,
      headers: new Map<string, string>(),
      body: Buffer.alloc(0),
      ended: false,
      setHeader(name: string, value: string | number | readonly string[]) { this.headers.set(name.toLowerCase(), String(value)); return this },
      end(value?: string | Uint8Array) { this.body = value === undefined ? Buffer.alloc(0) : Buffer.from(value); this.ended = true; return this },
    }
    await handler(stream as unknown as IncomingMessage, result as unknown as ServerResponse)
    return { ...result, json: () => JSON.parse(result.body.toString('utf8')) }
  }
  return { calls, request }
}

test('profile photo actions require an authenticated active account', async () => {
  const f = fixture()
  const result = await f.request('link', { authorization: null })
  assert.equal(result.statusCode, 401)
  assert.deepEqual(f.calls, [])
})

test('profile photo upload stores only a short-lived private view link in the response', async () => {
  const f = fixture()
  const result = await f.request('upload', { mime: 'image/jpeg', bytes: JPEG })
  assert.equal(result.statusCode, 201)
  assert.equal(f.calls[0], 'auth:test-token')
  assert.equal(f.calls[1], `upload:${PROFILE}:${JPEG.length}`)
  assert.match(result.json().url, /^\/api\/profile-photo\?action=view&ticket=/)
  assert.equal(JSON.stringify(result.json()).includes('cloudinary'), false)
  assert.equal(JSON.stringify(result.json()).includes('private-asset'), false)
})

test('profile photo view requires a valid private ticket and streams the image', async () => {
  const f = fixture()
  const link = await f.request('link')
  const url = new URL(link.json().url, 'https://local.invalid')
  const viewed = await f.request('view', { method: 'GET', authorization: null, query: `&ticket=${encodeURIComponent(url.searchParams.get('ticket') ?? '')}` })
  assert.equal(viewed.statusCode, 200)
  assert.deepEqual(viewed.body, JPEG)
  assert.equal(viewed.headers.get('content-type'), 'image/jpeg')

  const denied = await f.request('view', { method: 'GET', authorization: null, query: '&ticket=invalid' })
  assert.equal(denied.statusCode, 403)
})
