import type { Incident } from '../data/records'

export const reportDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
const day = 86_400_000

export const frequencyStages = ['review', 'active', 'resolved', 'rejected'] as const
type Stage = (typeof frequencyStages)[number]

export function bucketIncidents(reports: readonly Pick<Incident, 'createdAt' | 'status' | 'priority'>[], today: number, days: number, groupDays: 1 | 7) {
  const first = today - (days - 1) * day
  // Align from today so the final weekly bucket always includes the latest seven days.
  const firstSize = days % groupDays || groupDays
  const buckets = Array.from({ length: Math.ceil(days / groupDays) }, (_, index) => {
    const start = first + (index === 0 ? 0 : firstSize + (index - 1) * groupDays) * day
    return { start, end: start + ((index === 0 ? firstSize : groupDays) - 1) * day,
      total: 0, critical: 0, counts: { review: 0, active: 0, resolved: 0, rejected: 0 } }
  })
  for (const report of reports) {
    const offset = (reportDay(report.createdAt) - first) / day
    if (!Number.isFinite(offset) || offset < 0 || offset >= days) continue
    const index = offset < firstSize ? 0 : 1 + Math.floor((offset - firstSize) / groupDays)
    const bucket = buckets[index]
    const stage: Stage = report.status === 'pending' || report.status === 'review' ? 'review'
      : report.status === 'resolved' || report.status === 'rejected' ? report.status : 'active'
    bucket.counts[stage]++
    bucket.total++
    if (report.priority === 'critical') bucket.critical++
  }
  return buckets
}
