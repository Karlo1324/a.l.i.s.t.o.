import { useMemo, useState } from 'react'
import { Activity, ArrowUpRight, ClipboardCheck, MapPin, Radio } from 'lucide-react'
import { cx, timeAgo } from '../lib/format'
import { useStore } from '../store'
import { useAdmin } from './common'
import { IncidentDrawer } from './IncidentDrawer'
import { IncidentPulse } from './IncidentPulse'
import { IncidentFrequency } from './IncidentFrequency'
import { OperationsBoard } from './OfficialOverview'
import { BroadcastForm } from './BroadcastForm'


const panel = 'staff-tilt-card rounded-[26px] border border-line bg-surface dark:border-[#36343e] dark:bg-[#201f26]'


export function Overview() {
  const ctx = useAdmin()
  const { incidents, audit, officialFeedState } = useStore()

  const [selected, setSelected] = useState<string | null>(null)


  const open = useMemo(() => incidents.filter(i => i.status !== 'resolved' && i.status !== 'rejected'), [incidents])
  const reviewQueue = open.filter(i => i.status === 'pending' || i.status === 'review')
    .sort((a, b) => Number(!!b.danger) - Number(!!a.danger) || b.createdAt.getTime() - a.createdAt.getTime())
  const waiting = reviewQueue.length
  const assigned = open.filter(i => i.status === 'assigned' || i.status === 'progress').length

  const stages = [
    { label: 'Verification', count: waiting, color: '#e92f79' },
    { label: 'Dispatch ready', count: open.length - waiting - assigned, color: '#7363ff' },
    { label: 'In response', count: assigned, color: '#2688ff' },
  ]

  const share = (count: number) => open.length ? count / open.length * 100 : 0
  const verificationStop = share(waiting)
  const responseStart = open.length ? 100 - share(assigned) : 0


  return <div className="space-y-5">
    <OperationsBoard reports={open} onOpenReport={setSelected} />

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_255px]">
      <section className={cx(panel, 'grid overflow-hidden md:grid-cols-[200px_minmax(0,1fr)]')} aria-label="Incident summary and frequency">
        <div className="border-b border-line bg-[#edf5f4] p-4 md:border-r md:border-b-0 dark:bg-[#252e31]">
          <h2 className="mb-4 text-lg font-medium">Summary</h2>
          <ul className="space-y-2">{stages.map(stage => <li key={stage.label} className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-sm" style={{ background: `color-mix(in srgb, ${stage.color} 10%, var(--surface))`, borderColor: `color-mix(in srgb, ${stage.color} 18%, var(--line))` }}>
            <span className="size-2 shrink-0 rounded-full" style={{ background: stage.color }} aria-hidden="true" /><span className="min-w-0 flex-1 leading-snug">{stage.label}</span><span className="grid min-w-6 shrink-0 place-items-center rounded-full px-1.5 py-1 text-xs font-semibold tabular-nums" style={{ background: `color-mix(in srgb, ${stage.color} 20%, var(--surface))` }}>{stage.count}</span>
          </li>)}</ul>
          <p className="mt-4 flex items-center gap-2 text-xs text-ink-3"><Radio size={14} /> {officialFeedState === 'loading' ? 'Refreshing reports' : officialFeedState === 'error' ? 'Report feed unavailable' : 'Staff report feed'}</p>
        </div>
        <IncidentFrequency reports={incidents} />
      </section>
      <section className="staff-tilt-card flex flex-col justify-between gap-5 rounded-[26px] border border-line bg-[#f6e9c7] p-5 text-[#2d2619] dark:bg-[#392f22] dark:text-[#fceac4]">
        <div>
          <div className="flex items-center justify-between"><h2 className="text-lg font-medium">Verification</h2><ClipboardCheck size={20} aria-hidden="true" /></div>
          <p className="mt-2 text-sm font-medium">{waiting} awaiting review</p>
          {waiting > 0 ? <ul className="mt-3 divide-y divide-current/15 border-y border-current/15">
            {reviewQueue.slice(0, 3).map(report => <li key={report.id}><button type="button" onClick={() => ctx.go('verify', report.id)} className="group flex w-full items-center gap-2 rounded-md py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold group-hover:underline" title={report.title}>{report.title}</span><span className="mt-1 block text-xs opacity-80">{report.status === 'review' ? 'Under review' : 'Pending'} · {timeAgo(report.createdAt)}</span></span>
              <ArrowUpRight size={14} className="shrink-0" aria-hidden="true" />
            </button></li>)}
          </ul> : <p className="mt-3 text-sm opacity-80">{officialFeedState === 'loading' ? 'Loading reports…' : officialFeedState === 'error' ? 'Could not load reports.' : 'New reports will appear here.'}</p>}
        </div>
        <button type="button" onClick={() => ctx.go('verify')} className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#28241b] px-4 py-3 text-left text-sm font-semibold text-[#fff5de] hover:bg-[#3c3324] dark:bg-[#f6e9c7] dark:text-[#2d2619] dark:hover:bg-[#fff1cd]"><span>Open verification queue</span><ArrowUpRight size={17} aria-hidden="true" /></button>
      </section>
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      <section className={cx(panel, 'p-5')}><h2 className="mb-4 text-lg font-medium">Status mix</h2>
        <div className="mx-auto grid size-24 place-items-center rounded-full" style={{ background: open.length ? `conic-gradient(${stages[0].color} 0 ${verificationStop}%, ${stages[1].color} ${verificationStop}% ${responseStart}%, ${stages[2].color} ${responseStart}% 100%)` : 'var(--color-surface-3)' }}>
          <div className="grid size-[72px] place-content-center rounded-full bg-surface text-center dark:bg-[#201f26]"><strong className="text-xl tabular-nums">{open.length}</strong><span className="text-[11px] text-ink-3">Open</span></div>
        </div>
        <ul className="mt-4 space-y-1.5 text-xs text-ink-2">{stages.map(stage => <li key={stage.label} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: stage.color }} /><span className="flex-1">{stage.label}</span><strong className="tabular-nums">{Math.round(share(stage.count))}%</strong></li>)}</ul>
      </section>
      <section className={cx(panel, 'p-5')}><h2 className="mb-4 text-lg font-medium">Workspace</h2><div className="space-y-2">{([{ label: 'Monitoring map', icon: MapPin, page: 'monitor' }, { label: 'Activity & audit', icon: Activity, page: 'activity' }] as const).map(item => <button key={item.page} onClick={() => ctx.go(item.page)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-left text-sm hover:border-accent dark:bg-[#292832]"><item.icon size={16} className="text-accent" /><span className="flex-1">{item.label}</span><ArrowUpRight size={14} /></button>)}</div><p className="mt-3 text-xs text-ink-3">{audit.length} recorded actions</p></section>
    </div>
    {ctx.role === 'official' && <IncidentPulse reports={open} onSelect={setSelected} onOpenMap={() => ctx.go('monitor')} />}
    {ctx.role === 'official' && <BroadcastForm />}
    <IncidentDrawer incident={incidents.find(i => i.id === selected)} onClose={() => setSelected(null)} />
  </div>
}
