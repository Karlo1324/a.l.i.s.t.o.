import { useEffect, useState } from 'react'
import { ArrowUpRight, Building, ChevronRight, Moon, Sun } from 'lucide-react'
import { LogoMark } from './components/ui'
import { Segmented } from './resident/ResidentControls'
import { ResidentApp, type ResidentJump } from './resident/ResidentApp'
import { AdminApp } from './admin/AdminApp'
import { StoreProvider, useStore } from './store'
import { Landing } from './Landing'
import { cx } from './lib/format'

type View = 'home' | 'resident' | 'admin'

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function useHashView(): [View, (v: View) => void] {
  const read = (): View => (location.hash === '#resident' ? 'resident' : location.hash === '#admin' ? 'admin' : 'home')
  const [v, setV] = useState<View>(read)
  useEffect(() => {
    const fn = () => setV(read())
    window.addEventListener('hashchange', fn)
    return () => window.removeEventListener('hashchange', fn)
  }, [])
  return [v, (nv) => (location.hash = nv === 'home' ? '' : nv)]
}

function Shell() {
  const [view, setView] = useHashView()
  if (view === 'resident') return <ResidentShowcase onHome={() => setView('home')} onAdmin={() => setView('admin')} />
  if (view === 'admin') return <AdminApp onExit={() => setView('home')} onResident={() => setView('resident')} />
  return <Landing onResident={() => setView('resident')} onAdmin={() => setView('admin')} themeToggle={<ThemeToggle />} />
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { dark, setTheme } = useStore()
  return (
    <button onClick={event => setTheme(dark ? 'light' : 'dark', event.currentTarget)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} className={cx('flex items-center justify-center rounded-full bg-surface text-ink-2 transition hover:text-ink', compact ? 'h-9 w-9 shrink-0 border border-[var(--line-2)]' : 'h-10 w-10 shadow-card ring-1 ring-line')}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}

const JUMPS: { group: string; items: { to: ResidentJump; label: string }[] }[] = [
  {
    group: 'Get started',
    items: [
      { to: 'onboarding', label: 'Welcome & onboarding' },
      { to: 'login', label: 'Sign in' },
      { to: 'register', label: 'Create account' },
      { to: 'forgot', label: 'Forgot password' },
    ],
  },
  {
    group: 'App',
    items: [
      { to: 'home', label: 'Home dashboard' },
      { to: 'report', label: 'Report an incident' },
      { to: 'map', label: 'Incident map' },
      { to: 'reports', label: 'My reports' },
      { to: 'reportDetail', label: 'Status tracking' },
      { to: 'notifications', label: 'Notifications' },
      { to: 'profile', label: 'Profile & settings' },
    ],
  },
]

function ResidentShowcase({ onHome, onAdmin }: { onHome: () => void; onAdmin: () => void }) {
  const { theme, setTheme } = useStore()
  const [wide, setWide] = useState(() => window.innerWidth >= 900 && window.innerHeight >= 640)
  const [scale, setScale] = useState(1)
  const [jump, setJump] = useState<{ to: ResidentJump; n: number } | undefined>()
  const [active, setActive] = useState<ResidentJump>('onboarding')
  useEffect(() => {
    const fn = () => {
      setWide(window.innerWidth >= 900 && window.innerHeight >= 640)
      setScale(Math.min(1, (window.innerHeight - 48) / 868, (window.innerWidth - 420) / 414))
    }
    fn()
    window.addEventListener('resize', fn)
    return () => window.removeEventListener('resize', fn)
  }, [])

  useEffect(() => {
    if (!wide) window.location.replace(new URL('./resident/', document.baseURI).href)
  }, [wide])

  if (!wide) return <ResidentApp framed={false} jump={jump} />

  return (
    <div className="relative flex h-full overflow-hidden">
      <div className="pointer-events-none absolute top-1/2 left-[62%] h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-royal/10 blur-[120px] dark:bg-royal/20" />
      <aside className="relative z-10 flex w-[340px] shrink-0 flex-col border-r border-line bg-surface/50 px-6 py-6 backdrop-blur-xl">
        <button onClick={onHome} className="flex items-center gap-2.5 text-left">
          <LogoMark size={34} />
          <div>
            <div className="text-[14px] font-bold tracking-[0.1em]">A.L.I.S.T.O.</div>
            <div className="text-[12px] text-ink-3">Resident PWA</div>
          </div>
        </button>
        <h2 className="mt-8 text-[26px] leading-tight font-bold tracking-tight">Resident experience</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-2">Local mobile workspace. Jump to any screen, or tap through the flows inside the device.</p>
        <nav className="no-scrollbar mt-6 flex-1 space-y-5 overflow-y-auto">
          {JUMPS.map((g) => (
            <div key={g.group}>
              <div className="mb-1.5 px-2 text-[11px] font-bold tracking-wider text-ink-3 uppercase">{g.group}</div>
              {g.items.map((it) => (
                <button
                  key={it.to}
                  onClick={() => {
                    setActive(it.to)
                    setJump({ to: it.to, n: Date.now() })
                  }}
                  className={cx('flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[14px] font-medium transition', active === it.to ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}
                >
                  {it.label}
                  <ChevronRight size={15} className="opacity-50" />
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-ink-2">Appearance</span>
            <Segmented size="sm" value={theme} onChange={setTheme} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'Auto' }]} />
          </div>
          <button onClick={onAdmin} className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-left shadow-card ring-1 ring-line transition hover:shadow-float">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal text-white">
              <Building size={18} />
            </span>
            <div className="flex-1">
              <div className="text-[14px] font-semibold">Official Dashboard</div>
              <div className="text-[12px] text-ink-3">Reports you submit appear here</div>
            </div>
            <ArrowUpRight size={16} className="text-ink-3" />
          </button>
        </div>
      </aside>
      <main className="relative flex flex-1 items-center justify-center">
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'center' }}>
          <ResidentApp framed jump={jump} />
        </div>
      </main>
    </div>
  )
}
