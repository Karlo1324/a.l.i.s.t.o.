import { lazy, Suspense, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  Activity,
  ArrowLeft,
  ChartColumn,
  ChevronsUpDown,
  ClipboardCheck,
  House,
  Kanban,
  LayoutGrid,
  ListChecks,
  LogOut,
  Map as MapIcon,
  Menu as MenuIcon,

  Send,
  Settings,
  Smartphone,
  UserCog,
  Users,
  WavesVertical,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Avatar, IconButton, LogoMark, Toaster } from '../components/ui'
import { ROLES } from '../data/meta'
import { cx, timeAgo } from '../lib/format'
import { StoreProvider, useStore } from '../store'
import { ThemeToggle } from '../components/ThemeToggle'
import { ACCESS, AdminCtx, Menu, Restricted, useAdmin, type AdminCtxValue, type AdminSettings, type Page } from './common'
import type { StaffSession } from '../lib/staffAuth'
import { StaffLogin } from './Login'
import UseAnimations from 'react-useanimations'
import notification4 from 'react-useanimations/lib/notification4'
import { PageSkeleton } from '../components/ui/page-skeleton'
import { applyDockMotion, resetDockMotion } from './dockMotion'
import { StaffSearch } from './StaffSearch'

const Overview = lazy(() => import('./Overview').then(m => ({ default: m.Overview })))
const Incidents = lazy(() => import('./Incidents').then(m => ({ default: m.Incidents })))
const Verification = lazy(() => import('./Verification').then(m => ({ default: m.Verification })))
const Assignment = lazy(() => import('./Assignment').then(m => ({ default: m.Assignment })))
const Tasks = lazy(() => import('./Tasks').then(m => ({ default: m.Tasks })))
const Monitoring = lazy(() => import('./Monitoring').then(m => ({ default: m.Monitoring })))
const Analytics = lazy(() => import('./Analytics').then(m => ({ default: m.Analytics })))
const ActivityPage = lazy(() => import('./Activity').then(m => ({ default: m.ActivityPage })))
const UsersPage = lazy(() => import('./Users').then(m => ({ default: m.UsersPage })))
const SettingsPage = lazy(() => import('./Settings').then(m => ({ default: m.SettingsPage })))


type WorkspaceLocation = { page: Page; param?: string }

const NAV: { page: Page; label: string; icon: LucideIcon; group: string }[] = [
  { page: 'overview', label: 'Overview', icon: LayoutGrid, group: 'Operations' },
  { page: 'incidents', label: 'Incidents', icon: ListChecks, group: 'Operations' },
  { page: 'verify', label: 'Verification', icon: ClipboardCheck, group: 'Operations' },
  { page: 'assign', label: 'Priority & Dispatch', icon: Send, group: 'Operations' },
  { page: 'tasks', label: 'Responder Tasks', icon: Kanban, group: 'Operations' },
  { page: 'monitor', label: 'Monitoring Map', icon: MapIcon, group: 'Insights' },
  { page: 'analytics', label: 'Analytics', icon: ChartColumn, group: 'Insights' },
  { page: 'activity', label: 'Activity & Audit', icon: Activity, group: 'Insights' },
  { page: 'users', label: 'Users & Roles', icon: Users, group: 'Administration' },
  { page: 'settings', label: 'Settings', icon: Settings, group: 'Administration' },
]

