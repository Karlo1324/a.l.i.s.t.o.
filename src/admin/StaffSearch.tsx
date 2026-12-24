import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { Search, X, type LucideIcon } from 'lucide-react'
import { CategoryIcon, StatusPill } from '../components/ui'
import type { Incident } from '../data/records'
import { useStore } from '../store'
import { useAdmin, type Page } from './common'

export function StaffSearch({ pages }: { pages: readonly { page: Page; label: string; icon: LucideIcon }[] }) {
  const { incidents } = useStore()
  const ctx = useAdmin()
  const [open, setOpen] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [query, setQuery] = useState('')
  const resultsId = useId()
  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pressTimer = useRef<number | undefined>(undefined)
  const restoreFrame = useRef<number | undefined>(undefined)
  const q = query.trim().toLowerCase()
  const matchingPages = pages.filter(page => page.label.toLowerCase().includes(q))
  const matchingIncidents = incidents.filter(item => `${item.code} ${item.title} ${item.address} ${item.purok}`.toLowerCase().includes(q)).slice(0, 6)

  const position = useCallback(() => {
    const frame = root.current
    if (!frame) return
    const { left, width } = frame.getBoundingClientRect()
    const viewport = document.documentElement.clientWidth
    const half = Math.min(304, viewport - 24) / 2
    const center = left + width / 2
    frame.style.setProperty('--seek-shift', `${Math.max(half + 12, Math.min(viewport - half - 12, center)) - center}px`)
  }, [])

  const expand = useCallback(() => {
    window.clearTimeout(pressTimer.current)
    position()
    flushSync(() => { setPressed(false); setOpen(true) })
    field.current?.focus({ preventScroll: true })
  }, [position])

  const close = useCallback((restoreFocus = false, clear = false) => {
    window.clearTimeout(pressTimer.current)
    field.current?.blur()
    setPressed(false)
    setOpen(false)
    if (clear) setQuery('')
    if (restoreFocus) restoreFrame.current = requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }, [])

  useEffect(() => {
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if (event.repeat || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (open) close(true)
      else expand()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [open, close, expand])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!(event.target instanceof Node) || !root.current?.contains(event.target)) close() }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', position)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', position) }
  }, [open, close, position])

  useEffect(() => () => {
    window.clearTimeout(pressTimer.current)
    if (restoreFrame.current !== undefined) cancelAnimationFrame(restoreFrame.current)
  }, [])

  const start = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 || window.matchMedia('(pointer: coarse), (prefers-reduced-motion: reduce)').matches) { expand(); return }
    setPressed(true)
    window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(expand, 75)
  }
  const goTo = (page: Page) => { close(true, true); ctx.go(page) }
  const openIncident = (item: Incident) => {
    close(true, true)
    if (ctx.role === 'admin') ctx.go('incidents', item.id)
    else if (item.status === 'pending' || item.status === 'review') ctx.go('verify', item.id)
    else if (item.status === 'verified') ctx.go('assign', item.id)
    else ctx.go(ctx.user.responderId && item.assignee === ctx.user.responderId && (item.status === 'assigned' || item.status === 'progress') ? 'tasks' : 'incidents', item.id)
  }

  const fieldKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      root.current?.querySelector<HTMLButtonElement>('[data-seek-result]')?.focus()
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (q && matchingIncidents[0]) openIncident(matchingIncidents[0])
      else if (matchingPages[0]) goTo(matchingPages[0].page)
    }
  }

  return <div ref={root} className="staff-seek" data-open={open || undefined} data-pressed={pressed || undefined}
    onBlur={event => { if ((open || pressed) && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close() }}
    onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true, true) } }}>
    <div className="staff-seek-skin" role="search" aria-label="Workspace search">
      <Search size={17} className="staff-seek-lens" aria-hidden="true" />
      <input ref={field} type="search" aria-label="Search incidents and pages" aria-controls={open ? resultsId : undefined}
        tabIndex={open ? 0 : -1} aria-hidden={!open} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search incidents and pages" className="staff-seek-field" onKeyDown={fieldKeys} />
      {open ? <button type="button" className="staff-seek-close" aria-label="Close search" onClick={() => close(true, true)}><X size={15} /></button>
        : <button ref={trigger} type="button" className="staff-seek-trigger" aria-label="Open search" aria-keyshortcuts="Control+k Meta+k" aria-expanded={false} onClick={start} />}
    </div>
    {open && <div id={resultsId} aria-label="Search results" className="staff-seek-results rounded-2xl border border-line-2 bg-surface p-2 text-ink shadow-pop">
      {!matchingPages.length && !matchingIncidents.length && <p className="px-2 py-3 text-sm text-ink-2" role="status">No matching incidents or pages.</p>}
      {matchingPages.length > 0 && <p className="px-2 py-1 text-xs font-semibold text-ink-3">Pages</p>}
      {matchingPages.map(page => <button key={page.page} type="button" data-seek-result onClick={() => goTo(page.page)} className="flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"><page.icon size={16} className="shrink-0 text-ink-2" />{page.label}</button>)}
      {matchingIncidents.length > 0 && <p className="px-2 pt-2 pb-1 text-xs font-semibold text-ink-3">Incidents</p>}
      {matchingIncidents.map(item => <button key={item.id} type="button" data-seek-result onClick={() => openIncident(item)} className="flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <CategoryIcon category={item.category} size={26} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.title}</span><span className="block truncate text-[11px] text-ink-3" title={item.code}>{item.code}</span></span><StatusPill status={item.status} size="sm" />
      </button>)}
    </div>}
  </div>
}
