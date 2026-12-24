import { flushSync } from 'react-dom'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  LOCAL_RESIDENT,
  INITIAL_AUDIT,
  INITIAL_INCIDENTS,
  INITIAL_STAFF_NOTIFS,
  RESPONDERS,
  STAFF,
  type AuditEntry,
  type Incident,
  type StaffNotification,
  type StaffUser,
} from './data/records'
import { STATUSES, type Category, type Role, type Status } from './data/meta'

export type ThemeMode = 'light' | 'dark' | 'system'
export interface Toast {
  id: number
  message: string
  tone: 'default' | 'success' | 'danger'
}

interface UpdateMeta {
  note?: string
  by?: string
  role?: Role
}

type FeedState = 'loading' | 'ready' | 'error'

interface Store {
  officialFeedState: FeedState
  refreshOfficialFeed: () => void
  theme: ThemeMode
  dark: boolean
  setTheme: (m: ThemeMode, button?: HTMLButtonElement) => void
  incidents: Incident[]
  getIncident: (id: string) => Incident | undefined
  submitReport: (d: NewReport, saved?: { id: string; code: string }, reporter?: Incident['reporter']) => Incident
  updateIncident: (id: string, patch: Partial<Incident>, meta?: UpdateMeta) => void
  staffNotifs: StaffNotification[]
  markStaffRead: (id?: string) => void
  audit: AuditEntry[]
  addAudit: (e: Omit<AuditEntry, 'id' | 'at' | 'ip'>) => void
  staff: StaffUser[]
  setStaff: (fn: (s: StaffUser[]) => StaffUser[]) => void
  toasts: Toast[]
  toast: (message: string, tone?: Toast['tone']) => void
}