export function AdminApp({ onExit, onResident }: { onExit: () => void; onResident: () => void }) {
  const [session, setSession] = useState<StaffSession | null>(null)
  const role = session?.role
  const [navigation, setNavigation] = useState<{ current: WorkspaceLocation; history: WorkspaceLocation[] }>({ current: { page: 'overview' }, history: [] })
  const { page, param } = navigation.current
  const previous = navigation.history[navigation.history.length - 1]
  const returnLabel = previous ? `Back to ${NAV.find(item => item.page === previous.page)?.label ?? 'previous page'}` : 'Back to Overview'
  const goBack = () => {

    setNavigation(state => ({ current: state.history[state.history.length - 1] ?? { page: 'overview' }, history: state.history.slice(0, -1) }))
    document.getElementById('admin-main')?.scrollTo({ top: 0 })
  }
  const [settings, setSettingsState] = useState<AdminSettings>({ aiEnabled: false, aiThreshold: 70, dupRadius: 150, autoEscalate: false })
  useEffect(() => {
    if (!session || session.preview) return
    let active = true
    const lock = () => { if (active) setSession(null) }
    const verify = async () => {
      try {
        const { staffProfile } = await import('../lib/staffAuth')
        const profile = await staffProfile(session.token)
        if (profile.id !== session.id || profile.role !== session.role) lock()
      } catch { lock() }
    }
    const expiry = window.setTimeout(lock, Math.max(0, session.expiresAt - Date.now()))
    const interval = window.setInterval(verify, 60_000)
    window.addEventListener('focus', verify)
    return () => {
      active = false
      clearTimeout(expiry)
      clearInterval(interval)
      window.removeEventListener('focus', verify)
    }
  }, [session])

  const ctx = useMemo<AdminCtxValue | null>(
    () =>
      session && role ? {
        token: session.token,
        role,
        page,
        param,
        go: (p, prm) => {
          setNavigation(state => state.current.page === p && state.current.param === prm ? state : {
            current: { page: p, param: prm }, history: [...state.history, state.current],
          })
          document.getElementById('admin-main')?.scrollTo({ top: 0 })
        },
        user: { name: session.name, first: session.name.split(' ')[0], title: ROLES[role].label, email: session.email, responderId: role === 'official' ? session.id : undefined },
        settings,
        setSettings: (s) => setSettingsState((x) => ({ ...x, ...s })),
      } : null,
    [session, role, page, param, settings],
  )

  if (!ctx || !session) {
    function handleStaffSignIn(verifiedSession: StaffSession) {
      setNavigation({ current: { page: 'overview' }, history: [] })
      setSession(verifiedSession)
    }

    return <StaffLogin onExit={onExit} onAuthenticated={handleStaffSignIn} />
  }

  const workspace = (
    <AdminCtx.Provider value={ctx}>
      <Shell preview={!!session.preview} onExit={onExit} onResident={onResident} onBack={goBack} backLabel={returnLabel} onSignOut={() => {
        setSession(null)
        if (!session.preview) void import('../lib/staffAuth').then(auth => auth.signOutStaff(session.token)).catch(() => {})
      }} />
    </AdminCtx.Provider>
  )
  return role === 'official' || role === 'admin' ? <StoreProvider key={session.id} officialToken={session.preview ? undefined : session.token} previewMode={session.preview}>{workspace}</StoreProvider> : workspace
}

