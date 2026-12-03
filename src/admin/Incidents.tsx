import { useEffect, useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ClipboardCheck, Copy, Download, Ellipsis, Eye, Inbox, Search, Send, SlidersHorizontal, TriangleExclamationPoint, X } from 'lucide-react'
import { Button, CategoryIcon, Checkbox, EmptyState, IconButton } from '../components/ui'
import { CATEGORIES, CATEGORY_KEYS, PRIORITIES, PRIORITY_KEYS, PUROKS, STATUSES, STATUS_KEYS, type Category, type Priority, type Status } from '../data/meta'
import { cx, fmtDateTime, timeAgo } from '../lib/format'
import { useStore } from '../store'
import { downloadCSV, Menu, useAdmin } from './common'
import { IncidentDrawer } from './IncidentDrawer'
import { EvidencePhoto } from './EvidencePhoto'
import { CreateIncidentDialog, IncidentCreateMenu } from './CreateIncident'
import { applyDockMotion, resetDockMotion } from './dockMotion'

const PAGE_SIZE = 10
const PRI_ORDER: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 }
type SortKey = 'title' | 'createdAt' | 'priority' | 'status' | 'category'
type Sort = { key: SortKey; direction: 1 | -1 }
const defaultSort: Sort = { key: 'createdAt', direction: -1 }
const inputClass = 'h-10 min-w-0 rounded-lg border border-line-2 bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent'

function SortHeading({ column, sort, onSort, className, children }: {
  column: SortKey; sort: Sort; onSort: (column: SortKey) => void; className?: string; children: ReactNode
}) {
  const active = column === sort.key
  return <th scope="col" aria-sort={active ? sort.direction === 1 ? 'ascending' : 'descending' : undefined} className={className}>
    <button type="button" onClick={() => onSort(column)} className={cx('flex items-center gap-1.5 py-3 text-left text-xs font-semibold hover:text-ink', active && 'text-ink')}>
      {children}{active && (sort.direction === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />)}
    </button>
  </th>
}

function ReportStatus({ status }: { status: Status }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2"><span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: STATUSES[status].color }} />{STATUSES[status].label}</span>
}

function trackIncidentRows(event: PointerEvent<HTMLTableSectionElement>) {
  if (event.pointerType !== 'mouse' || event.buttons) return
  const table = event.currentTarget
  const row = event.target instanceof Element ? event.target.closest<HTMLTableRowElement>('tr') : null
  if (!row || row.parentElement !== table) { resetDockMotion(table); return }
  const index = row.sectionRowIndex
  const nearby: { item: HTMLElement; distance: number }[] = []
  for (let i = Math.max(0, index - 2); i <= Math.min(table.rows.length - 1, index + 2); i++) {
    const item = table.rows[i]
    const { top, height } = item.getBoundingClientRect()
    if (height) nearby.push({ item, distance: Math.abs(event.clientY - top - height / 2) / (height * 1.7) })
  }
  applyDockMotion(table, nearby, 2.5, .06)
}

