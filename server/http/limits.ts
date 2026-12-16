import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'

// Trust only a configured direct peer that overwrites X-Real-IP, never a client-supplied forwarding chain.
export function clientAddress(req: IncomingMessage) {
  const peer = req.socket?.remoteAddress ?? 'unknown'
  const forwarded = req.headers['x-real-ip']
  if (peer === process.env.TRUSTED_PROXY_IP && typeof forwarded === 'string' && isIP(forwarded)) return forwarded
  return peer
}

export function createLimiter(capacity = 20_000) {
  const buckets = new Map<string, { count: number; until: number }>()
  return (key: string, limit: number, now = Date.now()) => {
    // All windows have equal length; insertion order is also expiry order.
    for (const [id, entry] of buckets) {
      if (entry.until > now) break
      buckets.delete(id)
    }
    let bucket = buckets.get(key)
    if (!bucket) {
      if (buckets.size >= capacity) return 60
      bucket = { count: 0, until: now + 60_000 }
      buckets.set(key, bucket)
    }
    return ++bucket.count > limit ? Math.ceil((bucket.until - now) / 1000) : 0
  }
}

const consume = createLimiter()
export function retryAfter(req: IncomingMessage, path: string) {
  const address = clientAddress(req)
  const global = consume(address, 600)
  if (global) return global
  if (path === '/api/duplicates') return consume(`ml:${address}`, 60)
  if (path === '/api/diagnostics') return consume(`diag:${address}`, 15)
  if (req.method === 'POST') return consume(`write:${address}`, 180)
  return 0
}
