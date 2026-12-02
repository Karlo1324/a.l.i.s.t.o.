import { useRef, useState } from 'react'
import { ArrowUpRight, Inbox } from 'lucide-react'
import { MapView } from '../components/Map'
import { Button, EmptyState, StatusPill } from '../components/ui'
import { PRIORITIES, PRIORITY_KEYS, type Priority } from '../data/meta'
import { useStore } from '../store'
import { Panel, useAdmin } from './common'
import { BroadcastForm } from './BroadcastForm'
import { IncidentDrawer } from './IncidentDrawer'

function rank(priority?: Priority) {
  return priority ? PRIORITY_KEYS.indexOf(priority) : PRIORITY_KEYS.length
}

export function OfficialOverview() {
  const { incidents, audit } = useStore()
  const { go } = useAdmin()
  const [selectedId, select] = useState<string | null>(null)
  const [detailId, openDetail] = useState<string | null>(null)
  const headlineRef = useRef<HTMLInputElement>(null)
  const queue = incidents.filter(i => i.status !== 'resolved' && i.status !== 'rejected')
  queue.sort((a, b) => rank(a.priority) - rank(b.priority) || a.createdAt.getTime() - b.createdAt.getTime())
  const selected = queue.find(i => i.id === selectedId)
  const metrics = [
    ['Open incidents', queue.length],
    ['Awaiting verification', queue.filter(i => ['pending', 'review'].includes(i.status)).length],
    ['Assigned', queue.filter(i => i.assignee).length],
    ['Resolved', incidents.filter(i => i.status === 'resolved').length],
  ] as const
  return <div className="space-y-6">
    <header className="rounded-3xl bg-surface p-5 text-ink ring-1 ring-line md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Incident overview</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => headlineRef.current?.focus()}>New broadcast</Button>
          <Button onClick={() => go('monitor')}>Open map <ArrowUpRight size={16} /></Button>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-5 sm:grid-cols-4">
        {metrics.map(([label, value]) => <div key={label}><dt className="text-sm text-ink-2">{label}</dt><dd className="mt-2 text-3xl font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
    </header>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
      <Panel title="Action queue" subtitle="Highest priority first">
        {queue.length === 0 && <EmptyState icon={Inbox} title="No open incidents" body="Open reports will appear here." />}
        <div className="max-h-96 space-y-1 overflow-y-auto">{queue.map(i =>
          <button key={i.id} aria-pressed={selectedId === i.id} onClick={() => select(i.id)} className="block w-full rounded-xl border border-transparent p-3 text-left hover:bg-surface-2 aria-pressed:border-accent aria-pressed:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2"><span className="min-w-0 truncate" title={i.code}>{i.code}</span><StatusPill status={i.status} size="sm" /></span>
            <strong className="mt-2 block break-words text-sm">{i.title}</strong>
            <span className={'text-xs ' + (i.priority === 'critical' ? 'font-bold text-danger' : 'text-ink-2')}>{i.priority ? PRIORITIES[i.priority].label : 'Priority pending'}</span>
          </button>)}</div>
      </Panel>
      <Panel title="Incident map" bodyClass="px-2 pb-2">
        <MapView className="h-80 rounded-2xl md:h-96" markers={queue} selectedId={selected?.id} onSelect={select} focus={selected && { x: selected.x, y: selected.y, key: selected.id }} />
        {selected && <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="min-w-0 flex-1"><strong className="break-words">{selected.title}</strong><p className="mt-1 break-words text-sm text-ink-2">{selected.address} · {selected.assigneeName || (selected.assignee ? 'Responder assigned' : 'Unassigned')}</p></div>
          <Button variant="secondary" onClick={() => openDetail(selected.id)}>View report</Button>
        </div>}
      </Panel>
    </div>
    <div className="grid items-start gap-6 xl:grid-cols-2"><BroadcastForm headlineRef={headlineRef} /><Panel title="Workspace activity"><div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-ink-2">{audit.length} recorded actions</p><Button variant="secondary" onClick={() => go('activity')}>View activity</Button></div></Panel></div>
    <IncidentDrawer incident={incidents.find(i => i.id === detailId)} onClose={() => openDetail(null)} />
  </div>
}
