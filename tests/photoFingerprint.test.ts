import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { photoFingerprint } from '../server/evidence/photoFingerprint.ts'

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

test('v1 hashes original bytes and preserves visual similarity across JPEG recompression', async () => {
  const pixels = Buffer.from(Array.from({ length: 32 * 32 }, (_, i) => (i * 73 + i * i * 17 + (i >> 3)) % 256))
  const image = sharp(pixels, { raw: { width: 32, height: 32, channels: 1 } })
  const png = await image.clone().png().toBuffer()
  const first = await photoFingerprint(png)
  assert.equal(first.algorithm_version, 'v1')
  assert.equal(first.sha256, sha(png))
  assert.deepEqual(await photoFingerprint(png), first)
  const jpeg = await photoFingerprint(await image.clone().jpeg({ quality: 98 }).toBuffer())
  const inverted = await photoFingerprint(await image.clone().negate().png().toBuffer())
  assert.notEqual(first.sha256, jpeg.sha256)
  assert.ok(first.phash && jpeg.phash && inverted.phash)
  assert.match(first.phash, /^[01]{64}$/)
  const distance = (hash: string) => [...hash].filter((bit, i) => bit !== first.phash![i]).length
  assert.ok(distance(jpeg.phash) <= 10)
  assert.ok(distance(inverted.phash) > 10)
})

test('uniform image has only the DC bit set', async () => {
  const bytes = await sharp({ create: { width: 64, height: 32, channels: 3, background: 'white' } }).png().toBuffer()
  assert.equal((await photoFingerprint(bytes)).phash, '1' + '0'.repeat(63))
})

test('invalid bytes and oversized dimensions retain only SHA-256', async () => {
  const huge = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8000" height="8000"><rect width="100%" height="100%"/></svg>')
  for (const bytes of [Buffer.from('not an image'), huge]) {
    assert.deepEqual(await photoFingerprint(bytes), { sha256: sha(bytes), phash: null, algorithm_version: 'v1' })
  }
})
