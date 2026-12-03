import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ClipboardList, House, Plus, UserRound } from 'lucide-react'
import UseAnimations from 'react-useanimations'
import home from 'react-useanimations/lib/home'
import map from 'react-useanimations/lib/map'
import { Toaster } from '../components/ui'
import { cx } from '../lib/format'
import { useStore } from '../store'
import { PageSkeleton } from '../components/ui/page-skeleton'
import { NavCtx, type Nav, type Route, type Stage, type Tab } from './common'
import { PhoneFrame } from './PhoneFrame'
import type { Category } from '../data/meta'

const Forgot = lazy(() => import('./Auth').then(m => ({ default: m.Forgot })))
const Login = lazy(() => import('./Auth').then(m => ({ default: m.Login })))
const Register = lazy(() => import('./Auth').then(m => ({ default: m.Register })))
const Home = lazy(() => import('./Home').then(m => ({ default: m.Home })))
const GoBagSheet = lazy(() => import('./Home').then(m => ({ default: m.GoBagSheet })))
const HotlinesSheet = lazy(() => import('./Home').then(m => ({ default: m.HotlinesSheet })))
const MapScreen = lazy(() => import('./MapScreen').then(m => ({ default: m.MapScreen })))
const AnnouncementDetail = lazy(() => import('./Notifications').then(m => ({ default: m.AnnouncementDetail })))
const Notifications = lazy(() => import('./Notifications').then(m => ({ default: m.Notifications })))
const Onboarding = lazy(() => import('./Onboarding').then(m => ({ default: m.Onboarding })))
const NotifSettings = lazy(() => import('./Profile').then(m => ({ default: m.NotifSettings })))
const PersonalInfo = lazy(() => import('./Profile').then(m => ({ default: m.PersonalInfo })))
const Profile = lazy(() => import('./Profile').then(m => ({ default: m.Profile })))
const ReportFlow = lazy(() => import('./ReportFlow').then(m => ({ default: m.ReportFlow })))
const MyReports = lazy(() => import('./Reports').then(m => ({ default: m.MyReports })))
const ReportDetail = lazy(() => import('./Reports').then(m => ({ default: m.ReportDetail })))

export type ResidentJump = 'onboarding' | 'login' | 'register' | 'forgot' | 'home' | 'report' | 'map' | 'reports' | 'reportDetail' | 'notifications' | 'profile'

