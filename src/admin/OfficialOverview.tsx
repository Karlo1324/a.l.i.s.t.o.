import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, Check, ChevronDown, ClipboardCheck, MapPin, Radio } from 'lucide-react'
import { MapView } from '../components/Map'
import { Button, CategoryIcon, IncidentBadge, PriorityPill, StatusPill } from '../components/ui'
import { PRIORITY_KEYS, STATUSES } from '../data/meta'
import type { Incident } from '../data/records'
import { cx, fmtDateTime, timeAgo } from '../lib/format'
import { useAdmin } from './common'
import { EvidencePhoto } from './EvidencePhoto'
import { BroadcastForm } from './BroadcastForm'
import { IncidentFrequency } from './IncidentFrequency'
import './operations.css'


const needsReview = (item: Incident) => item.status === 'pending' || item.status === 'review'
const hasLocation = (item: Incident) => Number.isFinite(item.x) && Number.isFinite(item.y) &&
  Math.abs(item.lat) <= 90 && Math.abs(item.lng) <= 180 && (item.lat !== 0 || item.lng !== 0)
const rank = (item: Incident) => item.priority ? PRIORITY_KEYS.indexOf(item.priority) : PRIORITY_KEYS.length



export function OperationsBoard({ reports, allReports, onOpenReport }: {
  reports: readonly Incident[]
  allReports: readonly Incident[]
  onOpenReport: (id: string) => void
}) {
  const { go } = useAdmin()
  const [selectedId, select] = useState<string>()
  const [sort, setSort] = useState('newest')

  const reportOpenTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(reportOpenTimer.current), [])

  const openReportWithPress = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    window.clearTimeout(reportOpenTimer.current)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !event.currentTarget.animate) {
      onOpenReport(id)
      return
    }
    event.currentTarget.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(.96, .91)', offset: .32 },
      { transform: 'scale(1.035, 1.01)', offset: .66 },
      { transform: 'scale(1)' },
    ], { duration: 220, easing: 'ease-out' })
    reportOpenTimer.current = window.setTimeout(() => onOpenReport(id), 110)
  }
  const queue = useMemo(() => [...reports].sort((a, b) => {
    const newest = b.createdAt.getTime() - a.createdAt.getTime()
    return sort === 'priority' ? rank(a) - rank(b) || newest : sort === 'oldest' ? -newest : newest
  }), [reports, sort])
  const selected = queue.find(item => item.id === selectedId) ?? queue[0]
  const markers = useMemo(() => reports.filter(hasLocation), [reports])
  const anchor = selected && hasLocation(selected) ? selected : markers[0]
  const reviewCount = reports.filter(needsReview).length
  const criticalCount = reports.filter(item => item.priority === 'critical').length

  return <div className="ops-board">
    <div className="ops-background-map" aria-label="Incident map background">
      <MapView className="absolute inset-0" markers={markers} selectedId={selected?.id} onSelect={select} autoLocate={false}
        renderIncidentCard={id => {
          const incident = markers.find(item => item.id === id)
          return incident && <button type="button" className="ops-incident-map-card" onClick={() => onOpenReport(incident.id)}>
            <span className="ops-incident-map-card-top"><span>{incident.title}</span><ArrowUpRight size={16} /></span>
            <span className="ops-incident-map-card-address">{incident.address || 'Address not provided'}</span>
            <span className="ops-incident-map-card-status">{STATUSES[incident.status].label}</span>
          </button>
        }}
        focus={anchor && { x: anchor.x, y: anchor.y, zoom: 0.4, key: anchor.id }} initialZoom={0.4} clusters heatmap controlsClassName="ops-overview-map-controls" />
    </div>
    <header className="ops-heading">
      <p className="ops-eyebrow"><Radio size={16} /> Barangay operations</p>
            <h1>Incident command</h1>
      <Button variant="secondary" icon={ArrowUpRight} onClick={() => go('monitor')}>Open monitoring</Button>
    </header>
    <div className="ops-metrics">
      {[{ label: 'Open incidents', value: reports.length, note: 'Across your reporting area', page: 'incidents' as const }, { label: 'Awaiting review', value: reviewCount, note: 'Pending human verification', page: 'verify' as const }, { label: 'Critical priority', value: criticalCount, note: 'Flagged for urgent attention', page: 'incidents' as const }].map((metric, index) => <button type="button" key={metric.label} onClick={() => go(metric.page)} className="ops-metric"><span className="ops-eyebrow">{metric.label}<ArrowUpRight size={16} /></span><strong className={index === 2 && metric.value ? 'text-danger' : ''}>{metric.value.toString().padStart(2, '0')}</strong><span className="text-xs text-ink-2">{metric.note}</span></button>)}
    </div>
    <div className="ops-command-grid">
    <section className="ops-map-panel" aria-label="Area overview">
      <div className="ops-broadcast-actions"><BroadcastForm /></div>
      <div className="ops-map-caption"><MapPin size={15} />{markers.length} located</div>
      <button type="button" onClick={() => go('monitor')} className="ops-map-explore inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-xs font-medium text-ink shadow-float">Explore map <ArrowUpRight size={14} /></button>
    </section>

    <section aria-label="Incident analytics" className="ops-map-analytics"><IncidentFrequency reports={allReports} /></section>

    <section aria-label="Selected incident"
          onClick={event => {
            if (!selected || !(event.target instanceof Element) || event.target.closest('button')) return
            if (window.getSelection()?.isCollapsed === false) return
            onOpenReport(selected.id)
          }}
          className={cx('ops-selected-panel flex min-w-0 flex-col bg-surface p-5 text-ink', selected && 'cursor-pointer hover:border-accent/40')}>
      {selected ? <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2"><span className="h-3 w-1 rounded-full bg-accent" aria-hidden="true" />Selected incident</span><span className="ops-selected-status"><StatusPill status={selected.status} size="sm" /></span></div>
        <EvidencePhoto src={selected.photos[0]} alt={`Evidence photo for ${selected.title}`} fit="cover"
          className={cx('w-full rounded-2xl', selected.photos[0]
            ? 'h-48 min-h-24 shrink! border-black/25 bg-[#141414]! shadow-inner [&_div]:text-slate-300'
            : 'bg-surface/60 py-1.5 [&>div]:flex-row')} />
        <h2 className="mt-4 break-words text-lg leading-tight font-bold tracking-tight">{selected.title}</h2>
        <p className="mt-2 flex items-start gap-2 text-sm text-ink-2"><MapPin size={16} className="mt-0.5 shrink-0" />{selected.address || 'Address not provided'}</p>
        <p className="mt-1 font-mono text-[11px] break-all text-ink-2">{selected.code}</p>
        <dl className="my-4 grid grid-cols-2 gap-3 border-y border-line-2 py-3 text-xs">
          <div><dt className="mb-1 text-ink-2">Priority</dt><dd><PriorityPill priority={selected.priority} /></dd></div>
          <div className="border-l border-line-2 pl-3"><dt className="mb-1 text-ink-2">Reported</dt><dd className="leading-snug font-medium">{fmtDateTime(selected.createdAt)}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={ArrowUpRight} onClick={event => openReportWithPress(event, selected.id)}>View report</Button>
          {needsReview(selected) && <Button size="sm" icon={ClipboardCheck} onClick={() => go('verify', selected.id)}>Review report</Button>}
          {(selected.status === 'verified' || (selected.status === 'assigned' && selected.acceptanceStatus === 'declined')) && <Button size="sm" onClick={() => go('assign', selected.id)}>Open dispatch</Button>}
        </div>
      </> : <div className="grid min-h-40 flex-1 place-content-center text-center"><p className="font-medium">No active incidents</p><p className="mt-1 text-sm text-ink-2">A report preview will appear here.</p></div>}
    </section>

    <section aria-labelledby="operations-queue-title" className="ops-queue-panel min-w-0 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-1 border-b border-line px-4 py-2 max-sm:px-3">
        <h2 id="operations-queue-title" className="flex items-center gap-2 text-lg font-bold">
          Report queue <span className="ops-count rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums">{queue.length} open</span>
        </h2>
        <div className="relative text-ink-2">
          <select aria-label="Sort report queue" value={sort} onChange={event => setSort(event.target.value)}
            className="h-9 cursor-pointer appearance-none rounded-lg bg-transparent pr-5 text-xs font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
            <option value="priority">Priority first</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-1 -translate-y-1/2" />
        </div>
      </div>
      {queue.length ? <ul className="ops-queue-list min-h-0 overflow-y-auto overscroll-contain">{queue.map(item => {
        const active = item.id === selected?.id
        const status = STATUSES[item.status]

        return <li key={item.id}><button type="button" aria-pressed={active} onClick={() => select(item.id)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
          <span className="relative flex shrink-0">
            {item.photos[0] ? <EvidencePhoto src={item.photos[0]} thumbnail className="size-10 rounded-xl" /> : <CategoryIcon category={item.category} size={40} />}
            {active && <Check size={19} strokeWidth={3} aria-hidden="true" className="ops-check absolute -right-1 -bottom-1 rounded-full border-2 p-0.5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm leading-snug font-semibold wrap-anywhere">{item.title}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-snug text-ink-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: status.color }} />
                {status.label}
              </span>
              {item.priority === 'critical' && <IncidentBadge value="critical" />}
            </span>
          </span>
          <time dateTime={item.createdAt.toISOString()} title={fmtDateTime(item.createdAt)}
            className="mt-0.5 shrink-0 self-start text-xs whitespace-nowrap text-ink-2 tabular-nums">{timeAgo(item.createdAt)}</time>
        </button></li>
      })}</ul> : <p className="px-4 py-4 text-sm text-ink-2">New reports will appear here.</p>}
    </section>
    </div>
  </div>
}
