import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowUpRight } from 'lucide-react'
import { StatusPill } from '../components/ui'
import type { Incident } from '../data/records'

const Scene = lazy(() => import('./IncidentPulseScene').catch(() => ({
  default: () => <p role="status" className="grid h-full place-items-center px-4 text-center text-sm text-slate-300">Could not load the 3D map. Use the report list or open the monitoring map.</p>,
})))
const pinLimit = 40

function severity(item: Incident) {
  return item.priority === 'critical' ? 0 : item.status === 'pending' || item.status === 'review' ? 1 : 2
}

export function IncidentPulse({ reports, onSelect, onOpenMap }: {
  reports: readonly Incident[]
  onSelect: (id: string) => void
  onOpenMap: () => void
}) {
  const preview = useRef<HTMLDivElement>(null)
  const [show, setShow] = useState(false)
  const ordered = useMemo(() => [...reports].sort((a, b) => severity(a) - severity(b) || b.createdAt.getTime() - a.createdAt.getTime()), [reports])
  const pins = useMemo(() => ordered.filter(item => Math.abs(item.lat) <= 90 && Math.abs(item.lng) <= 180 && (item.lat !== 0 || item.lng !== 0)).slice(0, pinLimit), [ordered])

  useEffect(() => {
    const node = preview.current
    if (!node || show || !pins.length) return
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setShow(true) }, { rootMargin: '120px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [show, pins.length])

  return <section className="overflow-hidden rounded-[26px] border border-line bg-surface" aria-labelledby="incident-pulse-title">
    <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div><h2 id="incident-pulse-title" className="flex items-center gap-2 text-lg font-medium"><Activity size={18} className="text-accent" /> Incident Pulse</h2>
        <p className="mt-1 text-xs text-ink-3">Relative report locations · not a street map</p></div>
      <button onClick={onOpenMap} className="flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-2 text-sm hover:border-accent">View map <ArrowUpRight size={15} /></button>
    </header>
    <div className="grid border-t border-line md:grid-cols-[minmax(0,1fr)_minmax(240px,0.48fr)]">
      <div className="min-w-0 bg-[#151b2d] text-white">
        <div ref={preview} className="h-60 sm:h-72">
          {pins.length ? show && <Suspense fallback={<p role="status" className="grid h-full place-items-center text-sm text-slate-300">Loading 3D map…</p>}><Scene reports={pins} onSelect={onSelect} /></Suspense>
            : <p className="grid h-full place-items-center text-sm text-slate-300">No open reports with map coordinates.</p>}
        </div>
        <ul aria-label="Pin legend" className="flex flex-wrap gap-x-4 gap-y-2 px-5 pb-4 text-xs text-slate-200">
          <li><span aria-hidden="true" className="mr-1 text-[#ff5789]">●</span> Critical</li>
          <li><span aria-hidden="true" className="mr-1 text-[#f9c775]">●</span> Awaiting verification</li>
          <li><span aria-hidden="true" className="mr-1 text-[#7199ff]">●</span> Other open reports</li>
        </ul>
      </div>
      <div className="min-w-0 p-4">
        <h3 className="text-sm font-semibold">Open reports <span className="ml-1 font-normal text-ink-3">{ordered.length}</span></h3>
        {pins.length < ordered.length && <p className="mt-1 text-xs text-ink-3">{pins.length} shown on the 3D map</p>}
        {ordered.length ? <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">{ordered.map(item => <li key={item.id}><button onClick={() => onSelect(item.id)} className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent"><span className="min-w-0"><span className="block truncate font-medium">{item.title}</span>{item.priority === 'critical' && <span className="text-xs font-medium text-danger">Critical</span>}</span><StatusPill status={item.status} size="sm" /></button></li>)}</ul>
          : <p className="mt-2 text-sm text-ink-2">New reports will appear here.</p>}
      </div>
    </div>
  </section>
}
