import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { ArrowUpRight, ClipboardCheck, MapPin, Radio } from 'lucide-react'
import { MapView } from '../components/Map'
import { Button, CategoryIcon, PriorityPill, StatusPill } from '../components/ui'
import { PRIORITY_KEYS, STATUSES } from '../data/meta'
import type { Incident } from '../data/records'
import { cx, fmtDateTime, timeAgo } from '../lib/format'
import { useAdmin } from './common'
import { EvidencePhoto } from './EvidencePhoto'
import { applyDockMotion, resetDockMotion } from './dockMotion'

const needsReview = (item: Incident) => item.status === 'pending' || item.status === 'review'
const hasLocation = (item: Incident) => Number.isFinite(item.x) && Number.isFinite(item.y) &&
  Math.abs(item.lat) <= 90 && Math.abs(item.lng) <= 180 && (item.lat !== 0 || item.lng !== 0)
const rank = (item: Incident) => item.priority ? PRIORITY_KEYS.indexOf(item.priority) : PRIORITY_KEYS.length


function trackQueueDock(event: PointerEvent<HTMLUListElement>) {
  if (event.pointerType !== 'mouse' || event.buttons) return
  const list = event.currentTarget
  const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-queue-index]') : null
  if (!row || row.parentElement !== list) { resetDockMotion(list); return }
  const index = Number(row.dataset.queueIndex)
  const columns = Math.max(1, getComputedStyle(list).gridTemplateColumns.split(' ').filter(track => track !== '0px').length)
  const nearby: { item: HTMLElement; distance: number }[] = []
  for (let i = Math.max(0, index - columns - 1); i <= Math.min(list.children.length - 1, index + columns + 1); i++) {
    const item = list.children[i]
    if (!(item instanceof HTMLElement)) continue
    const { left, top, width, height } = item.getBoundingClientRect()
    if (!width || !height) continue
    const dx = (event.clientX - left - width / 2) / (width + 8)
    const dy = (event.clientY - top - height / 2) / (height + 8)
    nearby.push({ item, distance: Math.hypot(dx, dy) / 1.6 })
  }
  applyDockMotion(list, nearby, 3, .045)
}

