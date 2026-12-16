import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import sharp from 'sharp'
import { v2 as cloudinary } from 'cloudinary'
import { backfillOptions, backfillPhotos } from '../server/jobs/backfillPhotos.ts'
import { createServices } from '../server/evidence/services.ts'
import { photoFingerprint } from '../server/evidence/photoFingerprint.ts'

const id = '11111111-1111-4111-8111-111111111111'
const env = {
  SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  CLOUDINARY_CLOUD_NAME: 'test', CLOUDINARY_API_KEY: 'key', CLOUDINARY_API_SECRET: 'secret',
}
const bytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: 'blue' } }).png().toBuffer()
const photo = { id, report_id: id, cloudinary_public_id: 'private/test', cloudinary_asset_id: 'asset', byte_size: bytes.length, format: 'png', version: 1 }

test('bounded defaults, strict limit and cursor', () => {
  assert.deepEqual(backfillOptions([]), { limit: 50, after: null })
  assert.deepEqual(backfillOptions(['--limit=500', '--after', id]), { limit: 500, after: id })
  for (const args of [['--limit', '0'], ['--limit=501'], ['--limit=1.5'], ['--after=bad'], ['--all']]) {
    assert.throws(() => backfillOptions(args))
  }
})

test('failed rows consume budget and advance cursor; page failures abort', async t => {
  t.mock.method(console, 'warn', () => {})
  const calls: unknown[] = []
  let index = 0
  const result = await backfillPhotos({
    async pending(limit, after) {
      calls.push([limit, after])
      return Array.from({ length: limit }, () => {
        const key = String(++index)
        return { id: key, photo: { ...photo, id: key } }
      })
    },
    async process(row) {
      if (row.id === '50') throw new Error('download failed')
      return row.id !== '1'
    },
  }, ['--limit=52', '--after', id])
  assert.deepEqual(calls, [[50, id], [2, '50']])
  assert.deepEqual(result, { attempted: 52, saved: 51, exactOnly: 1, failed: 1, after: '52' })
  await assert.rejects(backfillPhotos({ async pending() { throw new Error('missing RPC') }, async process() { return true } }, []), /missing RPC/)
})

test('historical evidence uses authenticated originals and writes private fingerprints', async t => {
  const requests: string[] = []
  let stored, params
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    const url = new URL(input)
    requests.push(url.pathname)
    if (url.hostname === 'api.cloudinary.com') {
      assert.equal(url.searchParams.get('type'), 'authenticated')
      assert.equal(url.searchParams.get('format'), photo.format)
      assert.equal(url.searchParams.get('public_id'), photo.cloudinary_public_id)
      return new Response(Uint8Array.from(bytes))
    }
    if (url.pathname.endsWith('/pending_photo_fingerprints')) {
      params = JSON.parse(String(init.body))
      return Response.json([{ image_id: id, cloudinary_public_id: photo.cloudinary_public_id }])
    }
    if (url.pathname.endsWith('/web_report_photos')) return Response.json([photo])
    stored = JSON.parse(String(init.body))
    return new Response(null, { status: 201 })
  })
  const result = await backfillPhotos(createServices(env).backfill, ['--limit=2'])
  assert.deepEqual(params, { p_limit: 2, p_after: null })
  assert.equal(result.saved, 1)
  assert.equal(result.exactOnly, 0)
  assert.equal(requests.at(-1), '/rest/v1/report_image_fingerprints')
  assert.deepEqual(stored, { image_id: id, ...await photoFingerprint(bytes) })
})

test('upload registers evidence before fingerprinting and never destroys it on missing migration', async t => {
  const destroy = t.mock.method(cloudinary.uploader, 'destroy', async () => {})
  t.mock.method(console, 'warn', () => {})
  t.mock.method(cloudinary.uploader, 'upload_stream', (options: object, callback: Function) => {
    const stream = new PassThrough()
    stream.on('finish', () => callback(null, { ...options, asset_id: 'asset', version: 1, bytes: bytes.length, format: 'png' }))
    return stream
  })
  const writes: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    if (init.method === 'HEAD') return new Response(null, { headers: { 'content-range': '*/0' } })
    if (init.method === 'GET') return Response.json([])
    writes.push(JSON.parse(String(init.body)))
    if (String(input).includes('report_image_fingerprints')) return Response.json({ code: 'PGRST205' }, { status: 404 })
    return new Response(null, { status: 201 })
  })
  const uploaded = await createServices(env).services.upload(id, id, bytes, 'image/png')
  assert.equal(writes[0].id, uploaded)
  assert.match(String(writes[1].phash), /^[01]{64}$/)
  assert.deepEqual(writes[1], { image_id: uploaded, ...await photoFingerprint(bytes) })
  assert.equal(destroy.mock.callCount(), 0)
})
