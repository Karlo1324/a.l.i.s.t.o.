import { useMemo, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Flame, Layers, Phone, TrendingUp, Truck, X } from 'lucide-react'
import { MapView } from '../components/Map'
import { IncidentDensity3D } from '../components/IncidentDensity3D'
import { Avatar, Button, CategoryIcon, PriorityPill, StatusPill } from '../components/ui'
import { CATEGORIES, CATEGORY_KEYS, type Category } from '../data/meta'
import { RESPONDERS } from '../data/records'
import { cx, timeAgo } from '../lib/format'
import { useStore } from '../store'
import { useAdmin } from './common'

import { createMockIncidents, MOCK_PLACES, type MockPlace } from '../data/mock'
import './operations.css'

export function Monitoring() {
  const ctx = useAdmin()
  const { incidents: liveIncidents, toast } = useStore()
  const [sample, setSample] = useState(false)
  const [place, setPlace] = useState<MockPlace>('Barangay Binaton')
  const examples = useMemo(() => createMockIncidents(place), [place])
  const incidents = sample ? examples : liveIncidents
  const [panel, setPanel] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 900px)').matches)
  const [win, setWin] = useState<'24h' | '7d' | '30d'>('7d')
  const [cats, setCats] = useState<Category[]>([])
  const [scope, setScope] = useState<'active' | 'all'>('active')
  const [L, setL] = useState({ clusters: true, heat: true, hazard: false, responders: true, facilities: false })
  const [sel, setSel] = useState<string | null>(null)
  const [selR, setSelR] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ x: number; y: number; zoom: number; key: number } | null>(null)

  const hours = { '24h': 24, '7d': 168, '30d': 720 }[win]
  const list = useMemo(
    () =>
      incidents.filter(
        (i) =>
          (Date.now() - i.createdAt.getTime()) / 3600e3 <= hours &&
          (scope === 'all' ? i.status !== 'rejected' : !['resolved', 'rejected'].includes(i.status)) &&
          (cats.length === 0 || cats.includes(i.category)),
      ),
    [incidents, hours, scope, cats],
  )

  const hotspots = useMemo(() => {
    const counts = [...new Set(list.map(i => i.purok).filter(Boolean))].map((p) => {
      const items = list.filter(i => i.purok === p)
      const top = CATEGORY_KEYS.map((k) => ({ k, n: items.filter((i) => i.category === k).length })).sort((a, b) => b.n - a.n)[0]
      const cx = items.reduce((a, b) => a + b.x, 0) / (items.length || 1)
      const cy = items.reduce((a, b) => a + b.y, 0) / (items.length || 1)
      return { p, n: items.length, top: top?.k, x: cx, y: cy }
    })
    return counts.filter((c) => c.n > 0).sort((a, b) => b.n - a.n)
  }, [list])
  const maxHot = Math.max(1, ...hotspots.map((h) => h.n))

  const inc = incidents.find((i) => i.id === sel)
  const resp = RESPONDERS.find((r) => r.id === selR)
  const critical = list.filter((i) => i.priority === 'critical' || i.danger).length
  const deployed = new Set(list.filter((i) => i.assignee && (i.status === 'progress' || (i.status === 'assigned' && i.acceptanceStatus === 'accepted'))).map((i) => i.assignee)).size

  return (
    <div className="monitoring-layout">
      <aside id="monitoring-filters" className={cx('monitoring-rail', !panel && 'is-collapsed')} aria-label="Map operations" inert={!panel}>
        <div className="monitoring-rail-header">
          <div>
            <p className="monitoring-kicker">A.L.I.S.T.O. / OPERATIONS</p>
            <h1>Incident monitor</h1>
            <p className="monitoring-subtitle">{sample ? 'Sample incident preview' : 'Workspace reports'} · {win === '24h' ? 'Last 24 hours' : win === '7d' ? 'Last 7 days' : 'Last 30 days'}</p>
          </div>
          <button type="button" onClick={() => setPanel(false)} aria-label="Collapse operations panel" className="monitoring-icon-button"><ChevronLeft size={18} /></button>
        </div>
        <div className="monitoring-rail-scroll">
          <div className="monitoring-metrics" aria-label="Filtered incident summary">
            <div><span>INCIDENTS</span><strong>{list.length}</strong></div>
            <div><span>CRITICAL</span><strong>{critical}</strong></div>
            <div><span>ON TASK</span><strong>{deployed}</strong></div>
          </div>
          <section className="monitoring-section">
            <div className="monitoring-section-heading"><span>01 / VIEW SETTINGS</span><Layers size={15} /></div>
            <div className="space-y-5 px-5 py-5">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="accent-accent" checked={sample} onChange={e => {
                  setSample(e.target.checked)
                  setSel(null)
                  setSelR(null)
                  setFocus(null)
                }} />
                Preview sample incidents
              </label>
              {sample && <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium">
                <span>Test place</span>
                <select value={place} onChange={e => {
                  setPlace(e.target.value as MockPlace)
                  setFocus(null)
                  setSel(null)
                  setSelR(null)
                }} className="min-w-0 rounded-md border border-line-2 bg-surface p-1.5 text-sm">
                  {Object.keys(MOCK_PLACES).map(name => <option key={name}>{name}</option>)}
                </select>
              </label>}
              <div>
                <label className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium">
                  <span>Time range</span>
                  <select value={win} onChange={e => setWin(e.target.value as typeof win)} className="min-w-0 rounded-md border border-line-2 bg-surface py-1.5 pl-2 text-sm text-ink">
                    <option value="24h">Last 24 hours</option>
                    <option value="7d">Last 7 days</option>
                    <option value="30d">Last 30 days</option>
                  </select>
                </label>
                <label className="mt-2 flex cursor-pointer items-center gap-2 py-1 text-sm">
                  <input type="checkbox" className="size-4 accent-accent" checked={scope === 'all'} onChange={e => setScope(e.target.checked ? 'all' : 'active')} />
                  Include resolved incidents
                </label>
              </div>
              <div>
                <div className="mb-2 text-sm font-semibold text-ink">Map layers</div>
                <div className="space-y-0.5">
                  {([
                    ['clusters', 'Incident clusters', Layers],
                    ['heat', 'Hotspot heatmap', Flame],
                    ['responders', 'Responder units', Truck],
                  ] as const).map(([key, label, Icon]) => (
                    <label key={key} className="flex cursor-pointer items-center gap-2 py-1.5 text-sm hover:bg-surface-2">
                      <Icon size={16} className="text-ink-2" />
                      <span className="flex-1">{label}</span>
                      <input type="checkbox" className="size-4 accent-accent" checked={L[key]} onChange={e => setL({ ...L, [key]: e.target.checked })} />
                    </label>
                  ))}
                </div>
              </div>
              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer text-sm font-semibold">Categories <span className="ml-1 font-normal text-ink-2">{cats.length || 'All'}</span></summary>
                {cats.length > 0 && <button onClick={() => setCats([])} className="mt-2 text-xs font-semibold text-accent">Clear selection</button>}
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {CATEGORY_KEYS.map((k) => {
                    const on = cats.includes(k)
                    const C = CATEGORIES[k]
                    return (
                      <button key={k} aria-pressed={on} onClick={() => setCats(on ? cats.filter((x) => x !== k) : [...cats, k])} className={cx('flex items-center gap-2 rounded-sm border border-line px-2.5 py-1.5 text-xs font-medium transition', on ? 'bg-accent text-accent-ink' : 'bg-surface text-ink-2 hover:bg-surface-2')}>
                        <C.icon size={12} /> {C.short}
                      </button>
                    )
                  })}
                </div>
              </details>
            </div>
          </section>
          <section className="monitoring-section monitoring-hotspots">
            <div className="monitoring-section-heading"><span>02 / HOTSPOTS</span><TrendingUp size={15} /></div>
            <div className="monitoring-hotspot-list">
                    {!hotspots.length && <p className="text-xs text-ink-2">None in the selected period.</p>}
                    {hotspots.map((h, i) => (
                      <button key={h.p} onClick={() => setFocus({ x: h.x, y: h.y, zoom: 2, key: Date.now() })} className="w-full rounded-[12px] p-2 text-left transition hover:bg-surface">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="flex items-center gap-2 font-semibold">
                            <span className="w-4 text-ink-3 tabular">{i + 1}</span>
                            {h.p}
                          </span>
                          <span className="font-semibold tabular">{h.n}</span>
                        </div>
                        <div className="mt-1.5 ml-6 h-1.5 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${(h.n / maxHot) * 100}%`, background: 'var(--ink)' }} />
                        </div>
                        {h.top && <div className="mt-1 ml-6 text-[11px] text-ink-3">Mostly {CATEGORIES[h.top].label.toLowerCase()}</div>}
                      </button>
                    ))}
            </div>
          </section>
          <section className="monitoring-section monitoring-reports">
            <div className="monitoring-section-heading"><span>03 / RECENT REPORTS</span><span>{list.length}</span></div>
            {list.length === 0 ? <p className="text-xs text-ink-2">No incidents match these filters.</p> : (
              <div className="monitoring-report-list">
                {[...list].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 6).map((i) => (
                  <button type="button" key={i.id} className={cx('monitoring-report', sel === i.id && 'is-selected')} onClick={() => {
                    setSel(i.id)
                    setSelR(null)
                    setFocus({ x: i.x, y: i.y, zoom: 2, key: Date.now() })
                    setPanel(false)
                  }}>
                    <span className="monitoring-report-top"><span>{i.code}</span><span>{timeAgo(i.createdAt)}</span></span>
                    <strong>{i.title}</strong>
                    <span className="monitoring-report-bottom"><span>{CATEGORIES[i.category].label}</span><span>{i.status}</span></span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
      <div className="monitoring-map-area">
        <MapView
          key={sample ? place : 'workspace'}
          autoLocate={!sample}
          className="absolute inset-0"
          markers={list.map((i) => ({ id: i.id, x: i.x, y: i.y, category: i.category, status: i.status, pulse: i.danger && ['pending', 'review'].includes(i.status) }))}
          selectedId={sel}
          onSelect={(id) => (setSel(id), setSelR(null))}
          onSelectResponder={(id) => (setSelR(id), setSel(null))}
          highlightResponder={selR}
          clusters={L.clusters}
          heatmap={L.heat}
          hazard={L.hazard}
          landmarks={L.facilities}
          responders={L.responders ? RESPONDERS.filter((r) => r.status !== 'off-duty') : undefined}
          focus={focus ?? (sample ? MOCK_PLACES[place] : null)}
          initialZoom={1}
          controlsClassName="bottom-12 right-4"
        />
        <div className="monitoring-map-top">
          {!panel && <button type="button" aria-expanded={false} aria-controls="monitoring-filters" onClick={() => setPanel(true)} className="monitoring-open-rail"><Layers size={16} /> Operations <ChevronRight size={14} /></button>}
          <div className="monitoring-map-label"><span className="monitoring-signal" /> {sample ? 'SAMPLE VIEW' : 'WORKSPACE MAP'} <span className="monitoring-map-count">{list.length} shown</span></div>
        </div>
        {(inc || resp) && <div className="monitoring-detail-wrap">
        {/* Detail card */}
        {inc && (
          <div key={inc.id} className="monitoring-detail animate-pop overflow-hidden">
            <div className="relative">
              {inc.photos[0] && <img src={inc.photos[0]} alt="" className="h-40 w-full object-cover" />}
              <button onClick={() => setSel(null)} aria-label="Close" className="glass-strong absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full">
                <X size={15} />
              </button>
            </div>
            <div className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={inc.status} size="sm" />
                <PriorityPill priority={inc.priority} size="sm" />
              </div>
              <div className="mt-2 text-[17px] leading-snug font-bold">{inc.title}</div>
              <div className="mt-0.5 text-[12px] text-ink-3">
                {inc.code} · {inc.address} · {timeAgo(inc.createdAt)}
              </div>
              <p className="mt-2 line-clamp-2 text-[13px] text-ink-2">{inc.description}</p>
              {!sample && <Button
                className="mt-4 w-full"
                iconRight={ArrowRight}
                onClick={() => {
                  if (ctx.role === 'admin') ctx.go('incidents', inc.id)
                  else if (inc.status === 'pending' || inc.status === 'review') ctx.go('verify', inc.id)
                  else if (inc.status === 'verified') ctx.go('assign', inc.id)
                  else ctx.go(ctx.user.responderId && inc.assignee === ctx.user.responderId && (inc.status === 'assigned' || inc.status === 'progress') ? 'tasks' : 'incidents', inc.id)
                }}
              >
                {inc.status === 'pending' || inc.status === 'review' ? 'Open verification' : inc.status === 'verified' ? 'Assess & dispatch' : 'Open details'}
              </Button>}
            </div>
          </div>
        )}
        {resp && (
          <div key={resp.id} className="monitoring-detail animate-pop p-4">
            <div className="flex items-center gap-3">
              <Avatar name={resp.name} size={46} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-bold">{resp.name}</div>
                <div className="text-[12px] text-ink-3">{resp.team}</div>
              </div>
              <button onClick={() => setSelR(null)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2">
                <X size={15} />
              </button>
            </div>
            <div className="mt-3 space-y-1.5">
              {incidents
                .filter((i) => i.assignee === resp.id && i.status !== 'resolved')
                .map((i) => (
                  <div key={i.id} className="flex items-center gap-2 rounded-[12px] bg-surface-2 p-2 text-[12px]">
                    <CategoryIcon category={i.category} size={24} />
                    <span className="flex-1 truncate font-medium">{i.title}</span>
                    <StatusPill status={i.status} size="sm" />
                  </div>
                ))}
              {!incidents.some((i) => i.assignee === resp.id && i.status !== 'resolved') && <div className="text-[13px] text-ink-3">No active tasks · {resp.vehicle}</div>}
            </div>
            <Button variant="secondary" className="mt-3 w-full" icon={Phone} onClick={() => toast('Radio communication is not connected')}>
              Contact unit
            </Button>
          </div>
        )}
        </div>}
        <div className="monitoring-map-bottom">
          <div className="monitoring-map-summary">
            <span className="monitoring-kicker">CURRENT VIEW</span>
            <strong>{list.length} incidents <span>/ {critical} critical</span></strong>
            <span className="monitoring-summary-note">{scope === 'all' ? 'Including resolved' : 'Active only'} · {cats.length ? `${cats.length} categories` : 'All categories'}</span>
          </div>
          <div className="monitoring-legend" aria-label="Map legend">
            <span><i className="monitoring-legend-dot" /> Unit available</span>
            <span><i className="monitoring-legend-dot monitoring-legend-task" /> Unit on task</span>
            <span><i className="monitoring-legend-cluster" /> Cluster</span>
            {L.hazard && <span>Flood layer unavailable</span>}
          </div>
          {sample && <div className="monitoring-density"><div>Incident density · 3D</div><div className="monitoring-density-view"><IncidentDensity3D incidents={list} /></div></div>}
        </div>
      </div>
    </div>
  )
}