function Shell({ preview, onExit, onResident, onBack, backLabel, onSignOut }: { preview: boolean; onExit: () => void; onResident: () => void; onBack: () => void; backLabel: string; onSignOut: () => void }) {
  const ctx = useAdmin()
  const { incidents, staffNotifs, officialFeedState, refreshOfficialFeed } = useStore()

  const [mobileNav, setMobileNav] = useState(false)
  const tiltedCard = useRef<HTMLElement | null>(null)
  const tiltMedia = useMemo(() => window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'), [])
  const resetTilt = () => {
    const card = tiltedCard.current
    if (!card) return
    card.removeAttribute('data-tilting')
    card.style.removeProperty('--tilt-x')
    card.style.removeProperty('--tilt-y')
    tiltedCard.current = null
  }
  const moveTilt = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target
    if (event.pointerType !== 'mouse' || event.buttons || !tiltMedia.matches || !(target instanceof Element) || target.closest('input, select, textarea, [role="dialog"], .leaflet-container, table, canvas')) {
      resetTilt()
      return
    }
    const card = target.closest<HTMLElement>('.staff-tilt-card, .ops-heading, .ops-metric, .ops-selected-panel, .ops-queue-panel, .ops-map-caption, .ops-map-analytics')
    if (!card || !event.currentTarget.contains(card) || card.querySelector('.alisto-map, table, canvas')) {
      resetTilt()
      return
    }
    if (card !== tiltedCard.current) {
      resetTilt()
      tiltedCard.current = card
      card.setAttribute('data-tilting', '')
    }
    const { left, top, width, height } = card.getBoundingClientRect()
    if (!width || !height) return
    const position = (offset: number, size: number) => Math.max(-1, Math.min(1, offset / size * 2 - 1))
    card.style.setProperty('--tilt-x', `${-position(event.clientY - top, height) * 2}deg`)
    card.style.setProperty('--tilt-y', `${position(event.clientX - left, width) * 2}deg`)
  }
  const allowed = ACCESS[ctx.role]
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const root = mainRef.current
    if (!root || typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const selector = '.staff-tilt-card'
    const seen = new WeakSet<HTMLElement>()
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        observer.unobserve(entry.target)
        entry.target.setAttribute('data-scroll-reveal', 'visible')
      }
    }, { root, rootMargin: '0px 0px 32px 0px' })

    const register = (card: HTMLElement) => {
      if (seen.has(card) || card.parentElement?.closest(selector)) return
      seen.add(card)
      const bounds = root.getBoundingClientRect()
      if (card.getBoundingClientRect().top < bounds.bottom + 32) return
      card.setAttribute('data-scroll-reveal', 'pending')
      observer.observe(card)
    }

    root.querySelectorAll<HTMLElement>(selector).forEach(register)
    const changes = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        if (node.matches(selector)) register(node)
        node.querySelectorAll<HTMLElement>(selector).forEach(register)
      }
    })
    changes.observe(root, { childList: true, subtree: true })
    return () => {
      changes.disconnect()
      observer.disconnect()
      root.querySelectorAll('[data-scroll-reveal]').forEach(card => card.removeAttribute('data-scroll-reveal'))
    }
  }, [ctx.page, ctx.param])

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNav(false)

    }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [])

  const counts: Partial<Record<Page, number>> = {
    incidents: incidents.filter((i) => !['resolved', 'rejected'].includes(i.status)).length,
    verify: incidents.filter((i) => i.status === 'pending' || i.status === 'review').length,
    assign: incidents.filter((i) => i.status === 'verified' || (i.status === 'assigned' && i.acceptanceStatus === 'declined')).length,
    tasks: incidents.filter((i) => (i.status === 'assigned' || i.status === 'progress') && (!ctx.user.responderId || i.assignee === ctx.user.responderId)).length,
  }

  const navItems = NAV.filter((n) => allowed.includes(n.page))
  const groups = [...new Set(navItems.map((n) => n.group))]
  const current = NAV.find((n) => n.page === ctx.page)
  const primaryNav = navItems.filter(item => ['overview', 'incidents', 'verify', 'analytics', 'activity'].includes(item.page))

  const sidebar = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <LogoMark size={36} variant="dark" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[14px] font-bold tracking-[0.1em]">A.L.I.S.T.O.</div>
          <div className="truncate text-[11px] text-ink-3">Community operations</div>
        </div>
        <IconButton icon={X} label="Close workspace navigation" onClick={() => setMobileNav(false)} />
      </div>
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3">
        {groups.map((g) => (
          <div key={g} className="mb-4">
            <div className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">{ctx.role === 'official' && g === 'Administration' ? 'Account' : g}</div>
            {navItems
              .filter((n) => n.group === g)
              .map((n) => {
                const on = ctx.page === n.page
                const label = n.label
                return (
                  <button
                    key={n.page}
                    title={label}
                    onClick={() => {
                      ctx.go(n.page)
                      setMobileNav(false)
                    }}
                    aria-current={on ? 'page' : undefined}
                                        className={cx('ops-nav-item mb-1 flex min-h-10 w-full items-center gap-2.5 rounded-xl border px-3 text-sm font-medium transition', on ? 'is-active' : '')}
                  >
                    <n.icon size={18} strokeWidth={on ? 2.2 : 1.9} />
                    <span className="flex-1 truncate text-left">{label}</span>
                    {counts[n.page] ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-2 tabular-nums">{counts[n.page]}</span>
                    ) : null}
                  </button>
                )
              })}
          </div>
        ))}
      </nav>
      <div className="px-4 pb-3 text-xs text-ink-3">Local report workspace</div>
      <div className="border-t border-line p-3">
        <Menu
          align="left"
          trigger={(open) => (
            <button onClick={open} className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-surface-2">
              <Avatar name={ctx.user.name} size={34} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">{ctx.user.name}</div>
                <div className="truncate text-[11px] text-ink-3">{ROLES[ctx.role].label}</div>
              </div>
              <ChevronsUpDown size={15} className="text-ink-3" />
            </button>
          )}
          items={[
            { label: 'Profile & settings', icon: UserCog, onClick: () => { setMobileNav(false); ctx.go('settings') } },
            { label: 'Open Resident App', icon: Smartphone, onClick: onResident },
            { label: 'Prototype home', icon: House, onClick: onExit },
            'sep',
            { label: 'Sign out', icon: LogOut, onClick: onSignOut, danger: true },
          ]}
        />
      </div>
    </div>
  )

  const unread = staffNotifs.filter((n) => !n.read).length
  const isMap = ctx.page === 'monitor'
  const glassOverviewHeader = ctx.page === 'overview' && !preview && officialFeedState !== 'error'

  return (
    <div className="staff-workspace flex h-full overflow-hidden bg-bg text-ink" onPointerMove={moveTilt} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
      {mobileNav && (
        <div className="fixed inset-0 z-[80]">
          <div className="absolute inset-0 bg-black/30" onClick={() => setMobileNav(false)} />
          <aside aria-label="Workspace navigation" className="absolute inset-y-0 left-0 w-[300px] max-w-[calc(100vw-16px)] animate-slide-in border-r border-line bg-surface shadow-pop">{sidebar()}</aside>
        </div>
      )}
      <div className={cx('relative flex min-w-0 flex-1 flex-col', glassOverviewHeader && 'ops-fullscreen-overview')}>
        <header className={cx('ops-header z-30 flex min-h-[68px] shrink-0 items-center gap-1.5 border-b border-line px-2 sm:gap-2 sm:px-5 lg:px-7', glassOverviewHeader ? 'absolute inset-x-0 top-0' : 'relative')}>
          {ctx.page !== 'overview' && <IconButton icon={ArrowLeft} label={backLabel} className="shrink-0" onClick={onBack} />}
          <IconButton icon={MenuIcon} label="Open workspace navigation" onClick={() => setMobileNav(true)} />
          <button onClick={() => ctx.go('overview')} className="hidden items-center gap-2 whitespace-nowrap rounded-full pr-1 text-sm font-semibold tracking-wide sm:flex" aria-label="A.L.I.S.T.O. overview"><LogoMark size={30} variant="dark" /> A.L.I.S.T.O.</button>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-2 sm:hidden">{current?.label}</span>
          <PrimaryNavDock items={primaryNav} page={ctx.page} onNavigate={ctx.go} />
          <span className="hidden flex-1 sm:block lg:hidden" />
          <StaffSearch pages={navItems} />
          {(ctx.role === 'admin' || ctx.role === 'official') && (
            <button type="button" disabled={officialFeedState === 'loading'} onClick={refreshOfficialFeed}
              className="h-9 shrink-0 whitespace-nowrap rounded-full border border-[var(--line-2)] bg-surface px-2 text-xs font-medium text-ink-2 hover:bg-surface-2 disabled:opacity-60 sm:px-3">
              {officialFeedState === 'loading' ? 'Refreshing…' : <>Refresh<span className="hidden xl:inline"> reports</span></>}
            </button>
          )}
          <ThemeToggle compact />
          <NotificationsPopover unread={unread} />
          <button type="button" onClick={() => setMobileNav(true)} aria-label="Open account and workspace menu" className="hidden shrink-0 rounded-full sm:block"><Avatar name={ctx.user.name} size={32} /></button>
        </header>
        {preview && <p role="status" className="border-b border-[#d9a40b]/20 bg-[#d9a40b]/10 px-4 py-2 text-center text-xs font-semibold text-ink-2">Local preview mode · no account is signed in and changes are not saved</p>}
        {!preview && (ctx.role === 'admin' || ctx.role === 'official') && officialFeedState === 'error' && <p role="alert" className="px-5 py-2 text-sm text-danger">Could not load resident reports. Use Refresh reports to retry.</p>}
        <main id="admin-main" ref={mainRef} className={cx('min-h-0 flex-1', isMap ? 'relative overflow-hidden' : 'overflow-y-auto')}>
          <div key={ctx.page + (ctx.param ?? '') + ctx.role} className={cx('staff-page-reveal', isMap ? 'h-full' : ctx.page === 'overview' ? 'staff-overview-page' : 'mx-auto max-w-[1440px] px-4 py-6 md:px-8 md:py-8')}>
            {!allowed.includes(ctx.page) ? <Restricted onBack={() => ctx.go('overview')} /> : (
              <Suspense fallback={<StaffPageSkeleton page={ctx.page} />}>
                <PageView page={ctx.page} />
              </Suspense>
            )}
          </div>
        </main>
      </div>

      <Toaster />
    </div>
  )
}

