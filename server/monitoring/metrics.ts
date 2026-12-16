import type { ServerResponse } from 'node:http'

const totals = { requests: 0, errors: 0, throttled: 0, totalMs: 0 }
let realtime: (() => { connected: number; subscribed: boolean }) | undefined
export function setRealtimeStats(provider?: typeof realtime) { realtime = provider }
export function snapshot() {
  return { requests: totals.requests, errors: totals.errors, throttled: totals.throttled,
    meanLatencyMs: Math.round(totals.totalMs / Math.max(1, totals.requests)),
    uptimeSeconds: Math.floor(process.uptime()), realtime: realtime?.() ?? null }
}

export function monitor(res: ServerResponse, requestId: string, path: string) {
  const start = performance.now()
  res.once?.('finish', () => {
    const elapsedMs = Math.round(performance.now() - start)
    totals.requests++
    totals.totalMs += elapsedMs
    if (res.statusCode >= 500) totals.errors++
    if (res.statusCode === 429) totals.throttled++
    if (process.env.API_REQUEST_LOGS === 'true') {
      // Never log URLs, tickets, request bodies, user identifiers or headers.
      const route = /^\/api\/(health|diagnostics|weather|evidence|operations|duplicates|profile-photo)$/.test(path) ? path : 'unknown'
      console.info(JSON.stringify({ requestId, route, status: res.statusCode, elapsedMs }))
    }
  })
}
