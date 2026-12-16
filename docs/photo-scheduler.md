# Photo fingerprint scheduler

The scheduler is an optional process wrapper around the existing photo fingerprint
backfill. It is disabled unless the following environment variable is explicitly
set:

```text
PHOTO_BACKFILL_SCHEDULER_ENABLED=true
```

When enabled, `startPhotoScheduler()` runs one bounded backfill batch per
interval. It does not run immediately on startup. The default interval is 15
minutes and the default batch size is 50. Configure them with:

- `PHOTO_BACKFILL_INTERVAL_MS` — a positive integer up to 86,400,000.
- `PHOTO_BACKFILL_BATCH_SIZE` — a positive integer up to 500.
- `PHOTO_BACKFILL_CURSOR` — an optional UUID cursor for the first run.

The scheduler retains the `after` cursor returned by each successful run and
passes it to the next run. A short or empty page resets the cursor so later scans can retry missed or earlier UUIDs. A failed run leaves the cursor unchanged and is
retried at the next interval. Runs are serialized: a slow run cannot overlap
the next timer tick. Call the cleanup function returned by `startPhotoScheduler`
to stop future runs.

The production runner delegates to `backfillPhotos` and its existing service
implementation. The scheduler creates no service or network work while disabled. Tests should inject `runBackfill`; this keeps them entirely away from
real storage, Cloudinary, and fingerprint processing. Scheduler warnings are
generic and never include arguments, cursor values, provider errors, or
configuration values.

Example server setup:

```ts
import { startPhotoScheduler } from '../server/jobs/photoScheduler.ts'

const stopPhotoScheduler = startPhotoScheduler()
// Call stopPhotoScheduler() during graceful shutdown.
```
