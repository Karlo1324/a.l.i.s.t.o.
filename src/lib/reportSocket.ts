import { io } from 'socket.io-client'
import { supabase } from './supabase'

export function watchReports(officialToken: string | undefined, refresh: () => void) {
  const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 30_000,
    randomizationFactor: 0.5,
    auth: async done => {
      if (officialToken) return done({ token: officialToken })
      try {
        const { data } = await supabase.auth.getSession()
        done({ token: data.session?.access_token })
      } catch {
        done({})
      }
    },
  })
  let pending: number | undefined
  function schedule() {
    if (pending !== undefined) return
    pending = window.setTimeout(() => {
      pending = undefined
      refresh()
    }, 200)
  }

  // Socket.IO retries network drops, but not a server-initiated session recheck.
  let retry: number | undefined
  let delay = 1000
  function reconnect() {
    if (socket.active || retry !== undefined) return
    retry = window.setTimeout(() => {
      retry = undefined
      socket.connect()
    }, delay + Math.random() * 500)
    delay = Math.min(delay * 2, 30_000)
  }
  socket.on('reports:changed', schedule)
  socket.on('connect', () => { delay = 1000; schedule() })
  socket.on('disconnect', reason => { if (reason === 'io server disconnect') reconnect() })
  socket.on('connect_error', reconnect)
  return () => {
    window.clearTimeout(pending)
    window.clearTimeout(retry)
    socket.removeAllListeners()
    socket.disconnect()
  }
}
