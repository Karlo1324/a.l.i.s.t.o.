import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { clientAddress, createLimiter } from '../http/limits.ts'
import { createClient } from '@supabase/supabase-js'
import { activeAccount } from '../auth/account.ts'

type Access = { userId: string; area: string | null; expiresAt: number }
type Change = { reporter_id?: string; barangay_id?: string }

type Hub = ReturnType<typeof attachReportSocket>

export function attachReportSocket(server: HttpServer, authorize: (token: string) => Promise<Access>) {
  const production = process.env.NODE_ENV === 'production'
  const configuredOrigins = (process.env.SOCKET_ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean)
  const allowedOrigins = new Set(configuredOrigins.map(value => { try { return new URL(value).origin } catch { return '' } }).filter(Boolean))
  const attempts = createLimiter()
  const connections = new Map<string, number>()
  const maxAttempts = 12

  const maxConnectionsPerIp = 20
  const originAllowed = (origin: string | undefined, host: string | undefined) => {
    if (!production || !origin) return true
    try {
      const parsed = new URL(origin)
      return allowedOrigins.size ? allowedOrigins.has(parsed.origin) : !!host && parsed.host.toLowerCase() === host.toLowerCase()
    } catch { return false }
  }
  const io = new Server(server, {
    serveClient: false,
    transports: ['websocket'],
    maxHttpBufferSize: 16_384,

    allowRequest: (request, callback) => callback(null, originAllowed(request.headers.origin, request.headers.host)),
  })
  io.use(async (socket, next) => {
    const ip = clientAddress(socket.request)
    if (attempts(ip, maxAttempts)) return next(new Error('Connection temporarily unavailable.'))
    try {
      const token = socket.handshake.auth?.token
      if (typeof token !== 'string' || !token || token.length > 8192) throw new Error()
      let timeout: ReturnType<typeof setTimeout> | undefined
      const access = await Promise.race([
        authorize(token),
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error()), 8_000) }),
      ]).finally(() => { if (timeout) clearTimeout(timeout) })
      if (!access.userId || !Number.isFinite(access.expiresAt) || access.expiresAt <= Date.now()) throw new Error()
      socket.data.access = access
      next()
    } catch { next(new Error('A valid session is required.')) }
  })
  io.on('connection', socket => {
    const ip = clientAddress(socket.request)
    const count = connections.get(ip) ?? 0
    if (count >= maxConnectionsPerIp) { socket.disconnect(true); return }
    connections.set(ip, count + 1)
    const { userId, area, expiresAt }: Access = socket.data.access
    socket.join(`resident:${userId}`)
    if (area) socket.join(`area:${area}`)
    const timer = setTimeout(() => socket.disconnect(true), Math.min(expiresAt - Date.now(), 300_000))
    socket.once('disconnect', () => {
      clearTimeout(timer)
      const remaining = (connections.get(ip) ?? 1) - 1
      if (remaining) connections.set(ip, remaining); else connections.delete(ip)
    })
  })
  return {
    io,
    notify(row: Change) {
      const rooms: string[] = []
      if (row.reporter_id) rooms.push(`resident:${row.reporter_id}`)
      if (row.barangay_id) rooms.push(`area:${row.barangay_id}`)
      if (rooms.length) io.to(rooms).emit('reports:changed')
    },
  }
}

export function startReportSocket(server: HttpServer): { close: () => Promise<void>; stats: () => { connected: number; subscribed: boolean } } | undefined {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const publicKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !key || !publicKey) {
    console.warn('Report socket disabled: missing Supabase configuration. Using polling.')
    return undefined
  }
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  const admin = createClient(url, key, { auth })
  const hub: Hub = attachReportSocket(server, async token => {
    const userId = await activeAccount(admin, admin, token)
    const caller = createClient(url, publicKey, { auth, global: { headers: { Authorization: `Bearer ${token}` } } })
    const area = await caller.rpc('official_reporting_area')
    let expiresAt: number
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
      if (!Number.isFinite(payload.exp)) throw new Error()
      expiresAt = payload.exp * 1000
    } catch { throw new Error() }
    return { userId, area: !area.error && typeof area.data === 'string' ? area.data : null, expiresAt }
  })
  let subscribed = false
  const channel = admin.channel('report-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'damage_reports' }, event => hub.notify(event.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'damage_reports' }, event => hub.notify(event.new))
    .subscribe(status => { subscribed = status === 'SUBSCRIBED' })
  let closed = false
  return {
    stats: () => ({ connected: hub.io.engine.clientsCount, subscribed }),
    close: async () => {
      if (closed) return
      closed = true
      subscribed = false
      await Promise.all([hub.io.close(), admin.removeChannel(channel)])
    },
  }
}
