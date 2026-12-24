import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Incident } from '../data/records'
import { cx } from '../lib/format'
import { bucketIncidents, frequencyStages, reportDay } from '../lib/incidentFrequency'

const periods = [7, 30, 90] as const
const stages = {
  review: { label: 'Awaiting review', color: '#ad81cf' },
  active: { label: 'Active', color: '#56878a' },
  resolved: { label: 'Resolved', color: '#75a584' },
  rejected: { label: 'Rejected', color: '#8a8896' },
}
const formatDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const formatCount = new Intl.NumberFormat()

export function IncidentFrequency({ reports }: { reports: readonly Incident[] }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>(30)
  const [group, setGroup] = useState<1 | 7>(7)
  const [view, setView] = useState<'line' | 'bars'>('line')
  const [position, setPosition] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const [seen, setSeen] = useState(false)
  const [today] = useState(() => reportDay(new Date()))
  const plot = useRef<HTMLDivElement>(null)
  const buckets = useMemo(() => bucketIncidents(reports, today, period, group), [reports, today, period, group])
  const last = buckets.length - 1
  const current = Math.min(hover ?? position ?? last, last)
  const inspected = (hover !== null || focused) ? current : null
  const bucket = inspected === null ? null : buckets[inspected]
  const total = buckets.reduce((sum, item) => sum + item.total, 0)
  const top = Math.max(4, Math.ceil(Math.max(...buckets.map(item => item.total)) / 4) * 4)
  const highestCritical = Math.max(1, ...buckets.map(item => item.critical))
  const x = (index: number) => (index + .5) / buckets.length * 100
  const y = (value: number) => 100 - value / top * 100
  const points = (value: (item: (typeof buckets)[number]) => number) => buckets.map((item, index) => `${x(index)},${y(value(item))}`).join(' ')
  const dateRange = (item: (typeof buckets)[number]) => item.start === item.end ? formatDay.format(item.start) : `${formatDay.format(item.start)} – ${formatDay.format(item.end)}`
  const clearInspection = () => { setPosition(null); setHover(null) }

  useEffect(() => {
    if (seen) return
    const element = plot.current
    if (!element || typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setSeen(true); observer.disconnect() }
    }, { threshold: .2 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [seen])

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    if (!width) return current
    return Math.max(0, Math.min(last, Math.floor((event.clientX - left) / width * buckets.length)))
  }
  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? current - 1
      : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? current + 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    setHover(null)
    setPosition(Math.max(0, Math.min(last, next)))
  }

  return <div className="min-w-0 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-bold">Incident frequency</h2><p className="mt-1 text-xs text-ink-2"><strong className="text-ink tabular-nums">{formatCount.format(total)}</strong> reports in the last {period} days</p></div>
      <div className="flex flex-wrap gap-2">
        <Controls label="Chart view" value={view} options={[['line', 'Trend'], ['bars', 'By status']]} onChange={setView} />
        <Controls label="Group reports" value={group} options={[[1, 'Day'], [7, 'Week']]} onChange={value => { setGroup(value); clearInspection() }} />
      </div>
    </div>
    <div className="mt-3"><Controls label="Report date range" value={period} options={periods.map(value => [value, `${value} days`] as const)} onChange={value => { setPeriod(value); clearInspection() }} /></div>

    <div className="mt-4 grid grid-cols-[2.2rem_minmax(0,1fr)] gap-x-1">
      <div className="relative h-36 text-right text-[10px] text-ink-3 tabular-nums sm:h-44" aria-hidden="true">
        {[4, 3, 2, 1, 0].map(step => <span key={step} className="absolute right-1 -translate-y-1/2" style={{ top: `${100 - step * 25}%` }}>{formatCount.format(step * top / 4)}</span>)}
      </div>
      <div ref={plot} role="slider" tabIndex={0} aria-label={last ? 'Inspect report counts by date' : 'Inspect report counts'} aria-valuemin={0} aria-valuemax={last} aria-valuenow={current}
        aria-valuetext={`${dateRange(buckets[current])}: ${buckets[current].total} reports. ${frequencyStages.map(key => `${stages[key].label}: ${buckets[current].counts[key]}`).join(', ')}. Currently critical: ${buckets[current].critical}.`}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={handleKeys}
        onPointerMove={event => { if (event.pointerType !== 'touch') setHover(pick(event)) }} onPointerLeave={() => setHover(null)}
        onPointerDown={event => { setPosition(pick(event)); event.currentTarget.focus({ preventScroll: true }) }}
        className="relative h-36 touch-pan-y rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-44">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {[0, 25, 50, 75, 100].map(step => <span key={step} className="absolute inset-x-0 border-t border-line-2" style={{ top: `${step}%` }} />)}
          {inspected !== null && <span className="absolute inset-y-0 rounded-sm bg-accent-soft" style={{ left: `${inspected / buckets.length * 100}%`, width: `${100 / buckets.length}%` }} />}
          {view === 'line' ? <><svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            <polyline points={points(item => item.total)} fill="none" stroke="var(--blue)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <polyline points={points(item => item.counts.review)} fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          {(inspected !== null || last === 0) && <span className="absolute size-2 -translate-1/2 rounded-full bg-blue ring-1 ring-surface" style={{ left: `${x(current)}%`, top: `${y(buckets[current].total)}%` }} />}</> : <div className="absolute inset-0 flex" data-incident-chart-ready={seen}>
            {buckets.map((item, index) => <div key={index} className="flex min-w-0 flex-1 items-end justify-center">
              <div className={cx('incident-chart-stack flex w-[78%] max-w-11 flex-col-reverse overflow-hidden rounded-t-sm', inspected === index && item.total > 0 && 'ring-1 ring-ink ring-offset-1 ring-offset-surface')} style={{ '--stack-height': `${item.total / top * 100}%`, '--stack-delay': `${Math.min(index, 20) * 9}ms` } as React.CSSProperties}>
                {frequencyStages.map(key => item.counts[key] > 0 && <span key={key} style={{ flexGrow: item.counts[key], background: inspected === null || inspected === index ? stages[key].color : `color-mix(in srgb, ${stages[key].color} 50%, var(--surface))` }} />)}
              </div>
            </div>)}
          </div>}
        </div>
        {bucket && inspected !== null && <div aria-hidden="true" className="incident-chart-tooltip pointer-events-none absolute top-1 z-10 w-40 max-w-full rounded-xl border border-line-2 bg-surface p-2.5 text-xs shadow-float" style={{ left: `clamp(0px, ${x(inspected) > 55 ? `calc(${x(inspected)}% - 10.5rem)` : `calc(${x(inspected)}% + .5rem)`}, calc(100% - 10rem))` }}>
          <div className="flex items-center justify-between gap-1 border-b border-line pb-1.5"><span className="text-[11px] text-ink-2">{dateRange(bucket)}</span><strong className="tabular-nums">{formatCount.format(bucket.total)}</strong></div>
          {frequencyStages.map(key => <div key={key} className="mt-1 flex items-center gap-1.5"><Dot color={stages[key].color} /><span className="flex-1 text-ink-2">{stages[key].label}</span><span className="tabular-nums">{formatCount.format(bucket.counts[key])}</span></div>)}
          <div className="mt-1.5 flex justify-between gap-1 border-t border-line pt-1.5 text-danger"><span>Currently critical</span><span className="tabular-nums">{formatCount.format(bucket.critical)}</span></div>
        </div>}
      </div>
      {view === 'bars' && <><span aria-hidden="true" /><div className="flex h-5" aria-hidden="true">{buckets.map((item, index) => <div key={index} className="flex flex-1 justify-center pt-0.5"><span className="w-[78%] max-w-11 rounded-b-sm bg-danger/65" style={{ height: `${item.critical / highestCritical * 100}%` }} /></div>)}</div></>}
      <span aria-hidden="true" /><div className="mt-2 flex justify-between gap-2 text-[10px] text-ink-2" aria-hidden="true"><span>{formatDay.format(buckets[0].start)}</span><span>{formatDay.format(buckets[last].end)}</span></div>
    </div>
    <ul aria-label="Chart legend" className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
      {view === 'bars' ? <>{frequencyStages.map(key => <li key={key} className="inline-flex items-center gap-1.5"><Dot color={stages[key].color} />{stages[key].label}</li>)}<li className="inline-flex items-center gap-1.5"><Dot color="var(--danger)" />Currently critical (below baseline)</li></> : <><li className="inline-flex items-center gap-1.5"><Dot color="var(--blue)" />All reports</li><li className="inline-flex items-center gap-1.5"><Dot color={stages.review.color} />Awaiting review</li></>}
    </ul>
  </div>
}

function Dot({ color }: { color: string }) {
  return <span className="size-1.5 shrink-0 rounded-full" aria-hidden="true" style={{ background: color }} />
}

function Controls<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-full border border-line bg-surface-2 p-1">
    {options.map(([option, text]) => <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)} className={cx('rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent', option === value ? 'border-line bg-surface text-accent shadow-sm' : 'border-transparent text-ink-2 hover:bg-surface/50 hover:text-ink')}>{text}</button>)}
  </div>
}