export function ResidentApp({ framed, jump }: { framed: boolean; jump?: { to: ResidentJump; n: number } }) {
  const { resident, signedIn, incidents, sessionCheck, retrySessionCheck } = useStore()
  const [stage, setStage] = useState<Stage>('onboarding')
  const [tab, setTabState] = useState<Tab>('home')
  const [stack, setStack] = useState<Route[]>([])
  const [sheet, setSheet] = useState<'hotlines' | 'gobag' | null>(null)

  useEffect(() => {
    if (signedIn) setStage(current => current === 'onboarding' || current === 'login' ? 'app' : current)
  }, [signedIn])

  const nav: Nav = useMemo(
    () => ({
      stage,
      setStage: (s) => {
        setStage(s)
        setStack([])
        if (s === 'app') setTabState('home')
      },
      tab,
      setTab: (t) => {
        setStack([])
        setTabState(t)
      },
      push: (r) => setStack((s) => [...s, r]),
      pop: () => setStack((s) => s.slice(0, -1)),
      replace: (r) => setStack((s) => [...s.slice(0, -1), r]),
      openSheet: (s) => setSheet(s),
    }),
    [stage, tab],
  )

  useEffect(() => {
    if (!jump) return
    const t = jump.to
    setSheet(null)
    if (t === 'onboarding' || t === 'login' || t === 'register' || t === 'forgot') return nav.setStage(t)
    setStage('app')
    if (t === 'home' || t === 'map' || t === 'reports' || t === 'profile') {
      setStack([])
      setTabState(t)
    } else if (t === 'report') setStack([{ name: 'report' }])
    else if (t === 'notifications') setStack([{ name: 'notifications' }])
    else if (t === 'reportDetail') {
      setTabState('reports')
      const id = incidents.find((i) => i.reporter.id === resident.id && i.status === 'progress')?.id
      setStack(id ? [{ name: 'reportDetail', id }] : [])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.n])

  const top = stack[stack.length - 1]

  const renderRoute = (r: Route) => {
    switch (r.name) {
      case 'report':
        return <ReportFlow draft={incidents.find(i => i.id === r.draftId && i.reporter.id === 'local-workspace')} initialCategory={r.category as Category | undefined} />
      case 'reportDetail':
        return <ReportDetail id={r.id} />
      case 'notifications':
        return <Notifications />
      case 'announcement':
        return <AnnouncementDetail id={r.id} />
      case 'notifSettings':
        return <NotifSettings />
      case 'personal':
        return <PersonalInfo />
    }
  }

  return (
    <PhoneFrame framed={framed}>
      <NavCtx.Provider value={nav}>
        {stage !== 'app' && <Suspense key={stage} fallback={<PageSkeleton layout="form" className="pt-12" />}>
          {stage === 'onboarding' && <Onboarding />}
          {stage === 'login' && !signedIn && (sessionCheck === 'ready' ? <Login /> : sessionCheck === 'checking' ? <PageSkeleton layout="form" label="Restoring your account…" className="pt-12" /> : <div className="p-6"><button onClick={retrySessionCheck}>Retry session check</button></div>)}
          {stage === 'register' && <Register />}
          {stage === 'forgot' && <Forgot />}
        </Suspense>}
        {stage === 'app' && (
          <>
            <div key={tab} className="absolute inset-0 animate-fade-in">
              <Suspense fallback={<PageSkeleton layout={tab === 'map' ? 'map' : tab === 'home' ? 'dashboard' : 'list'} className="pt-12" />}>
                {tab === 'home' && <Home />}
                {tab === 'map' && <MapScreen />}
                {tab === 'reports' && <MyReports />}
                {tab === 'profile' && <Profile />}
              </Suspense>
            </div>
            {stack.map((r, i) => (
              <div key={`${i}-${r.name}-${'id' in r ? r.id : ''}`} className={cx('absolute inset-0 bg-bg shadow-[-20px_0_40px_-20px_rgba(0,0,0,.25)]', r.name === 'report' ? 'animate-sheet' : 'animate-slide-in')} style={{ zIndex: 40 + i }}>
                <Suspense fallback={<PageSkeleton layout={r.name === 'report' || r.name === 'personal' ? 'form' : 'list'} className="pt-12" />}>
                  {renderRoute(r)}
                </Suspense>
              </div>
            ))}
            <TabBar hidden={stack.length > 0} tab={tab} onTab={nav.setTab} onReport={() => nav.push({ name: 'report' })} />
          </>
        )}
        <Suspense fallback={sheet && <div className="absolute inset-x-0 bottom-0 z-40 rounded-t-2xl bg-surface"><PageSkeleton /></div>}>
          <HotlinesSheet open={sheet === 'hotlines'} onClose={() => setSheet(null)} />
          <GoBagSheet open={sheet === 'gobag'} onClose={() => setSheet(null)} />
        </Suspense>
        <Toaster scoped />
      </NavCtx.Provider>
    </PhoneFrame>
  )
}

function TabBar({ tab, onTab, onReport, hidden }: { tab: Tab; onTab: (t: Tab) => void; onReport: () => void; hidden: boolean }) {
  const items: { t: Tab; l: string; i: typeof House | null }[] = [
    { t: 'home', l: 'Home', i: null },
    { t: 'map', l: 'Map', i: null },
    { t: 'reports', l: 'Reports', i: ClipboardList },
    { t: 'profile', l: 'Profile', i: UserRound },
  ]
  return (
    <div className={cx('absolute inset-x-0 bottom-0 z-30 flex items-end gap-3 px-4 pb-[26px] transition-all duration-300', hidden ? 'pointer-events-none translate-y-8 opacity-0' : '')}>
      <nav className="glass-strong flex h-[64px] flex-1 items-center justify-between rounded-full p-1.5 shadow-float ring-1 ring-line" aria-label="Primary">
        {items.map((it) => {
          const on = tab === it.t
          return (
            <button key={it.t} onClick={() => onTab(it.t)} aria-current={on ? 'page' : undefined} className={cx('flex h-full flex-1 flex-col items-center justify-center gap-0.5 rounded-full transition-all duration-300', on ? 'bg-accent-soft text-accent' : 'text-ink-2 active:scale-95')}>
              {it.t === 'home' ? <UseAnimations animation={home} size={26} strokeColor="currentColor" autoplay={on} /> : it.t === 'map' ? <UseAnimations animation={map} size={26} strokeColor="currentColor" autoplay={on} /> : it.i && <it.i size={22} strokeWidth={on ? 2.3 : 1.9} />}
              <span className="text-[10px] font-semibold">{it.l}</span>
            </button>
          )
        })}
      </nav>
      <button onClick={onReport} aria-label="Report incident" className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full bg-alert text-white shadow-[0_12px_28px_-8px_rgba(229,55,42,.75),inset_0_1px_0_rgba(255,255,255,.25)] ring-4 ring-[var(--glass-strong)] transition active:scale-90">
        <Plus size={30} strokeWidth={2.6} />
      </button>
    </div>
  )
}
