import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPhotoScheduler } from '../server/jobs/photoScheduler.ts'

const firstId = '11111111-1111-4111-8111-111111111111'
const secondId = '22222222-2222-4222-8222-222222222222'

test('photo scheduler is disabled unless explicitly enabled', async () => {
  let calls = 0
  let scheduled = false
  const cleanup = startPhotoScheduler({
    env: {},
    runBackfill: async () => {
      calls++
      return { after: null }
    },
    setInterval: () => {
      scheduled = true
      throw new Error('must not schedule')
    },
  })
  cleanup()
  assert.equal(calls, 0)
  assert.equal(scheduled, false)
})

test('enabled scheduler uses bounded batches, advances its cursor, and does not overlap', async () => {
  let tick: (() => void) | undefined
  let resolveRun: (() => void) | undefined
  let active = 0
  let maximumActive = 0
  const calls: string[][] = []
  const cleanup = startPhotoScheduler({
    env: {
      PHOTO_BACKFILL_SCHEDULER_ENABLED: 'true',
      PHOTO_BACKFILL_BATCH_SIZE: '2',
      PHOTO_BACKFILL_CURSOR: firstId,
    },
    runBackfill: async args => {
      calls.push(args)
      active++
      maximumActive = Math.max(maximumActive, active)
      await new Promise<void>(resolve => { resolveRun = resolve })
      active--
      return { after: secondId }
    },
    setInterval: callback => {
      tick = callback
      return setTimeout(() => {}, 60_000)
    },
    clearInterval: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
  })

  tick?.()
  tick?.()
  assert.deepEqual(calls, [['--limit=2', '--after', firstId]])
  resolveRun?.()
  await new Promise(resolve => setImmediate(resolve))

  tick?.()
  resolveRun?.()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [
    ['--limit=2', '--after', firstId],
    ['--limit=2', '--after', secondId],
  ])
  assert.equal(maximumActive, 1)
  cleanup()
})

test('an empty page restarts the scan for lower UUIDs and retryable rows', async () => {
  let tick!: () => void
  const calls: string[][] = []
  const stop = startPhotoScheduler({
    env: { PHOTO_BACKFILL_SCHEDULER_ENABLED: 'true', PHOTO_BACKFILL_CURSOR: firstId },
    runBackfill: async args => { calls.push(args); return { attempted: 0, after: firstId } },
    setInterval: callback => { tick = callback; return setTimeout(() => {}, 10).unref() },
  })
  tick()
  await new Promise(resolve => setImmediate(resolve))
  tick()
  stop()
  assert.deepEqual(calls[1], ['--limit=50'])
})

test('failed runs are retried without exposing the failure or credentials', async () => {
  let tick: (() => void) | undefined
  let warnings = 0
  let calls = 0
  const cleanup = startPhotoScheduler({
    env: { PHOTO_BACKFILL_SCHEDULER_ENABLED: 'true' },
    batchSize: 1,
    intervalMs: 1_000,
    runBackfill: async () => {
      calls++
      throw new Error('secret database token')
    },
    logger: { warn(message) {
      warnings++
      assert.equal(message, '[photo-scheduler] Backfill run failed; will retry on the next interval.')
    } },
    setInterval: callback => {
      tick = callback
      return setTimeout(() => {}, 60_000)
    },
    clearInterval: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
  })
  tick?.()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls, 1)
  assert.equal(warnings, 1)
  cleanup()
})

test('invalid scheduler bounds are rejected', () => {
  assert.throws(() => startPhotoScheduler({
    env: { PHOTO_BACKFILL_SCHEDULER_ENABLED: 'true' },
    batchSize: 501,
  }), /batchSize is out of range/)
  assert.throws(() => startPhotoScheduler({
    env: { PHOTO_BACKFILL_SCHEDULER_ENABLED: 'true', PHOTO_BACKFILL_CURSOR: 'not-a-uuid' },
  }))
})