export interface NewReport {
  category: Category
  title: string
  description: string
  photos: string[]
  x: number
  y: number
  address: string
  purok: string
  landmark?: string
  danger: boolean
  affected: number
  anonymous: boolean
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children, officialToken, previewMode = false }: { children: ReactNode; officialToken?: string; previewMode?: boolean }) {
  const [officialFeedState, setOfficialFeedState] = useState<FeedState>(officialToken ? 'loading' : 'ready')
  const refreshFeedRef = useRef<() => void>(() => {})
  const refreshOfficialFeed = useCallback(() => refreshFeedRef.current(), [])
  const [theme, setThemeState] = useState<ThemeMode>(() => (localStorage.getItem('alisto-theme') as ThemeMode) || 'light')
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [incidents, setIncidents] = useState(INITIAL_INCIDENTS)
  const [staffNotifs, setStaffNotifs] = useState(INITIAL_STAFF_NOTIFS)
  const [audit, setAudit] = useState(INITIAL_AUDIT)
  const [staff, setStaffState] = useState(STAFF)
  const [toasts, setToasts] = useState<Toast[]>([])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])

  const dark = theme === 'dark' || (theme === 'system' && systemDark)
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  const setTheme = useCallback((m: ThemeMode, button?: HTMLButtonElement) => {
    localStorage.setItem('alisto-theme', m)
    const nextDark = m === 'dark' || (m === 'system' && systemDark)
    if (nextDark === dark || !button || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setThemeState(m)
      return
    }
    const rect = button.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))
    const style = document.documentElement.style
    style.setProperty('--theme-origin', `${x}px ${y}px`)
    style.setProperty('--theme-radius', `${radius}px`)
    document.startViewTransition(() => flushSync(() => setThemeState(m)))
  }, [dark, systemDark])

  const toast = useCallback((message: string, tone: Toast['tone'] = 'default') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  const reportEvents = useMemo(() => new EventTarget(), [])
  useEffect(() => {
    if (previewMode || !officialToken) return
    if (!import.meta.env.DEV && !import.meta.env.VITE_SOCKET_URL) return
    let active = true
    let stop: (() => void) | undefined
    void import('./lib/reportSocket').then(({ watchReports }) => {
      if (active) stop = watchReports(officialToken, () => reportEvents.dispatchEvent(new Event('change')))
    }).catch(() => console.warn('Live reports unavailable; using polling.'))
    return () => { active = false; stop?.() }
  }, [officialToken, previewMode, reportEvents])

  useEffect(() => {
    if (!officialToken) return
    let active = true
    let busy = false
    let again = false
    async function refresh() {
      if (!officialToken) return
      if (busy) { again = true; return } // The running load may predate this request.
      busy = true
      try {
        const { loadOfficialReports } = await import('./lib/submitResidentReport')
        const rows = await loadOfficialReports(officialToken)
        if (!active || again) return
        setOfficialFeedState('ready')
        setIncidents(current => rows.map(row => {
          const previous = current.find(item => item.id === row.id)
          return previous && previous.updatedAt > row.updatedAt ? { ...previous, photos: row.photos, photoIds: row.photoIds, photoLoadError: row.photoLoadError } : row
        }))
      } catch {
        if (active) setOfficialFeedState('error')
      } finally {
        busy = false
        if (again && active) {
          again = false
          void refresh()
        }
      }
    }
    refreshFeedRef.current = () => {
      setOfficialFeedState('loading')
      void refresh()
    }
    void refresh()
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    reportEvents.addEventListener('change', refresh)
    return () => {
      active = false
      refreshFeedRef.current = () => {}
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      reportEvents.removeEventListener('change', refresh)
    }
  }, [officialToken, reportEvents])

  const addAudit = useCallback((e: Omit<AuditEntry, 'id' | 'at' | 'ip'>) => {
    setAudit((a) => [{ ...e, id: crypto.randomUUID(), at: new Date(), ip: 'Unavailable' }, ...a])
  }, [])

  const submitReport = useCallback(
    (d: NewReport, saved?: { id: string; code: string }, reporter?: Incident['reporter']) => {
      const id = saved?.id ?? crypto.randomUUID()
      const now = new Date()
      const reportOwner = reporter ?? LOCAL_RESIDENT
      const inc: Incident = {
        id,
        code: saved?.code ?? `ALS-${now.getFullYear()}-${id.slice(0, 8).toUpperCase()}`,
        category: d.category,
        title: d.title,
        description: d.description,
        status: 'pending',
        reporter: { id: reportOwner.id, name: reportOwner.name, phone: reportOwner.phone, verified: false },
        anonymous: d.anonymous,
        address: d.address,
        purok: d.purok,
        landmark: d.landmark,
        x: d.x,
        y: d.y,
        lat: +(14.6507 + (50 - d.y) * 0.00011).toFixed(5),
        lng: +(121.1029 + (d.x - 50) * 0.00016).toFixed(5),
        photos: d.photos,
        createdAt: now,
        updatedAt: now,
        timeline: [{ status: 'pending', at: now, note: saved ? 'Submitted for verification' : 'Report added to local workspace', by: d.anonymous ? 'Anonymous resident' : reportOwner.name }],
        affected: d.affected,
        confirmations: 0,
        danger: d.danger,
      }
      setIncidents((list) => [inc, ...list.filter(item => item.id !== inc.id)])
      setStaffNotifs((s) => [
        { id: crypto.randomUUID(), tone: d.danger ? 'critical' : 'info', title: 'New resident report', body: `${inc.title} · ${d.purok}`, at: now, read: false, incidentId: inc.id },
        ...s,
      ])
      return inc
    },
    [],
  )

  const incidentsRef = useRef(incidents)
  incidentsRef.current = incidents

  const updateIncident = useCallback((id: string, patch: Partial<Incident>, meta: UpdateMeta = {}) => {
    const prev = incidentsRef.current.find((i) => i.id === id)
    if (!prev) return
    const next: Incident = { ...prev, ...patch, updatedAt: new Date() }
    const status = patch.status && patch.status !== prev.status ? patch.status : undefined
    if (status) {
      next.timeline = [...prev.timeline, { status, at: new Date(), note: meta.note ?? STATUSES[status].desc, by: meta.by ?? 'Local workspace' }]
    }
    incidentsRef.current = incidentsRef.current.map((i) => (i.id === id ? next : i))
    setIncidents((list) => list.map((i) => (i.id === id ? next : i)))
    if (!status) return
    setAudit((a) => [
      {
        id: crypto.randomUUID(),
        actor: meta.by ?? 'Local workspace',
        role: meta.role ?? 'official',
        action: `Status → ${STATUSES[status].label}${meta.note ? ` · ${meta.note}` : ''}`,
        type: status === 'assigned' || status === 'progress' ? 'assignment' : 'incident',
        target: next.code,
        ip: 'Unavailable',
        at: new Date(),
      },
      ...a,
    ])
  }, [])

  const value = useMemo<Store>(
    () => ({
      officialFeedState, refreshOfficialFeed,
      theme,
      dark,
      setTheme,
      incidents,
      getIncident: (id) => incidents.find((i) => i.id === id),
      submitReport,
      updateIncident,
      staffNotifs,
      markStaffRead: (id) => setStaffNotifs((s) => s.map((n) => (!id || n.id === id ? { ...n, read: true } : n))),
      audit,
      addAudit,
      staff,
      setStaff: (fn) => setStaffState(fn),
      toasts,
      toast,
    }),
    [officialFeedState, refreshOfficialFeed, theme, dark, setTheme, incidents, submitReport, updateIncident, staffNotifs, audit, addAudit, staff, toasts, toast],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore outside provider')
  return v
}