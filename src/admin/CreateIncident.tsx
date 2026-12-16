import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, ChevronDown, ClipboardPlus, Plus } from 'lucide-react'
import { MapView } from '../components/Map'
import { Button, CategoryIcon, Modal, TextArea, TextInput } from '../components/ui'
import { CATEGORIES, CATEGORY_KEYS, type Category } from '../data/meta'
import { fromLatLng, toLatLng } from '../lib/geo'
import { cx } from '../lib/format'

const previewUnavailable = { default: () => <p role="status" className="rounded-xl border border-line px-3 py-2 text-sm text-ink-2">3D preview unavailable. You can still choose this category.</p> }
const FloodCategoryPreview = lazy(() => import('./previews/FloodCategoryPreview').catch(() => previewUnavailable))
const categoryPreviews: Partial<Record<Category, typeof FloodCategoryPreview>> = {
  flooding: FloodCategoryPreview,
  road: lazy(() => import('./previews/RoadCategoryPreview').catch(() => previewUnavailable)),
  building: lazy(() => import('./previews/BuildingCategoryPreview').catch(() => previewUnavailable)),
}

export function IncidentCreateMenu({ onCreate }: { onCreate: () => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return <div ref={root} className="incident-create-menu" data-open={open || undefined}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={event => {
      if (open && event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus() }
      if (open && event.key === 'ArrowDown') { event.preventDefault(); action.current?.focus() }
    }}>
    <div className="incident-create-shape" aria-hidden="true" />
    <button ref={trigger} type="button" className="incident-create-trigger" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <Plus size={16} aria-hidden="true" /> Create
    </button>
    <div id={panelId} className="incident-create-options" inert={!open} aria-hidden={!open}>
      <button ref={action} type="button" onClick={() => { trigger.current?.focus(); setOpen(false); onCreate() }}>
        <ClipboardPlus size={17} aria-hidden="true" /><span>New incident</span><ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </div>
  </div>
}

function IncidentCategoryDialog({ category, onCancel, onConfirm }: { category: Category | ''; onCancel: () => void; onConfirm: (category: Category) => void }) {
  const [selected, setSelected] = useState(category)
  const Preview = selected ? categoryPreviews[selected] : undefined
  const firstOption = useRef<HTMLInputElement>(null)
  const group = useId()
  useEffect(() => { firstOption.current?.focus({ preventScroll: true }) }, [])

  return <Modal open onClose={onCancel} title="Choose incident category" width={700}
    subtitle="Choose the category that best describes the report."
    footer={<><Button type="button" variant="ghost" onClick={onCancel}>Back to report</Button><Button type="button" disabled={!selected} onClick={() => { if (selected) onConfirm(selected) }}>{selected ? `Use ${CATEGORIES[selected].short}` : 'Use category'}</Button></>}>
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="sr-only">Incident category</legend>
      {CATEGORY_KEYS.map(key => <label key={key} className={cx('flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm focus-within:outline-2 focus-within:outline-accent', selected === key ? 'border-accent bg-accent-soft' : 'border-line-2 bg-surface hover:bg-surface-2')}>
        <input ref={key === (category || CATEGORY_KEYS[0]) ? firstOption : undefined} type="radio" name={group} checked={selected === key} onChange={() => setSelected(key)} className="sr-only" />
        <CategoryIcon category={key} size={29} /><span className="min-w-0"><strong className="block">{CATEGORIES[key].label}</strong><span className="mt-0.5 block text-xs text-ink-2">{CATEGORIES[key].desc}</span></span>
      </label>)}
    </fieldset>
    {Preview && <div className="mt-4"><Suspense fallback={<p role="status" className="rounded-xl border border-line px-3 py-2 text-sm text-ink-2">Loading 3D category preview…</p>}><Preview /></Suspense></div>}
  </Modal>
}

export function CreateIncidentDialog({ token, mapCenter, onClose, onCreated }: {
  token: string
  mapCenter?: { x: number; y: number }
  onClose: () => void
  onCreated: (id: string, reference: string) => void
}) {
  const [id] = useState(() => crypto.randomUUID())
  const formId = useId()
  const titleRef = useRef<HTMLInputElement>(null)
  const categoryRef = useRef<HTMLButtonElement>(null)
  const visitedPicker = useRef(false)
  const [pickingCategory, setPickingCategory] = useState(false)
  const [category, setCategory] = useState<Category | ''>('')
  const [draft, setDraft] = useState({ title: '', description: '', landmark: '', affected: '0', danger: false })
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const latitude = Number(lat)
  const longitude = Number(lng)
  const hasLocation = !!lat.trim() && !!lng.trim() && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0)

  useEffect(() => {
    const previousFocus = document.activeElement
    return () => { if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus() }
  }, [])
  useEffect(() => {
    if (pickingCategory) return
    if (visitedPicker.current) categoryRef.current?.focus({ preventScroll: true })
    else titleRef.current?.focus()
  }, [pickingCategory])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (!category) { setError('Choose an incident category.'); categoryRef.current?.focus(); return }
    const title = draft.title.trim()
    const description = draft.description.trim()
    if (!title || !description || !hasLocation) {
      setError('Enter a title and description, then pick a location or enter valid coordinates.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { createStaffIncident } = await import('../lib/staffAuth')
      const reference = await createStaffIncident(token, {
        id, title, description, category,
        landmark: draft.landmark.trim(), lat: latitude, lng: longitude,
        affected: Number(draft.affected || 0), danger: draft.danger,
      })
      onCreated(id, reference)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the incident. Please try again.')
      setSaving(false)
    }
  }
  const inputClass = 'w-full rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent'

  if (pickingCategory) return <IncidentCategoryDialog category={category} onCancel={() => setPickingCategory(false)} onConfirm={value => { setCategory(value); setError(''); setPickingCategory(false) }} />

  return <Modal open onClose={() => { if (!saving) onClose() }} title="New incident" width={660}
    subtitle="File a report for your reporting area. It will enter the Verification queue as Pending."
    footer={<><Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" form={formId} disabled={saving}>{saving ? 'Creating…' : 'Create incident'}</Button></>}>
    <form id={formId} onSubmit={submit} className="space-y-4">
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
          <label className="grid gap-1 text-sm font-medium">Title <TextInput ref={titleRef} value={draft.title} onChange={event => setDraft(previous => ({ ...previous, title: event.target.value }))} required maxLength={160} placeholder="e.g. Fallen tree blocking the road" /></label>
          <div className="grid gap-1 text-sm font-medium"><span>Category</span><button ref={categoryRef} type="button" aria-label={category ? `Change category: ${CATEGORIES[category].label}` : 'Choose incident category'} aria-haspopup="dialog" className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-line-2 bg-surface px-3 text-left text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent" onClick={() => { visitedPicker.current = true; setPickingCategory(true) }}>
            {category && <CategoryIcon category={category} size={20} />}<span className="flex-1 truncate">{category ? CATEGORIES[category].label : 'Choose category'}</span><ChevronDown size={15} className="shrink-0 text-ink-2" />
          </button></div>
        </div>
        <label className="grid gap-1 text-sm font-medium">Description <TextArea value={draft.description} onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))} required maxLength={2000} rows={3} placeholder="Describe what happened and what needs attention." /></label>
        <div>
          <p className="mb-2 text-sm font-medium">Location <span className="font-normal text-ink-2">· Select on the map or enter coordinates.</span></p>
          <MapView className="h-44 rounded-xl border border-line" autoLocate={false} focus={mapCenter} pin={hasLocation ? fromLatLng(latitude, longitude) : null}
            onPick={(x, y) => { const [nextLat, nextLng] = toLatLng({ x, y }); setLat(nextLat.toFixed(6)); setLng(nextLng.toFixed(6)) }} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs font-medium">Latitude<input className={inputClass} type="number" inputMode="decimal" step="any" min={-90} max={90} value={lat} onChange={event => setLat(event.target.value)} required /></label>
            <label className="grid gap-1 text-xs font-medium">Longitude<input className={inputClass} type="number" inputMode="decimal" step="any" min={-180} max={180} value={lng} onChange={event => setLng(event.target.value)} required /></label>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
          <label className="grid gap-1 text-sm font-medium">Nearby landmark <TextInput value={draft.landmark} onChange={event => setDraft(previous => ({ ...previous, landmark: event.target.value }))} maxLength={200} placeholder="Optional" /></label>
          <label className="grid gap-1 text-sm font-medium">People affected <TextInput value={draft.affected} onChange={event => setDraft(previous => ({ ...previous, affected: event.target.value }))} type="number" min={0} max={1000000} step={1} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.danger} onChange={event => setDraft(previous => ({ ...previous, danger: event.target.checked }))} className="size-4 accent-accent" /> People are in immediate danger</label>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
    </form>
  </Modal>
}
