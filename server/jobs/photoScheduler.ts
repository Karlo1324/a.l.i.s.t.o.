import { backfillOptions, backfillPhotos } from './backfillPhotos.ts'
import { createServices } from '../evidence/services.ts'

const ENABLED = 'true'
const DEFAULT_INTERVAL_MS = 15 * 60 * 1000
const DEFAULT_BATCH_SIZE = 50
const MAX_INTERVAL_MS = 24 * 60 * 60 * 1000

export type PhotoBackfillResult = {
  after: string | null
  attempted?: number
  saved?: number
  exactOnly?: number
  failed?: number
}

export type PhotoBackfillRunner = (args: string[]) => Promise<PhotoBackfillResult>

type Timer = ReturnType<typeof setInterval>
type SchedulerLogger = Pick<Console, 'warn'>

export type PhotoSchedulerOptions = {
  env?: NodeJS.ProcessEnv
  runBackfill?: PhotoBackfillRunner
  intervalMs?: number
  batchSize?: number
  setInterval?: (callback: () => void, delay: number) => Timer
  clearInterval?: (timer: Timer) => void
  logger?: SchedulerLogger
}

function positiveInteger(value: string | undefined, name: string, max: number) {
  if (value === undefined || !/^\d+$/.test(value)) throw new Error(`${name} must be a positive integer.`)
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new Error(`${name} is out of range.`)
  return parsed
}

function schedulerConfig(options: PhotoSchedulerOptions) {
  const env = options.env ?? process.env
  const batchSize = options.batchSize === undefined
    ? (env.PHOTO_BACKFILL_BATCH_SIZE
      ? positiveInteger(env.PHOTO_BACKFILL_BATCH_SIZE, 'PHOTO_BACKFILL_BATCH_SIZE', 500)
      : DEFAULT_BATCH_SIZE)
    : positiveInteger(String(options.batchSize), 'batchSize', 500)
  const intervalMs = options.intervalMs === undefined
    ? (env.PHOTO_BACKFILL_INTERVAL_MS
      ? positiveInteger(env.PHOTO_BACKFILL_INTERVAL_MS, 'PHOTO_BACKFILL_INTERVAL_MS', MAX_INTERVAL_MS)
      : DEFAULT_INTERVAL_MS)
    : positiveInteger(String(options.intervalMs), 'intervalMs', MAX_INTERVAL_MS)

  // Use the same argument validation as the one-shot command, including UUID cursors.
  const initialCursor = env.PHOTO_BACKFILL_CURSOR ?? null
  const { after } = backfillOptions([
    `--limit=${batchSize}`,
    ...(initialCursor ? ['--after', initialCursor] : []),
  ])
  return { batchSize, intervalMs, cursor: after }
}

/** Start opt-in, bounded photo fingerprint backfill processing. */
export function startPhotoScheduler(options: PhotoSchedulerOptions = {}): () => void {
  const env = options.env ?? process.env
  if (env.PHOTO_BACKFILL_SCHEDULER_ENABLED !== ENABLED) return () => {}

  const { batchSize, intervalMs, cursor: initialCursor } = schedulerConfig(options)
  let cursor = initialCursor
  let running = false
  let stopped = false
  const logger = options.logger ?? console
  const runBackfill = options.runBackfill ?? ((args: string[]) =>
    backfillPhotos(createServices().backfill, args))
  const setIntervalFn = options.setInterval ?? ((callback, delay) => setInterval(callback, delay))
  const clearIntervalFn = options.clearInterval ?? ((timer) => clearInterval(timer))

  const run = async () => {
    if (stopped || running) return
    running = true
    try {
      const args = [`--limit=${batchSize}`, ...(cursor ? ['--after', cursor] : [])]
      const result = await runBackfill(args)
      // The runner owns row processing; only its opaque progress cursor is retained.
      // UUIDs are not chronological. Restart after a short page to pick up earlier IDs and retries.
      cursor = result.attempted !== undefined && result.attempted < batchSize ? null : result.after
      if (result.failed) logger.warn('[photo-scheduler] Some photos failed; they remain eligible for retry.')
    } catch {
      // Do not print errors from the backfill: they can contain provider or database data.
      logger.warn('[photo-scheduler] Backfill run failed; will retry on the next interval.')
    } finally {
      running = false
    }
  }

  const timer = setIntervalFn(() => { void run() }, intervalMs)
  return () => {
    if (stopped) return
    stopped = true
    clearIntervalFn(timer)
  }
}
