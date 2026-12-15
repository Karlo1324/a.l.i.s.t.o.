import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ArrowUpRight, Check, ClipboardCheck, MapPin, Radio } from 'lucide-react'
import { MapView } from '../components/Map'
import { Button, CategoryIcon, PriorityPill, StatusPill } from '../components/ui'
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
      <div><p className="ops-eyebrow"><Radio size={13} /> BARANGAY OPERATIONS</p><h1>Incident command</h1><p className="mt-2 text-sm text-ink-2">A clear picture of your area. A focused response to every report.</p></div>
      <Button variant="secondary" icon={ArrowUpRight} onClick={() => go('monitor')}>Open monitoring</Button>
    </header>
    <div className="ops-metrics">
      {[{ label: 'Open incidents', value: reports.length, note: 'Across your reporting area', page: 'incidents' as const }, { label: 'Awaiting review', value: reviewCount, note: 'Pending human verification', page: 'verify' as const }, { label: 'Critical priority', value: criticalCount, note: 'Flagged for urgent attention', page: 'incidents' as const }].map((metric, index) => <button type="button" key={metric.label} onClick={() => go(metric.page)} className="ops-metric"><span className="ops-eyebrow">{metric.label}<ArrowUpRight size={16} /></span><strong className={index === 2 && metric.value ? 'text-danger' : ''}>{metric.value.toString().padStart(2, '0')}</strong><span className="text-xs text-ink-2">{metric.note}</span></button>)}
    </div>
    <div className="ops-command-grid">
    <section className="ops-map-panel" aria-label="Area overview">
      <div className="ops-broadcast-actions"><BroadcastForm /></div>
      <div className="ops-map-caption"><div><span className="ops-eyebrow">SITUATIONAL AWARENESS</span><h2>Area overview</h2></div><span className="text-xs text-ink-2">{markers.length} located</span></div>
      <button type="button" onClick={() => go('monitor')} className="ops-map-explore inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-xs font-medium text-ink shadow-float">Explore map <ArrowUpRight size={14} /></button>
    </section>

    <section aria-label="Incident analytics" className="ops-map-analytics"><IncidentFrequency reports={allReports} /></section>

    <section aria-label="Selected incident"
          onClick={event => {
            if (!selected || !(event.target instanceof Element) || event.target.closest('button')) return
            if (window.getSelection()?.isCollapsed === false) return
            onOpenReport(selected.id)
          }}
          className={cx('ops-selected-panel flex min-w-0 flex-col rounded-[28px] border border-line-2 bg-surface p-5 text-ink', selected && 'cursor-pointer hover:border-accent/40')}>
      {selected ? <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2"><span className="h-3 w-1 rounded-full bg-accent" aria-hidden="true" />Selected incident</span><span className="ops-selected-status"><StatusPill status={selected.status} size="sm" /></span></div>
        <div className={cx('relative w-full', selected.photos[0] ? 'h-48' : 'h-24')}>
          <EvidencePhoto src={selected.photos[0]} alt={`Evidence photo for ${selected.title}`} fit="cover" className={cx('absolute inset-0 rounded-2xl', selected.photos[0] ? 'border-black/25 bg-[#141414] shadow-inner [&_div]:text-slate-300' : 'bg-surface/60')} />
        </div>
        <h2 className="mt-4 break-words text-xl leading-tight font-semibold tracking-tight">{selected.title}</h2>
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

    <section aria-labelledby="operations-queue-title" className="ops-queue-panel min-w-0 overflow-hidden rounded-[28px] border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 id="operations-queue-title" className="text-base font-semibold">Report queue <span className="ml-1.5 inline-flex rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-2 tabular-nums">{queue.length} open</span></h2>
        <select aria-label="Sort report queue" value={sort} onChange={event => setSort(event.target.value)} className="rounded-lg border border-line-2 bg-surface-2 px-2 py-1.5 text-xs"><option value="priority">Priority first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
      </div>
      {queue.length ? <ul className="staff-report-queue grid max-h-80 content-start gap-2 overflow-y-auto p-3">{queue.map(item => {
        const active = item.id === selected?.id
        return <li className="min-w-0" key={item.id}><button type="button" aria-pressed={active} onClick={() => select(item.id)} className={cx('flex min-h-16 w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent', active ? 'border-accent/30 bg-accent-soft text-ink' : 'border-transparent hover:bg-surface-2')}>
          {item.photos[0] ? <EvidencePhoto src={item.photos[0]} thumbnail className="size-10 rounded-md" /> : <span className="shrink-0"><CategoryIcon category={item.category} size={40} /></span>}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm leading-tight font-semibold">{item.title}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs leading-snug text-ink-2">
              <span className="inline-flex items-center gap-1"><span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUSES[item.status].color }} aria-hidden="true" />{STATUSES[item.status].label}</span>
              <span aria-hidden="true">·</span><span>{timeAgo(item.createdAt)}</span>
              {item.priority === 'critical' && <span className="font-semibold text-danger">Critical</span>}
            </span>
          </span>
          {active && <Check size={14} aria-hidden="true" className="shrink-0 text-accent" />}
        </button></li>
      })}</ul> : <p className="px-4 py-4 text-sm text-ink-2">New reports will appear here.</p>}
    </section>
    </div>
  </div>
}
