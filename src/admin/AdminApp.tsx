import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useDialogFocus } from '../lib/useDialogFocus'
import { usePointerFrame } from '../lib/usePointerFrame'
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
  Plus,
  RefreshCw,
  Send,
  Settings,
  UserCog,
  Users,
  WavesVertical,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Avatar, Button, IconButton, LogoMark, Toaster } from '../components/ui'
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


type WorkspaceLocation = { page: Page; param?: string; visit?: number }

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

export function AdminApp({ onExit }: { onExit: () => void }) {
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
          setNavigation(state => {
            if (state.current.page !== p || state.current.param !== prm) return { current: { page: p, param: prm }, history: [...state.history, state.current] }
            // Remount so choosing the same report again reopens it.
            return prm ? { ...state, current: { ...state.current, visit: (state.current.visit ?? 0) + 1 } } : state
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
      <Shell visit={navigation.current.visit} preview={!!session.preview} onExit={onExit} onBack={goBack} backLabel={returnLabel} onSignOut={() => {
        setSession(null)
        if (!session.preview) void import('../lib/staffAuth').then(auth => auth.signOutStaff(session.token)).catch(() => {})
      }} />
    </AdminCtx.Provider>
  )
  return role === 'official' || role === 'admin' ? <StoreProvider key={session.id} officialToken={session.preview ? undefined : session.token} previewMode={session.preview}>{workspace}</StoreProvider> : workspace
}

function Shell({ visit = 0, preview, onExit, onBack, backLabel, onSignOut }: { visit?: number; preview: boolean; onExit: () => void; onBack: () => void; backLabel: string; onSignOut: () => void }) {
  const ctx = useAdmin()
  const { incidents, staffNotifs, officialFeedState, refreshOfficialFeed } = useStore()

  const [mobileNav, setMobileNav] = useState(false)
  const navPanel = useDialogFocus(mobileNav)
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
  const tiltHandlers = usePointerFrame<HTMLDivElement>(event => {
    const target = event.target
    if (event.pointerType !== 'mouse' || event.buttons || !tiltMedia.matches || !(target instanceof Element) || target.closest('input, select, textarea, [role="dialog"], .leaflet-container, table, canvas')) {
      resetTilt()
      return
    }
    const card = target.closest<HTMLElement>('.staff-tilt-card, .incident-card, .ops-heading, .ops-metric, .ops-selected-panel, .ops-queue-panel, .ops-map-caption, .ops-map-analytics')
    if (!card || !event.currentTarget.contains(card) || card.querySelector('.alisto-map, table, canvas')) {
      resetTilt()
      return
    }
    const { left, top, width, height } = card.getBoundingClientRect()
    if (card !== tiltedCard.current) {
      resetTilt()
      tiltedCard.current = card
      card.setAttribute('data-tilting', '')
    }
    if (!width || !height) return
    const position = (offset: number, size: number) => Math.max(-1, Math.min(1, offset / size * 2 - 1))
    card.style.setProperty('--tilt-x', `${-position(event.clientY - top, height) * 2}deg`)
    card.style.setProperty('--tilt-y', `${position(event.clientX - left, width) * 2}deg`)
  }, resetTilt)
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

  const newReport = () => { setMobileNav(false); ctx.go('incidents', 'new') }
  const navItems = NAV.filter((n) => allowed.includes(n.page))
  const groups = [...new Set(navItems.map((n) => n.group))]

  const sidebar = (docked: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <LogoMark size={36} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[15px] font-bold tracking-[0.1em] text-head">A.L.I.S.T.O.</div>
          <div className="truncate text-xs text-ink-3">Community operations</div>
        </div>
        {!docked && <IconButton icon={X} label="Close workspace navigation" onClick={() => setMobileNav(false)} />}
      </div>
      <div className="px-3 pb-4"><Button className="w-full" icon={Plus} onClick={newReport}>New report</Button></div>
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
                    className={cx('ops-nav-item mb-1 flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 text-sm font-semibold transition', on && 'is-active')}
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
      <div className="border-t border-line p-3 [&_.glass-strong]:top-auto [&_.glass-strong]:bottom-[calc(100%+6px)]">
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
            { label: 'Public home page', icon: House, onClick: onExit },
            'sep',
            { label: 'Sign out', icon: LogOut, onClick: onSignOut, danger: true },
          ]}
        />
      </div>
    </div>
  )

  const unread = staffNotifs.filter((n) => !n.read).length
  const isMap = ctx.page === 'monitor'

  return (
    <div className="staff-workspace flex h-full overflow-hidden bg-bg text-ink" {...tiltHandlers}>
      {mobileNav && (
        <div className="fixed inset-0 z-[80]">
          <div className="absolute inset-0 bg-black/30" onClick={() => setMobileNav(false)} />
          <aside ref={navPanel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Workspace navigation" className="outline-none absolute inset-y-0 left-0 w-[300px] max-w-[calc(100vw-16px)] animate-slide-in border-r border-line bg-surface shadow-pop">{sidebar(false)}</aside>
        </div>
      )}
      <aside aria-label="Workspace navigation" className="hidden w-[256px] shrink-0 border-r border-line bg-surface lg:block">{sidebar(true)}</aside>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="ops-header relative z-30 flex h-[68px] shrink-0 items-center gap-0.5 border-b border-line bg-surface px-2 sm:gap-1 sm:px-4 xl:px-6">
          {ctx.page !== 'overview' && <IconButton icon={ArrowLeft} label={backLabel} className="shrink-0" onClick={onBack} />}
          <IconButton icon={MenuIcon} label="Open workspace navigation" className="lg:hidden" onClick={() => setMobileNav(true)} />
          <button type="button" onClick={() => ctx.go('overview')} aria-label="A.L.I.S.T.O. overview" className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 text-sm font-bold tracking-[0.08em] text-head lg:hidden"><LogoMark size={28} /><span className="truncate max-[359px]:sr-only">A.L.I.S.T.O.</span></button>
          <span className="flex-1" />
          <StaffSearch pages={navItems} />
          {(ctx.role === 'admin' || ctx.role === 'official') && (
            <button type="button" disabled={officialFeedState === 'loading'} onClick={refreshOfficialFeed}
              aria-label="Refresh reports" title="Refresh reports" aria-busy={officialFeedState === 'loading'}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-60">
              <RefreshCw size={16} aria-hidden="true" className={officialFeedState === 'loading' ? 'motion-safe:animate-spin' : undefined} />
              <span className="hidden xl:inline">Refresh</span>
            </button>
          )}
          <span aria-hidden="true" className="mx-2 hidden h-5 w-px bg-line-2 sm:block" />
          <ThemeToggle compact />
          <NotificationsPopover unread={unread} />
          <button type="button" onClick={() => setMobileNav(true)} aria-label="Open account and workspace menu" className="ml-2 hidden shrink-0 rounded-full sm:block lg:hidden"><Avatar name={ctx.user.name} size={32} /></button>
        </header>
        {preview && <p role="status" className="border-b border-[#d9a40b]/20 bg-[#d9a40b]/10 px-4 py-2 text-center text-xs font-semibold text-ink-2">Local preview mode · no account is signed in and changes are not saved</p>}
        {!preview && (ctx.role === 'admin' || ctx.role === 'official') && officialFeedState === 'error' && <p role="alert" className="px-5 py-2 text-sm text-danger">Could not load resident reports. Use Refresh reports to retry.</p>}
        <main id="admin-main" ref={mainRef} className={cx('min-h-0 flex-1', isMap ? 'relative overflow-hidden' : 'overflow-y-auto')}>
          <div key={ctx.page + (ctx.param ?? '') + ctx.role + visit} className={cx('staff-page-reveal', isMap ? 'h-full' : ctx.page === 'overview' ? 'staff-overview-page' : 'mx-auto max-w-[1440px] px-4 py-6 md:px-8 md:py-8')}>
            {!allowed.includes(ctx.page) ? <Restricted onBack={() => ctx.go('overview')} /> : (
              <Suspense fallback={<StaffPageSkeleton page={ctx.page} />}>
                <PageView page={ctx.page} />
              </Suspense>
            )}
          </div>
        </main>
        <BottomNav page={ctx.page} onNavigate={ctx.go} onReport={newReport} />
      </div>

      <Toaster />
    </div>
  )
}