export function OperationsBoard({ reports, onOpenReport }: {
  reports: readonly Incident[]
  onOpenReport: (id: string) => void
}) {
  const { go } = useAdmin()
  const [selectedId, select] = useState<string>()
  const [sort, setSort] = useState('priority')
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

  return <div className="grid gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(230px,0.8fr)] 2xl:grid-cols-[minmax(0,1.55fr)_minmax(260px,0.85fr)_280px]">
    <section className="relative isolate overflow-hidden rounded-[32px] border border-line bg-surface">
      <MapView className="h-[430px] lg:h-[540px]" markers={markers} selectedId={selected?.id} onSelect={select} autoLocate={false}
        focus={anchor && { x: anchor.x, y: anchor.y, key: anchor.id }} clusters>
        <header className="staff-tilt-card absolute top-3 left-3 w-56 max-w-[calc(100%_-_1.5rem)] rounded-[22px] border border-line bg-surface/95 p-4 shadow-float sm:top-5 sm:left-5 sm:w-64 sm:p-5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-2"><Radio size={14} /> Barangay operations</p>
          <h1 className="mt-2 text-2xl leading-none font-semibold tracking-tight sm:text-[34px]">Incident<br />Control Centre</h1>
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3">
            {[['Open', reports.length], ['To review', reviewCount], ['Critical', criticalCount]].map(([label, value]) => <div key={label}><dt className="text-[11px] text-ink-2">{label}</dt><dd className="text-xl font-medium tabular-nums">{value}</dd></div>)}
          </dl>
          <button type="button" onClick={() => go('monitor')} className="mt-4 inline-flex items-center gap-2 rounded-full bg-ink px-3 py-2 text-xs font-medium text-[var(--bg)]">Open full map <ArrowUpRight size={13} /></button>
        </header>
      </MapView>
    </section>

    <section aria-label="Selected incident" className="staff-tilt-card order-3 flex min-w-0 flex-col rounded-[26px] border border-line-2 bg-[#eaf3f3] p-4 text-ink shadow-[inset_0_1px_0_#ffffff99,0_10px_24px_-18px_#17353780] sm:p-5 lg:order-0 dark:bg-[#233033] dark:shadow-[inset_0_1px_0_#ffffff12,0_12px_26px_-16px_#000000aa]">
      {selected ? <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-2"><span className="h-3 w-1 rounded-full bg-[#76ABAE]" aria-hidden="true" />Selected incident</span><StatusPill status={selected.status} size="sm" /></div>
        <div className={cx('relative w-full', selected.photos[0] ? 'min-h-52 grow sm:min-h-56' : 'h-28')}>
          <EvidencePhoto src={selected.photos[0]} alt={`Evidence photo for ${selected.title}`} className={cx('absolute inset-0 rounded-2xl', selected.photos[0] ? 'border-black/25 bg-[#192427] shadow-inner [&_div]:text-slate-300' : 'bg-surface/60')} />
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

    <section aria-labelledby="operations-queue-title" className="min-w-0 rounded-[26px] border border-line-2 bg-surface shadow-card lg:col-span-2 2xl:col-span-1">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 id="operations-queue-title" className="text-base font-semibold">Report queue <span className="ml-1 text-xs font-normal text-ink-3 tabular-nums">{queue.length} open</span></h2>
        <select aria-label="Sort report queue" value={sort} onChange={event => setSort(event.target.value)} className="rounded-lg border border-line-2 bg-surface-2 px-2 py-1.5 text-xs"><option value="priority">Priority first</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
      </div>
      {queue.length ? <ul onPointerMove={trackQueueDock} onPointerLeave={event => resetDockMotion(event.currentTarget)} onPointerCancel={event => resetDockMotion(event.currentTarget)} className="staff-queue-dock m-2 mt-0 grid max-h-64 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] content-start gap-2 overflow-y-auto rounded-[18px] border border-line bg-bg-2/75 p-2 shadow-inner 2xl:max-h-[465px] 2xl:grid-cols-1">{queue.map((item, index) => {
        const active = item.id === selected?.id
        return <li className="min-w-0" key={item.id} data-queue-index={index}><button type="button" aria-pressed={active} onClick={() => select(item.id)} className={cx('staff-tilt-card group flex min-h-[76px] w-full items-center gap-2.5 rounded-xl border border-l-[3px] p-2.5 text-left shadow-card focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-accent', active ? 'border-line-2 border-l-accent bg-surface-3 text-ink' : 'border-line-2 border-l-transparent bg-surface hover:border-line-2 hover:bg-surface-2')}>
          {item.photos[0] ? <EvidencePhoto src={item.photos[0]} thumbnail className="staff-dock-label size-11 rounded-lg" /> : <span className="staff-dock-label shrink-0"><CategoryIcon category={item.category} size={42} /></span>}
          <span className="staff-dock-label min-w-0 flex-1">
            <span className="line-clamp-2 text-sm leading-tight font-semibold">{item.title}</span>
            <span className={cx('mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-snug', active ? 'opacity-85' : 'text-ink-2')}>
              <span className="inline-flex items-center gap-1"><span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUSES[item.status].color }} aria-hidden="true" />{STATUSES[item.status].label}</span>
              <span aria-hidden="true">·</span><span>{timeAgo(item.createdAt)}</span>
              {item.priority === 'critical' && <span className="font-semibold text-danger">Critical</span>}
            </span>
          </span>
          <ArrowUpRight size={14} aria-hidden="true" className={cx('shrink-0', active ? 'opacity-80' : 'text-ink-3 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')} />
        </button></li>
      })}</ul> : <p className="m-2 mt-0 rounded-[18px] border border-line bg-bg-2/75 p-3 text-sm text-ink-2">New reports will appear here.</p>}
    </section>
  </div>
}
