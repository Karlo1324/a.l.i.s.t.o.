import { useEffect, useMemo, useState } from 'react'

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ClipboardCheck, Copy, Download, Ellipsis, Eye, Inbox, MapPin, Search, Send, SlidersHorizontal, TriangleExclamationPoint, UserRound, X } from 'lucide-react'
import { Button, CategoryIcon, Checkbox, EmptyState, IconButton, IncidentBadge } from '../components/ui'
import { CATEGORIES, CATEGORY_KEYS, PRIORITIES, PRIORITY_KEYS, PUROKS, STATUSES, STATUS_KEYS, type Category, type Priority, type Status } from '../data/meta'
import { cx, fmtDateTime, timeAgo } from '../lib/format'
import { useStore } from '../store'
import { downloadCSV, Menu, useAdmin } from './common'
import { IncidentDrawer } from './IncidentDrawer'
import { EvidencePhoto } from './EvidencePhoto'
import { CreateIncidentDialog, IncidentCreateMenu } from './CreateIncident'



const PAGE_SIZE = 10
const PRI_ORDER: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 }
type SortKey = 'title' | 'createdAt' | 'priority' | 'status' | 'category'
type Sort = { key: SortKey; direction: 1 | -1 }
const defaultSort: Sort = { key: 'createdAt', direction: -1 }
const inputClass = 'h-11 min-w-0 rounded-[14px] border border-line-2 bg-surface-2 px-3 text-sm text-ink focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-blue'

