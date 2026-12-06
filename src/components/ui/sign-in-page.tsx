import { lazy, Suspense, useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useStore } from '../../store'

function UnavailableScene({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady() }, [onReady])
  return null
}

const IncidentLoop = lazy<ComponentType<{ dark: boolean; onReady: () => void }>>(() => import('./sign-in-incident-loop').catch(() => ({ default: UnavailableScene })))

export function LoginPage({ children, onBack, backLabel = 'Back', actions }: {
  children: ReactNode
  onBack: () => void
  backLabel?: string
  actions?: ReactNode
}) {
  const { dark } = useStore()
  const [sceneReady, setSceneReady] = useState(false)
  const revealScene = useCallback(() => setSceneReady(true), [])
  return (
    <div className="staff-workspace @container/sign-in relative flex min-h-full flex-col bg-bg">
      <header className="pointer-events-none z-10 flex items-center justify-between gap-4 px-4 py-3 sm:px-6 @4xl/sign-in:absolute @4xl/sign-in:inset-x-0 @4xl/sign-in:top-0 @4xl/sign-in:px-6 @4xl/sign-in:py-5">
        <button type="button" onClick={onBack} className="pointer-events-auto flex h-9 items-center gap-2 rounded-full border border-line-2 bg-surface px-3 text-sm font-medium text-ink-2 hover:bg-surface-2 dark:@4xl/sign-in:border-white/20 dark:@4xl/sign-in:bg-slate-950/50 dark:@4xl/sign-in:text-white dark:@4xl/sign-in:hover:bg-slate-950/80">
          <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
        </button>
        {actions && <div className="pointer-events-auto">{actions}</div>}
      </header>
      <div className="flex flex-1 flex-col @4xl/sign-in:grid @4xl/sign-in:grid-cols-2">
        <aside className="relative hidden min-h-[32rem] overflow-hidden bg-gradient-to-br from-slate-100 via-blue-100 to-slate-200 dark:from-slate-950 dark:via-blue-950 dark:to-slate-900 @4xl/sign-in:flex @4xl/sign-in:items-end">
          <div className="absolute inset-0" aria-hidden="true">
            <Suspense fallback={null}><IncidentLoop dark={dark} onReady={revealScene} /></Suspense>
            <div className={`pointer-events-none absolute inset-0 grid place-items-center bg-linear-to-br from-slate-100 via-blue-100 to-slate-200 dark:from-slate-950 dark:via-blue-950 dark:to-slate-900 motion-safe:transition-opacity motion-safe:duration-300 ${sceneReady ? 'opacity-0' : 'opacity-100'}`}>
              {!sceneReady && <div className="mb-16 grid w-3/5 max-w-sm grid-cols-3 gap-3 rounded-2xl border border-blue-200/80 bg-white/40 p-4 dark:border-sky-900/60 dark:bg-slate-950/30 motion-safe:animate-pulse">
                {Array.from({ length: 9 }, (_, i) => <div key={i} className="aspect-[1.45] rounded-lg bg-blue-200/70 dark:bg-blue-800/40" />)}
              </div>}
            </div>
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-100 via-transparent to-transparent dark:from-slate-950" />
          <div className="relative p-8 text-slate-900 dark:text-white xl:p-12">
            <p className="text-xs font-bold tracking-widest text-blue-800 dark:text-sky-300">A.L.I.S.T.O.</p>
            <p className="mt-3 max-w-lg text-3xl font-bold tracking-tight">From incident report to coordinated response.</p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-700 dark:text-slate-300">Pinpoint local incidents and give residents, officials, and responders a shared view of what’s happening.</p>
          </div>
        </aside>
        <div className="grid flex-1 grid-rows-[minmax(1rem,1fr)_auto_minmax(2rem,1fr)] justify-items-center overflow-clip px-4 sm:px-8 @4xl/sign-in:grid-rows-[minmax(5rem,1fr)_auto_minmax(5rem,1fr)]">

          <div className="sign-in-card-rise relative row-start-2 w-full max-w-md"
            onPointerMove={event => {
              if (event.pointerType !== 'mouse') return
              const card = event.currentTarget
              const { left, top, width, height } = card.getBoundingClientRect()
              const x = Math.max(-1, Math.min(1, (event.clientX - left) / width * 2 - 1))
              const y = Math.max(-1, Math.min(1, (event.clientY - top) / height * 2 - 1))
              card.style.setProperty('--tilt-x', `${-y * 2}deg`)
              card.style.setProperty('--tilt-y', `${x * 2}deg`)
            }}
            onPointerLeave={event => {
              event.currentTarget.style.removeProperty('--tilt-x')
              event.currentTarget.style.removeProperty('--tilt-y')
            }}>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[calc(100%-1rem)] h-screen border-x border-line bg-surface" />
            <div className="relative origin-bottom rounded-t-2xl border-x border-t border-line bg-surface p-5 sm:p-7 motion-safe:transition-transform motion-safe:duration-200 motion-safe:[transform:perspective(1000px)_rotateX(var(--tilt-x,0deg))_rotateY(var(--tilt-y,0deg))] focus-within:[--tilt-x:0deg] focus-within:[--tilt-y:0deg]">
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