function BottomNav({ page, onNavigate, onReport }: { page: Page; onNavigate: (page: Page) => void; onReport: () => void }) {
  const item = (target: Page, label: string, Icon: LucideIcon) => {
    const on = page === target
    return <button type="button" aria-current={on ? 'page' : undefined} onClick={() => onNavigate(target)}
      className={cx('flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-semibold', on ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:text-ink')}>
      <Icon size={22} aria-hidden="true" />{label}
    </button>
  }
  return <nav aria-label="Quick navigation" className="shrink-0 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
    <div className="mx-auto flex max-w-md items-center gap-1 rounded-full border border-line bg-surface p-1.5 shadow-float">
      {item('overview', 'Home', House)}
      {item('incidents', 'Reports', ListChecks)}
      <button type="button" aria-label="New report" onClick={onReport} className="mx-1 grid size-14 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#e0303f] to-[#b3142a] text-white shadow-card"><Plus size={26} aria-hidden="true" /></button>
      {item('monitor', 'Map', MapIcon)}
      {item('settings', 'Profile', UserCog)}
    </div>
  </nav>
}

function StaffPageSkeleton({ page }: { page: Page }) {
  const layout = page === 'overview' || page === 'analytics' ? 'dashboard' : page === 'monitor' ? 'map' : page === 'settings' ? 'form' : 'list'
  return <PageSkeleton layout={layout} label={`Loading ${NAV.find(item => item.page === page)?.label ?? 'page'}…`} className={page === 'monitor' ? 'p-5' : page === 'overview' ? 'p-4 md:p-6' : 'p-0'} />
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
  const bell = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      bell.current?.focus()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])
  const tone = { critical: '#e5372a', warning: '#ef8a2b', info: '#3b6ef0', success: '#22a06b' }
  return (
    <div className="relative">
      <button ref={bell} type="button" aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setOpen(!open)} className="relative grid size-9 place-items-center rounded-full text-ink-2 transition hover:bg-surface-2 hover:text-ink">
        <UseAnimations animation={notification4} size={32} strokeColor="currentColor" autoplay={unread > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches} />
        {unread > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 size-2 rounded-full bg-danger ring-2 ring-surface"/>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="glass-strong absolute top-[calc(100%+8px)] right-0 z-50 w-[380px] max-w-[calc(100vw-24px)] animate-pop overflow-hidden rounded-[20px] shadow-pop">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="text-[15px] font-semibold">Notifications</span>
              {unread > 0 && <button onClick={() => markStaffRead()} className="text-[13px] font-semibold text-blue">
                Mark all read
              </button>}
            </div>
            <div className="max-h-[420px] overflow-y-auto p-1.5">
              {!staffNotifs.length && <p className="px-3 py-6 text-center text-sm text-ink-2">No notifications yet.</p>}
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
                        <span className={cx('truncate text-[13px] font-semibold', n.tone === 'critical' && 'text-danger')}>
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