function displayReference(code: string) {
  return code.replace(/^(ALI-[a-f0-9]{8})-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i, '$1…')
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
  const [creating, setCreating] = useState(ctx.param === 'new')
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
      <div><h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-[28px]">Incidents</h1><p className="mt-1 text-sm text-ink-2">{incidents.length} reports <span aria-hidden="true">·</span> {open} open</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <IncidentCreateMenu onCreate={() => setCreating(true)} />
        <Button variant="secondary" icon={Download} disabled={!filtered.length} onClick={() => exportRows(filtered)}>Export CSV</Button>
        <Button variant="secondary" icon={ClipboardCheck} onClick={() => ctx.go('verify')}>Verification queue <span className="text-xs text-ink-2 tabular-nums">{inReview}</span></Button>
      </div>
    </header>

    <section aria-label="Incident register" className="rounded-[20px] border border-line bg-surface shadow-card">
      <div className="border-b border-line p-3 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 basis-full sm:mr-auto sm:max-w-md sm:flex-1"><span className="sr-only">Search incident reports</span><Search size={16} aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3 text-ink-3" /><input type="search" className={cx(inputClass, 'w-full pl-9')} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search title, reference, or address" /></label>
          <label><span className="sr-only">Report status</span><select className={inputClass} value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="all">All statuses</option>{STATUS_KEYS.map(key => <option key={key} value={key}>{STATUSES[key].label}</option>)}</select></label>
          <Button variant="secondary" icon={SlidersHorizontal} aria-expanded={showFilters} aria-controls="incident-filters" onClick={() => setShowFilters(value => !value)}>Filters{extraFilters > 0 && <span className="text-xs tabular-nums">({extraFilters})</span>}</Button>
          {hasFilters && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
        </div>
        <div id="incident-filters" className="mt-3" hidden={!showFilters}>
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

      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs font-medium text-ink-2 sm:px-4">
        <div className="flex items-center gap-2">
          <Checkbox checked={rows.length > 0 && rows.every(i => selectedSet.has(i.id))} onChange={checked => {
              const visible = new Set(rows.map(i => i.id))
              setSelected(previous => checked ? [...new Set([...previous, ...visible])] : previous.filter(id => !visible.has(id)))
            }} label="Select reports on this page" />
          Select page
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2">Sort by
            <select className="h-8 rounded-lg border border-line-2 bg-surface px-2 text-ink focus-visible:outline-accent" value={sort.key} onChange={e => sortBy(e.target.value as SortKey)}>
              <option value="createdAt">Reported</option>
              <option value="title">Title</option>
              <option value="category">Category</option>
              <option value="status">Status</option>
              <option value="priority">Priority</option>
            </select>
          </label>
          <IconButton icon={sort.direction === 1 ? ArrowUp : ArrowDown} size={32} className="border border-line-2" label={sort.direction === 1 ? 'Ascending, switch to descending' : 'Descending, switch to ascending'} onClick={() => sortBy(sort.key)} />
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4 border-t border-line bg-surface-2/60 p-3 empty:hidden sm:p-4">
        {rows.map(i => <article key={i.id} className={cx('incident-card relative flex min-w-0 flex-col gap-3 rounded-[20px] border bg-surface p-4 shadow-card focus-within:z-10 has-[.glass-strong]:z-20 focus-within:border-blue! focus-within:shadow-xl hover:shadow-xl',
          selectedSet.has(i.id) ? 'border-accent ring-2 ring-accent/15' : 'border-line hover:border-accent/40!')}>
          <div className="flex items-center gap-2">
            <Checkbox checked={selectedSet.has(i.id)} onChange={checked => setSelected(previous => checked ? [...previous, i.id] : previous.filter(id => id !== i.id))} label={`Select ${i.code}`} />
            <span title={i.code} className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-2">{displayReference(i.code)}</span>
            {i.danger && <span title="Danger flagged" className="inline-flex items-center gap-1 text-xs font-semibold text-danger"><TriangleExclamationPoint size={14} aria-hidden="true" />Danger</span>}
            <Menu trigger={toggle => <IconButton icon={Ellipsis} label={`Actions for ${i.title}`} size={30} onClick={toggle} />} items={[
              { label: 'View report', icon: Eye, onClick: () => setDrawer(i.id) },
              ...(i.status === 'pending' || i.status === 'review' ? [{ label: 'Open verification', icon: ClipboardCheck, onClick: () => ctx.go('verify', i.id) }] : []),
              ...(i.status === 'verified' || (i.status === 'assigned' && i.acceptanceStatus === 'declined') ? [{ label: 'Assess & dispatch', icon: Send, onClick: () => ctx.go('assign', i.id) }] : []),
              { label: 'Copy reference', icon: Copy, onClick: async () => {
                try { await navigator.clipboard.writeText(i.code); toast('Report reference copied', 'success') }
                catch { toast('Could not copy the reference. You can select it in the report details.', 'danger') }
              } },
            ]} />
          </div>
          <h3>
            <button type="button" onClick={() => setDrawer(i.id)} className="group flex w-full items-start gap-3 rounded-lg text-left focus-visible:outline-accent">
              {i.photos[0] ? <EvidencePhoto src={i.photos[0]} thumbnail className="size-12 shrink-0 rounded-xl" /> : <CategoryIcon category={i.category} size={48} />}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-base font-semibold leading-tight text-ink group-hover:text-accent [overflow-wrap:anywhere]" title={i.title}>{i.title}</span>
                <span className="mt-1 block text-xs text-ink-2">{CATEGORIES[i.category].label}</span>
              </span>
            </button>
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
            <IncidentBadge value={i.status} />
            {i.priority ? <IncidentBadge value={i.priority} /> : 'Priority not set'}
          </div>
          <div className="flex items-start gap-2 text-sm text-ink-2">
            <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-3" />
            <div className="min-w-0">
              <p className="truncate" title={i.address}>{i.address || 'Location not set'}</p>
              {i.purok && <p className="truncate text-xs text-ink-3" title={i.purok}>{i.purok.split(' · ')[0]}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm text-ink-2">
            <UserRound size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
            <span className="truncate" title={i.assigneeName}><span className="sr-only">Assignee: </span>{i.assigneeName || 'Unassigned'}</span>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-2">
            <time dateTime={i.createdAt.toISOString()} title={fmtDateTime(i.createdAt)}>{timeAgo(i.createdAt)}</time>
            <button type="button" onClick={() => setDrawer(i.id)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 font-semibold text-accent hover:bg-accent-soft focus-visible:outline-accent">
              Open report <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </article>)}
      </div>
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