export function Incidents() {
  const ctx = useAdmin()
  const { incidents, toast, refreshOfficialFeed, officialFeedState } = useStore()
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [pri, setPri] = useState<Priority | 'all' | 'unset'>('all')
  const [purok, setPurok] = useState('all')
  const [danger, setDanger] = useState(false)
  const [query, setQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [sort, setSort] = useState<Sort>(defaultSort)
  const [selected, setSelected] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [page, setPage] = useState(0)
  const [drawer, setDrawer] = useState<string | null>(ctx.param ?? null)
  const [creating, setCreating] = useState(false)
  const mapCenter = incidents.find(i => Number.isFinite(i.x) && Number.isFinite(i.y) && (i.lat !== 0 || i.lng !== 0))
  const search = query.trim().toLowerCase()
  const extraFilters = Number(cat !== 'all') + Number(pri !== 'all') + Number(purok !== 'all') + Number(danger)
  const hasFilters = status !== 'all' || extraFilters > 0 || !!search

  useEffect(() => setPage(0), [status, cat, pri, purok, danger, search, sort])

  const filtered = useMemo(() => {
    const list = incidents.filter(i => (status === 'all' || i.status === status) && (cat === 'all' || i.category === cat) &&
      (pri === 'all' || (pri === 'unset' ? !i.priority : i.priority === pri)) && (purok === 'all' || i.purok === purok) &&
      (!danger || i.danger) && (!search || `${i.code} ${i.title} ${i.address} ${i.reporter.name} ${i.purok}`.toLowerCase().includes(search)))
    const value = (i: (typeof list)[number]) => {
      switch (sort.key) {
        case 'createdAt': return i.createdAt.getTime()
        case 'priority': return i.priority ? PRI_ORDER[i.priority] : 9
        case 'status': return STATUS_KEYS.indexOf(i.status)
        case 'category': return CATEGORIES[i.category].label
        case 'title': return i.title.toLowerCase()
      }
    }
    return list.sort((a, b) => (value(a) > value(b) ? 1 : value(a) < value(b) ? -1 : 0) * sort.direction)
  }, [incidents, status, cat, pri, purok, danger, search, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages - 1)
  const start = currentPage * PAGE_SIZE
  const rows = filtered.slice(start, start + PAGE_SIZE)
  const selectedSet = new Set(selected)
  const selection = incidents.filter(i => selectedSet.has(i.id))
  const reviewable = selection.filter(i => i.status === 'pending')
  const inReview = incidents.filter(i => i.status === 'pending' || i.status === 'review').length
  const open = incidents.filter(i => i.status !== 'resolved' && i.status !== 'rejected').length
  const sortBy = (key: SortKey) => setSort(previous => ({ key, direction: key === previous.key ? previous.direction === 1 ? -1 : 1 : key === 'createdAt' ? -1 : 1 }))
  const clearFilters = () => { setStatus('all'); setCat('all'); setPri('all'); setPurok('all'); setDanger(false); setQuery('') }

  const exportRows = (list: typeof incidents) => {
    downloadCSV('alisto-incidents.csv', [
      ['Code', 'Title', 'Category', 'Status', 'Priority', 'Purok', 'Address', 'Reported', 'Reporter', 'Assignee'],
      ...list.map(i => [i.code, i.title, CATEGORIES[i.category].label, STATUSES[i.status].label, i.priority ? PRIORITIES[i.priority].label : '', i.purok, i.address, fmtDateTime(i.createdAt), i.reporter.name, i.assigneeName ?? '']),
    ])
    toast(`Exported ${list.length} ${list.length === 1 ? 'incident' : 'incidents'}`, 'success')
  }

  const startReview = async () => {
    if (!reviewable.length || saving) return
    setSaving(true)
    try {
      const { updateStaffReport } = await import('../lib/staffAuth')
      const results = await Promise.allSettled(reviewable.map(i => updateStaffReport(ctx.token, { reportId: i.id, action: 'start_review' })))
      const moved = new Set(reviewable.filter((_, index) => results[index].status === 'fulfilled').map(i => i.id))
      if (moved.size) {
        refreshOfficialFeed()
        setSelected(previous => previous.filter(id => !moved.has(id)))
        toast(`${moved.size} moved to Under Review`, 'success')
      }
      if (moved.size < reviewable.length) toast(`${reviewable.length - moved.size} could not be moved. These reports remain selected.`, 'danger')
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update the selected reports.', 'danger')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Incidents</h1><p className="mt-1 text-sm text-ink-2">{incidents.length} reports <span aria-hidden="true">·</span> {open} open</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <IncidentCreateMenu onCreate={() => setCreating(true)} />
        <Button variant="secondary" icon={Download} disabled={!filtered.length} onClick={() => exportRows(filtered)}>Export CSV</Button>
        <Button variant="secondary" icon={ClipboardCheck} onClick={() => ctx.go('verify')}>Verification queue <span className="text-xs text-ink-2 tabular-nums">{inReview}</span></Button>
      </div>
    </header>

    <section aria-label="Incident register" className="rounded-2xl border border-line-2 bg-surface">
      <div className="space-y-3 border-b border-line p-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 basis-full sm:flex-1"><span className="sr-only">Search incident reports</span><Search size={16} aria-hidden="true" className="pointer-events-none absolute top-3 left-3 text-ink-3" /><input type="search" className={cx(inputClass, 'w-full pl-9')} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search title, reference, or address" /></label>
          <label><span className="sr-only">Report status</span><select className={inputClass} value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="all">All statuses</option>{STATUS_KEYS.map(key => <option key={key} value={key}>{STATUSES[key].label}</option>)}</select></label>
          <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={showFilters} aria-controls="incident-filters" onClick={() => setShowFilters(value => !value)}>Filters{extraFilters > 0 && <span className="text-xs tabular-nums">({extraFilters})</span>}</Button>
          {hasFilters && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
        </div>
        <div id="incident-filters" hidden={!showFilters}>
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
            <label className="grid gap-1 text-xs text-ink-2">Category<select className={inputClass} value={cat} onChange={event => setCat(event.target.value as typeof cat)}><option value="all">Any category</option>{CATEGORY_KEYS.map(key => <option key={key} value={key}>{CATEGORIES[key].label}</option>)}</select></label>
            <label className="grid gap-1 text-xs text-ink-2">Priority<select className={inputClass} value={pri} onChange={event => setPri(event.target.value as typeof pri)}><option value="all">Any priority</option>{PRIORITY_KEYS.map(key => <option key={key} value={key}>{PRIORITIES[key].label}</option>)}<option value="unset">Not yet set</option></select></label>
            <label className="grid gap-1 text-xs text-ink-2">Purok<select className={inputClass} value={purok} onChange={event => setPurok(event.target.value)}><option value="all">Any purok</option>{PUROKS.map(item => <option key={item}>{item}</option>)}</select></label>
            <label className="flex h-10 items-center gap-2 px-1 text-sm text-ink-2"><input type="checkbox" checked={danger} onChange={event => setDanger(event.target.checked)} className="size-4 accent-accent" /> Danger flagged</label>
          </div>
        </div>
      </div>

      {selection.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent-soft px-3 py-2 sm:px-4"><span className="mr-2 text-sm font-semibold" role="status">{selection.length} selected</span>
        {ctx.role === 'official' && <Button size="sm" variant="secondary" disabled={!reviewable.length || saving} onClick={() => void startReview()}>{saving ? 'Updating…' : `Start review (${reviewable.length})`}</Button>}
        <Button size="sm" variant="secondary" icon={Download} onClick={() => exportRows(selection)}>Export selection</Button>
        <IconButton icon={X} label="Clear selection" className="ml-auto" onClick={() => setSelected([])} />
      </div>}

      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-b border-line bg-surface-2/60 text-ink-2">
          <tr>
            <th scope="col" className="w-10 pl-3 sm:w-12 sm:pl-4"><Checkbox checked={rows.length > 0 && rows.every(i => selectedSet.has(i.id))} onChange={checked => {
              const visible = new Set(rows.map(i => i.id))
              setSelected(previous => checked ? [...new Set([...previous, ...visible])] : previous.filter(id => !visible.has(id)))
            }} label="Select reports on this page" /></th>
            <SortHeading column="title" sort={sort} onSort={sortBy}>Report</SortHeading>
            <SortHeading column="category" sort={sort} onSort={sortBy} className="hidden w-[12%] pl-3 lg:table-cell">Category</SortHeading>
            <th scope="col" className="hidden w-[17%] text-xs font-semibold xl:table-cell">Location</th>
            <SortHeading column="createdAt" sort={sort} onSort={sortBy} className="hidden w-[12%] md:table-cell lg:w-[10%]">Reported</SortHeading>
            <SortHeading column="priority" sort={sort} onSort={sortBy} className="hidden w-[10%] lg:table-cell">Priority</SortHeading>
            <SortHeading column="status" sort={sort} onSort={sortBy} className="hidden w-[19%] sm:table-cell lg:w-[12%]">Status</SortHeading>
            <th scope="col" className="hidden w-[12%] text-xs font-semibold xl:table-cell">Assignee</th>
            <th scope="col" className="w-10 sm:w-12"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="staff-incident-dock divide-y divide-line" onPointerMove={trackIncidentRows} onPointerLeave={event => resetDockMotion(event.currentTarget)} onPointerCancel={event => resetDockMotion(event.currentTarget)}>
          {rows.map(i => <tr key={i.id} className={cx('hover:bg-surface-2/70 focus-within:bg-surface-2/70', selectedSet.has(i.id) && 'bg-accent-soft/45')}>
            <td className="pl-3 sm:pl-4"><Checkbox checked={selectedSet.has(i.id)} onChange={checked => setSelected(previous => checked ? [...previous, i.id] : previous.filter(id => id !== i.id))} label={`Select ${i.code}`} /></td>
            <td className="py-2.5 pr-2 lg:pr-5">
              <button type="button" onClick={() => setDrawer(i.id)} className="group flex w-full min-w-0 items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-accent sm:gap-3">
                {i.photos[0] ? <EvidencePhoto src={i.photos[0]} thumbnail className="staff-dock-label size-9 rounded-md sm:size-10" /> : <span className="staff-dock-label shrink-0"><CategoryIcon category={i.category} size={34} /></span>}
                <span className="staff-dock-label min-w-0 flex-1">
                  <span className="flex items-center gap-1.5"><span className="line-clamp-2 font-semibold leading-tight group-hover:underline group-hover:underline-offset-2">{i.title}</span>{i.danger && <span title="Danger flagged" className="shrink-0 text-danger"><TriangleExclamationPoint size={14} aria-hidden="true" /><span className="sr-only">Danger flagged</span></span>}</span>
                  <span title={i.code} className="mt-1 block truncate font-mono text-[11px] text-ink-3">{i.code}</span>
                  <span className="mt-1 block truncate text-xs text-ink-2 xl:hidden" title={i.address}>{i.address || CATEGORIES[i.category].label}<span className="md:hidden"> · {timeAgo(i.createdAt)}</span></span>
                  <span className="mt-1 block sm:hidden"><ReportStatus status={i.status} />{i.priority && <span className={cx('ml-2 text-xs', i.priority === 'critical' ? 'font-semibold text-danger' : 'text-ink-2')}>{PRIORITIES[i.priority].label}</span>}</span>
                </span>
              </button>
            </td>
            <td className="hidden pr-2 pl-3 text-xs text-ink-2 lg:table-cell"><span className="staff-dock-label block truncate" title={CATEGORIES[i.category].label}>{CATEGORIES[i.category].label}</span></td>
            <td className="hidden pr-3 text-xs xl:table-cell"><span className="staff-dock-label block"><span className="block truncate" title={i.address}>{i.address || '—'}</span><span className="mt-1 block truncate text-ink-3">{i.purok.split(' · ')[0]}</span></span></td>
            <td className="hidden pr-2 text-xs text-ink-2 md:table-cell"><time className="staff-dock-label block" dateTime={i.createdAt.toISOString()} title={fmtDateTime(i.createdAt)}>{timeAgo(i.createdAt)}</time></td>
            <td className={cx('hidden pr-2 text-xs lg:table-cell', i.priority === 'critical' ? 'font-semibold text-danger' : 'text-ink-2')}><span className="staff-dock-label block">{i.priority ? PRIORITIES[i.priority].label : '—'}</span></td>
            <td className="hidden pr-2 sm:table-cell"><span className="staff-dock-label block"><ReportStatus status={i.status} />{i.priority && <span className={cx('mt-0.5 block text-xs lg:hidden', i.priority === 'critical' ? 'font-semibold text-danger' : 'text-ink-2')}>{PRIORITIES[i.priority].label}</span>}</span></td>
            <td className="hidden pr-2 text-xs text-ink-2 xl:table-cell"><span className="staff-dock-label block truncate" title={i.assigneeName}>{i.assigneeName || '—'}</span></td>
            <td><Menu trigger={toggle => <IconButton icon={Ellipsis} label={`Actions for ${i.title}`} size={30} onClick={toggle} />} items={[
              { label: 'View report', icon: Eye, onClick: () => setDrawer(i.id) },
              ...(i.status === 'pending' || i.status === 'review' ? [{ label: 'Open verification', icon: ClipboardCheck, onClick: () => ctx.go('verify', i.id) }] : []),
              ...(i.status === 'verified' || (i.status === 'assigned' && i.acceptanceStatus === 'declined') ? [{ label: 'Assess & dispatch', icon: Send, onClick: () => ctx.go('assign', i.id) }] : []),
              { label: 'Copy reference', icon: Copy, onClick: async () => {
                try { await navigator.clipboard.writeText(i.code); toast('Report reference copied', 'success') }
                catch { toast('Could not copy the reference. You can select it in the report details.', 'danger') }
              } },
            ]} /></td>
          </tr>)}
        </tbody>
      </table>
      {!rows.length && (officialFeedState === 'loading' && !incidents.length
        ? <p className="px-4 py-8 text-center text-sm text-ink-2" role="status">Loading reports…</p>
        : <EmptyState icon={Inbox} title={hasFilters ? 'No matching incidents' : 'No incidents to show'} body={hasFilters ? 'Try another search or clear the filters.' : 'Submitted reports will appear here.'} action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined} />)}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-ink-2 sm:px-4">
        <span role="status">{filtered.length ? `${start + 1}–${start + rows.length} of ${filtered.length} reports` : '0 reports'}</span>
        {pages > 1 && <nav aria-label="Incident pages" className="flex items-center gap-1"><IconButton icon={ChevronLeft} label="Previous page" size={32} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} /><span className="tabular-nums">Page {currentPage + 1} of {pages}</span><IconButton icon={ChevronRight} label="Next page" size={32} disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)} /></nav>}
      </footer>
    </section>
    {creating && <CreateIncidentDialog token={ctx.token} mapCenter={mapCenter} onClose={() => setCreating(false)} onCreated={(id, reference) => {
      setCreating(false)
      clearFilters()
      setSort(defaultSort)
      setPage(0)
      setDrawer(id)
      refreshOfficialFeed()
      toast(`${reference} created and sent to Verification`, 'success')
    }} />}
    <IncidentDrawer incident={incidents.find(i => i.id === drawer)} onClose={() => setDrawer(null)} />
  </>
}