function PrimaryNavDock({ items, page, onNavigate }: { items: typeof NAV; page: Page; onNavigate: (page: Page) => void }) {
  const handleMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse' || event.buttons) return
    const positions = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-dock-item]'), button => {
      const { left, width } = button.getBoundingClientRect()
      return { button, center: left + width / 2 }
    })
    if (!positions.length) return
    const spacing = positions.length > 1 ? (positions[positions.length - 1].center - positions[0].center) / (positions.length - 1) : 72
    const reach = Math.max(1, spacing * 2)
    applyDockMotion(event.currentTarget, positions.map(({ button, center }) => ({ item: button, distance: Math.abs(event.clientX - center) / reach })), 4, .12)
  }
  const reset = (event: PointerEvent<HTMLElement>) => resetDockMotion(event.currentTarget)

  return <nav aria-label="Primary workspace navigation" onPointerMove={handleMove} onPointerLeave={reset} onPointerCancel={reset}
    className="staff-nav-dock mx-auto hidden items-center gap-0.5 rounded-full border border-line bg-surface/90 p-1 backdrop-blur-md lg:flex">
    {items.map(item => <button type="button" key={item.page} data-dock-item aria-current={page === item.page ? 'page' : undefined} onClick={() => onNavigate(item.page)} className={cx('rounded-full px-3 py-2 text-xs whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent xl:px-4', page === item.page ? 'bg-accent font-semibold text-accent-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
      <span className="staff-dock-label block">{item.label}</span>
    </button>)}
  </nav>
}

function StaffPageSkeleton({ page }: { page: Page }) {
  const layout = page === 'overview' || page === 'analytics' ? 'dashboard' : page === 'monitor' ? 'map' : page === 'settings' ? 'form' : 'list'
  return <PageSkeleton layout={layout} label={`Loading ${NAV.find(item => item.page === page)?.label ?? 'page'}…`} className={page === 'monitor' ? 'p-5' : 'p-0'} />
}

function PageView({ page }: { page: Page }) {
  const { officialFeedState, incidents } = useStore()
  if (officialFeedState === 'loading' && incidents.length === 0 && page !== 'users' && page !== 'settings' && page !== 'activity') {
    return <StaffPageSkeleton page={page} />
  }
  switch (page) {
    case 'overview':
      return <Overview />
    case 'incidents':
      return <Incidents />
    case 'verify':
      return <Verification />
    case 'assign':
      return <Assignment />
    case 'tasks':
      return <Tasks />
    case 'monitor':
      return <Monitoring />
    case 'analytics':
      return <Analytics />
    case 'activity':
      return <ActivityPage />
    case 'users':
      return <UsersPage />
    case 'settings':
      return <SettingsPage />
  }
}

function NotificationsPopover({ unread }: { unread: number }) {
  const { staffNotifs, markStaffRead, getIncident } = useStore()
  const ctx = useAdmin()
  const [open, setOpen] = useState(false)
  const tone = { critical: '#e5372a', warning: '#ef8a2b', info: '#3b6ef0', success: '#22a06b' }
  return (
    <div className="relative">
      <button type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen(!open)} className="relative grid size-9 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink">
        <UseAnimations animation={notification4} size={32} strokeColor="currentColor" autoplay={unread > 0} />
        {unread > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 size-2 rounded-full bg-danger ring-2 ring-surface"/>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="glass-strong absolute top-[calc(100%+8px)] right-0 z-50 w-[380px] max-w-[calc(100vw-24px)] animate-pop overflow-hidden rounded-[20px] shadow-pop">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="text-[15px] font-semibold">Notifications</span>
              <button onClick={() => markStaffRead()} className="text-[13px] font-semibold text-accent">
                Mark all read
              </button>
            </div>
            <div className="max-h-[420px] overflow-y-auto p-1.5">
              {staffNotifs.slice(0, 8).map((n) => {
                const inc = n.incidentId ? getIncident(n.incidentId) : undefined
                return (
                  <button
                    key={n.id}
                    onClick={() => {
                      markStaffRead(n.id)
                      setOpen(false)
                      if (inc) {
                        const nextPage = ctx.role === 'admin'
                          ? 'incidents'
                          : inc.status === 'pending' || inc.status === 'review'
                            ? 'verify'
                            : inc.status === 'verified'
                              ? 'assign'
                              : ctx.user.responderId && inc.assignee === ctx.user.responderId && (inc.status === 'assigned' || inc.status === 'progress')
                                ? 'tasks'
                                : 'incidents'
                        ctx.go(nextPage, inc.id)
                      }
                    }}
                    className="flex w-full gap-3 rounded-[12px] p-2.5 text-left transition hover:bg-surface-2"
                  >
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: n.read ? 'transparent' : tone[n.tone] }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold" style={{ color: n.tone === 'critical' ? tone.critical : undefined }}>
                          {n.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-ink-3">{timeAgo(n.at)}</span>
                      </div>
                      <div className="mt-0.5 text-[12px] leading-snug text-ink-2">{n.body}</div>
                    </div>
                  </button>
                )
              })}
            </div>
            <button
              onClick={() => {
                setOpen(false)
                ctx.go('activity')
              }}
              className="w-full border-t border-line py-2.5 text-[13px] font-semibold text-accent hover:bg-surface-2"
            >
              View all activity
            </button>
          </div>
        </>
      )}
    </div>
  )
}
