import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import dotenv from 'dotenv'
import { isUuid } from '../evidence/evidence.ts'
import { createServices } from '../evidence/services.ts'

const usage = 'Usage: node --experimental-strip-types server/jobs/backfillPhotos.ts [--limit 1..500] [--after UUID]'

export function backfillOptions(args: string[]) {
  const { values } = parseArgs({ args, options: { limit: { type: 'string', default: '50' }, after: { type: 'string' } } })
  if (!/^[1-9]\d{0,2}$/.test(values.limit) || Number(values.limit) > 500 ||
      (values.after !== undefined && !isUuid(values.after))) throw new Error(usage)
  return { limit: Number(values.limit), after: values.after ?? null }
}

export async function backfillPhotos(store: ReturnType<typeof createServices>['backfill'], args: string[]) {
  const { limit, after } = backfillOptions(args)
  const result = { attempted: 0, saved: 0, exactOnly: 0, failed: 0, after }
  while (result.attempted < limit) {
    const count = Math.min(50, limit - result.attempted)
    const rows = await store.pending(count, result.after)
    if (rows.length > count) throw new Error('Unexpected pending page size.')
    for (const { id, photo } of rows) {
      // Advance even on failure; a fresh run without --after retries missing rows.
      result.after = id
      result.attempted++
      try {
        if (!photo) throw new Error('Missing photo metadata.')
        if (!await store.process(photo)) result.exactOnly++
        result.saved++
      } catch {
        result.failed++
        console.warn('[backfill] Failed photo:', id)
      }
    }
    if (rows.length < count) break
  }
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--help')) console.log(usage)
  else {
    try {
      dotenv.config({ path: ['.env.local', '.env'], quiet: true })
      const result = await backfillPhotos(createServices().backfill, args)
      console.log(JSON.stringify(result))
      if (result.failed) process.exitCode = 1
    } catch {
      console.error(usage, '\nBackfill stopped. Check arguments, evidence configuration and the fingerprint migration.')
      process.exitCode = 1
    }
  }
}
