import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  GitMerge,
  Info,
  Maximize2,
  MapPin,
  MessageSquareText,
  Phone,
  ShieldCheck,
  Sparkles,
  TriangleExclamationPoint,
  Users,
  XCircle,
} from 'lucide-react'
import { MapView } from '../components/Map'
import { AIBadge, Avatar, Button, CategoryIcon, CategoryTag, EmptyState, Field, IncidentBadge, Modal, SearchField, TextArea } from '../components/ui'
import { CATEGORIES, type Category } from '../data/meta'
import type { Incident } from '../data/records'
import { cx, fmtDateTime, timeAgo } from '../lib/format'
import { toLatLng } from '../lib/geo'
import { useStore } from '../store'
import { PageHeader, Panel, useAdmin } from './common'
import { ResidentAreaAssignments } from './ResidentAreaAssignments'
import { EvidencePhoto } from './EvidencePhoto'
import { PhotoCheck, PhotoComparison, type PhotoMatch, type PhotoStatus } from './PhotoComparison'

type TextMatch = {
  candidate_id: string
  distance_m: number
  score: number
  description_similarity: number
  duplicate_level: 'high' | 'possible'
  photo_score?: number
  original_score?: number
}

type Suggestion = { id: string; o?: Incident; d?: number; text?: TextMatch; pairs: PhotoMatch[] }

function validScore(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1
}

function mergeSuggestions(inc: Incident, incidents: Incident[], nearby: { o: Incident; d: number }[], matches: TextMatch[] | null, photos: PhotoMatch[]) {
  const reports = new Map(incidents.map(item => [item.id, item]))
  const byId = new Map<string, Suggestion>()
  if (matches === null) {
    for (const { o, d } of nearby) byId.set(o.id, { id: o.id, o, d, pairs: [] })
  } else {
    for (const text of matches) {
      const o = reports.get(text.candidate_id)
      if (o && o.id !== inc.id && o.status !== 'rejected') byId.set(o.id, { id: o.id, o, d: text.distance_m, text, pairs: [] })
    }
  }
  // Photo history is independent of the nearby text search, including rejected reports.
  for (const pair of photos) {
    const id = pair.candidate_id
    if (id === inc.id) continue
    const o = reports.get(id)
    const entry: Suggestion = byId.get(id) ?? { id, o, d: o && distM(o, inc), pairs: [] }
    if (!entry.pairs.some(p => p.source_image_id === pair.source_image_id && p.candidate_image_id === pair.candidate_image_id)) entry.pairs.push(pair)
    byId.set(id, entry)
  }
  return [...byId.values()].sort((a, b) => Number(!!b.pairs.length) - Number(!!a.pairs.length))
}

const REJECT_REASONS = ['Duplicate of an existing report', 'Insufficient evidence / unclear photos', 'Location outside barangay jurisdiction', 'Not an incident / out of scope', 'Already resolved on inspection', 'Other']

export function distM(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.round(Math.hypot(a.x - b.x, (a.y - b.y) * 0.7) * 16)
}

export function Verification() {
  const ctx = useAdmin()
  const { incidents, updateIncident, toast, addAudit, officialFeedState, refreshOfficialFeed } = useStore()
  const queue = useMemo(
    () =>
      incidents
        .filter((i) => i.status === 'pending' || i.status === 'review')
        .sort((a, b) => Number(!!b.danger) - Number(!!a.danger) || b.createdAt.getTime() - a.createdAt.getTime()),
    [incidents],
  )
  const [selId, setSelId] = useState<string | null>(ctx.param && queue.find((q) => q.id === ctx.param) ? ctx.param : queue[0]?.id ?? null)
  const [q, setQ] = useState('')
  const [queueStatus, setQueueStatus] = useState<'all' | 'pending' | 'review'>('all')
  const inc = queue.find((i) => i.id === selId)
  const [photo, setPhoto] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [reject, setReject] = useState(false)
  const [reason, setReason] = useState(REJECT_REASONS[0])
  const [rejectNote, setRejectNote] = useState('')
  const [askInfo, setAskInfo] = useState(false)
  const [askMsg, setAskMsg] = useState('Hello po! Could you send a wider photo showing the nearest landmark? Salamat.')
  const [compareId, setCompare] = useState<string | null>(null)
  const [applyAI, setApplyAI] = useState<Category | null>(null)
  const [verified, setVerified] = useState<Incident | null>(null)
  const [saving, setSaving] = useState(false)

  const updateReport = async (reportId: string, action: 'start_review' | 'verify' | 'reject', rejectionReason?: string) => {
    setSaving(true)
    try {
      const { updateStaffReport } = await import('../lib/staffAuth')
      await updateStaffReport(ctx.token, { reportId, action, rejectionReason })
      refreshOfficialFeed()
      return true
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update this report.', 'danger')
      return false
    } finally {
      setSaving(false)
    }
  }

  const select = useCallback((id: string | null) => {
    setSelId(id)
    setPhoto(0)
    setChecks({})
    setCompare(null)
    setLightbox(false)
    setReject(false)
    setAskInfo(false)
    setApplyAI(null)
  }, [])
  useEffect(() => {
    if (!inc && queue.length) select(queue.find(item => item.id === ctx.param)?.id ?? queue[0].id)
  }, [inc, queue, ctx.param, select])

  const [ml, setMl] = useState<{ id: string; matches: TextMatch[] | null; photos: PhotoMatch[]; status: PhotoStatus }>()
  const findNearby = useCallback((inc: Incident) => {
    return incidents
      .filter((o) => o.id !== inc.id && o.status !== 'rejected')
      .map((o) => {
        const d = distM(o, inc)
        const hrs = Math.abs(o.createdAt.getTime() - inc.createdAt.getTime()) / 3600e3
        const sameCat = o.category === inc.category || (o.ai && inc.ai && o.ai.category === inc.ai.category)
        const listed = inc.duplicates?.includes(o.id)
        const score = Math.round(Math.max(0, (sameCat ? 45 : 5) + Math.max(0, 35 - (d / ctx.settings.dupRadius) * 30) + Math.max(0, 20 - hrs * 2)))
        return { o, d, hrs, score: Math.min(98, score), listed }
      })
      .filter((x) => x.listed || (x.d <= ctx.settings.dupRadius && x.hrs < 24 && x.score >= 55))
      .sort((a, b) => b.score - a.score)
  }, [incidents, ctx.settings.dupRadius])
  const nearby = useMemo(() => inc ? findNearby(inc) : [], [inc, findNearby])
  const possibleDuplicates = useMemo(() => new Set(queue.filter(item => findNearby(item).length > 0).map(item => item.id)), [queue, findNearby])

  const mlResult = ml?.id === inc?.id ? ml : undefined
  const checking = !mlResult
  const dups = useMemo(() => inc ? mergeSuggestions(inc, incidents, nearby, mlResult?.matches ?? null, mlResult?.photos ?? []) : [], [inc, incidents, nearby, mlResult])
  const pairCount = dups.reduce((total, item) => total + item.pairs.length, 0)
  const comparison = dups.find(item => item.id === compareId)
  const compare = comparison?.o

  const [mlRetry, setMlRetry] = useState(0)
  const incId = inc?.id
  const duplicateRequest = useMemo(() => {
    if (!inc) return ''
    const fields = (item: Incident) => {
      const [latitude, longitude] = toLatLng(item)
      return { id: item.id, category: item.category, title: item.title.slice(0, 160), description: item.description.slice(0, 800),
        latitude, longitude, created_at: item.createdAt.toISOString(), status: item.status }
    }
    const candidates = incidents.filter(item => item.id !== inc.id && item.status !== 'rejected' && item.category === inc.category &&
      Math.abs(item.createdAt.getTime() - inc.createdAt.getTime()) <= 24 * 3600e3)
      .sort((a, b) => distM(a, inc) - distM(b, inc)).slice(0, 50).map(fields)
    return JSON.stringify({ report_id: inc.id, report: fields(inc), candidates, max_distance_m: ctx.settings.dupRadius })
  }, [inc, incidents, ctx.settings.dupRadius])
  const photosIncomplete = !!inc && (inc.photos.some((_, index) => !inc.photoIds?.[index]) || !!inc.photoLoadError)
  const photoKey = inc?.photoIds?.join() ?? ''
  const reportIds = useMemo(() => incidents.map(item => item.id).sort().join(), [incidents])
  const checkDuplicates = useCallback(async (signal: AbortSignal) => {
    if (!incId) return
    const id = incId
    setMl(undefined)
    setChecks(previous => ({ ...previous, dup: false }))
    try {
      const response = await fetch('/api/duplicates', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.token}` },
        body: duplicateRequest,
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      })
      const result = await response.json()
      if (!response.ok) throw new Error('Duplicate check failed')
      if (signal.aborted) return
      const matches = Array.isArray(result.candidates) ? result.candidates.filter((m: TextMatch) =>
        typeof m?.candidate_id === 'string' && Number.isFinite(m.distance_m) && validScore(m.score) &&
        validScore(m.description_similarity) && (m.duplicate_level === 'high' || m.duplicate_level === 'possible')
      ).slice(0, 5) : null
      const photos = Array.isArray(result.photo_matches) ? result.photo_matches.filter((p: PhotoMatch) =>
        typeof p?.candidate_id === 'string' && typeof p.source_image_id === 'string' && typeof p.candidate_image_id === 'string' &&
        typeof p.exact_match === 'boolean' && (p.distance === null || Number.isFinite(p.distance))
      ) : []
      const status = ['ready', 'incomplete', 'unavailable', 'no_photos'].includes(result.photo_status) && Array.isArray(result.photo_matches)
        ? photos.length === result.photo_matches.length ? result.photo_status : 'incomplete'
        : 'unavailable'
      setMl({ id, matches, photos, status: status === 'no_photos' && photosIncomplete ? 'incomplete' : status })
    } catch {
      if (!signal.aborted) setMl({ id, matches: null, photos: [], status: 'unavailable' })
    }
    // Polling replaces every incident object, so re-check (and clear the tick) only when the compared data changes.
  }, [incId, duplicateRequest, photosIncomplete, photoKey, reportIds, ctx.token])
  useEffect(() => {
    const controller = new AbortController()
    void checkDuplicates(controller.signal)
    return () => controller.abort()
  }, [checkDuplicates, mlRetry])

  const limited = mlResult?.status === 'incomplete' || mlResult?.status === 'unavailable'
  const CHECKS = [
    { k: 'photo', l: 'Photos are authentic and match the description' },
    { k: 'loc', l: 'Location confirmed within barangay boundary' },
    { k: 'dup', l: `I reviewed ${dups.length ? `${dups.length} possible duplicate${dups.length > 1 ? 's' : ''}` : 'the duplicate check'}${pairCount ? ' and the matched photo evidence' : ''}${limited ? ' and understand the photo check limitations' : ''}` },
    { k: 'cat', l: 'Category and details are accurate' },
  ]
  const doneChecks = CHECKS.filter((c) => checks[c.k]).length

  const query = q.trim().toLowerCase()
  const shown = queue.filter(i => (queueStatus === 'all' || i.status === queueStatus) && (!query || `${i.code} ${i.title} ${i.address}`.toLowerCase().includes(query)))
  const duplicateReviewRequired = (dups.length > 0 || limited) && !checks.dup
  const aiLow = inc?.ai ? inc.ai.confidence * 100 < ctx.settings.aiThreshold : false
  const nextId = () => queue.find((x) => x.id !== selId)?.id ?? null

  const busy = saving || officialFeedState === 'loading'

  // A background refresh or failed poll keeps loaded reports on screen; the shell shows the feed error.
  if (officialFeedState !== 'ready' && !incidents.length) {
    return <>
      <PageHeader title="Verification" />
      <div className="mb-6"><ResidentAreaAssignments /></div>
      <Panel><div className="py-4" role="status">
        {officialFeedState === 'loading' ? 'Loading resident reports…' : <>
          <p className="mb-3">Could not load resident reports. Check your connection and try again.</p>
          <Button onClick={refreshOfficialFeed}>Retry</Button>
        </>}
      </div></Panel>
    </>
  }
  return (
    <>
      <PageHeader title="Verification" subtitle="Accept valid reports or reject them with a reason before dispatch." actions={<><Button variant="secondary" disabled={officialFeedState === 'loading'} onClick={refreshOfficialFeed}>Refresh</Button><span className="rounded-full bg-blue-soft px-3 py-1.5 text-[13px] font-semibold text-blue">{queue.length} in queue</span></>} />
      <details className="mb-6 rounded-2xl bg-surface ring-1 ring-line">
        <summary className="cursor-pointer px-5 py-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">Barangay approval requests</summary>
        <div className="px-4 pb-4"><ResidentAreaAssignments /></div>
      </details>
      <div className="grid items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* Queue */}
        <Panel title="Report queue" subtitle={`${shown.length} of ${queue.length} reports`} bodyClass="p-3" className="min-w-0 xl:sticky xl:top-0 xl:max-h-[calc(100vh-140px)] xl:self-start">
          <div className="space-y-2 px-1 pb-3">
            <SearchField value={q} onChange={setQ} placeholder="Search title, reference, or address" />
            <select aria-label="Filter queue by status" value={queueStatus} onChange={event => setQueueStatus(event.target.value as typeof queueStatus)} className="h-9 w-full rounded-lg border border-line-2 bg-surface px-2 text-sm focus-visible:outline-2 focus-visible:outline-accent">
              <option value="all">All queue statuses</option><option value="pending">Pending</option><option value="review">Under review</option>
            </select>
          </div>
          <div className="max-h-[300px] space-y-1 overflow-y-auto xl:max-h-[calc(100vh-330px)]">
            {shown.length === 0 && <EmptyState icon={ClipboardCheck} title={queue.length ? "No matching reports" : "Queue is clear"} body={queue.length ? "Try a different search or status." : "New reports will appear here."} />}
            {shown.map((i) => (
              <button key={i.id} aria-pressed={selId === i.id} onClick={() => select(i.id)} className={cx('staff-tilt-card flex w-full gap-3 rounded-[14px] border border-l-[3px] p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', selId === i.id ? 'border-accent! bg-accent-soft!' : 'border-line bg-surface hover:bg-surface-2')}>
                <div className="relative shrink-0">
                  <EvidencePhoto src={i.photos[0]} thumbnail className="size-12" />
                  <span className="absolute -right-1 -bottom-1">
                    <CategoryIcon category={i.category} size={20} />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{i.title}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-3">
                    <span className="min-w-0 truncate" title={i.code}>{i.code}</span><span className="shrink-0">{timeAgo(i.createdAt)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <IncidentBadge value={i.status} />
                    {i.danger && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">DANGER</span>}
                    {(i.id === inc?.id ? dups.length > 0 : possibleDuplicates.has(i.id)) ? <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">Possible duplicate</span> : null}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>

        {/* Workspace */}
        {!inc ? (
          <Panel>
            <EmptyState icon={CircleCheck} title="All caught up" body="There are no reports waiting for verification." action={<Button onClick={() => ctx.go('assign')}>Go to dispatch</Button>} />
          </Panel>
        ) : (
          <div key={inc.id} className="min-w-0 space-y-6">
            {/* Header */}
            <div className="staff-tilt-card rounded-[20px] border border-line bg-surface p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all text-[12px] text-ink-3">{inc.code}</span>
                    <IncidentBadge value={inc.status} />
                    {inc.danger && (
                      <span className="flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-bold text-danger">
                        <TriangleExclamationPoint size={12} /> People in danger
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-[24px] leading-tight font-bold tracking-tight">{inc.title}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
                    <CategoryTag category={inc.category} />
                    <span className="flex items-center gap-1">
                      <Clock size={13} /> {fmtDateTime(inc.createdAt)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Users size={13} /> ~{inc.affected} affected · {inc.confirmations} confirmations
                    </span>
                  </div>
                </div>
                <div className="flex w-full flex-wrap gap-3 border-t border-line pt-4 [&>button]:grow sm:[&>button]:grow-0">
                  <Button variant="danger-tinted" icon={XCircle} onClick={() => { setRejectNote(''); setReject(true) }}>
                    Reject
                  </Button>
                  <Button variant="tinted" icon={MessageSquareText} onClick={() => setAskInfo(true)}>
                    Request info
                  </Button>
                  <Button
                    icon={BadgeCheck}
                    className="bg-emerald-700! text-white!"
                    disabled={busy || checking || duplicateReviewRequired}
                    onClick={async () => {
                      if (!await updateReport(inc.id, 'verify')) return
                      toast(`${inc.code} verified`, 'success')
                      setVerified(inc)
                      const n = nextId()
                      if (n) select(n)
                      else setSelId(null)
                    }}
                  >
                    Accept & verify
                  </Button>
                </div>
                {checking ? <p role="status" className="text-xs text-ink-2">Checking for duplicates before verification…</p> : duplicateReviewRequired && (
                  <button type="button" onClick={() => document.getElementById('verification-duplicates')?.focus()} className="text-left text-xs font-medium text-accent underline underline-offset-2">Review the duplicate check and confirm the checklist before accepting.</button>
                )}
              </div>
              {inc.status === 'pending' && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/80 px-4 py-3">
                  <Info size={17} className="text-blue" />
                  <span className="flex-1 text-[13px]">This report is pending. Start a review to update its workspace status.</span>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={async () => {
                    if (await updateReport(inc.id, 'start_review')) toast('Review started', 'success')
                  }}>
                    Start review
                  </Button>
                </div>
              )}
            </div>

            <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-4">
                {/* Photos */}
                <Panel title="Photographs" subtitle={`${inc.photos.length} submitted`} icon={Camera} bodyClass="px-4 pb-4">
                  {inc.photoLoadError && <p role="status" className="mb-3 rounded-lg bg-amber-400 px-3 py-2 text-sm text-slate-950">{inc.photoLoadError}</p>}
                  <div className="group relative overflow-hidden rounded-[16px] bg-surface-2">
                    <EvidencePhoto src={inc.photos[photo]} alt={`${inc.title} photo ${photo + 1}`} fit="cover" className={cx('w-full', inc.photos.length ? 'h-36 sm:h-44' : 'h-20')} />
                    <button disabled={!inc.photos.length} onClick={() => setLightbox(true)} aria-label="Expand photo" className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink shadow-float transition hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:hidden">
                      <Maximize2 size={16} />
                    </button>
                    {inc.photos.length > 0 && <span className="glass-strong absolute bottom-3 left-3 rounded-lg px-2 py-1 text-xs">Photo {Math.min(photo + 1, inc.photos.length)} of {inc.photos.length}</span>}
                  </div>
                  {inc.photos.length > 1 && (
                    <div className="mt-2 flex gap-2 overflow-x-auto p-1">
                      {inc.photos.map((p, i) => (
                        <button key={i} aria-label={`View photo ${i + 1}`} aria-pressed={i === photo} onClick={() => setPhoto(i)} className={cx('h-10 w-16 shrink-0 overflow-hidden rounded-lg ring-2 transition', i === photo ? 'ring-accent' : 'ring-transparent opacity-70 hover:opacity-100')}>
                          <EvidencePhoto src={p} thumbnail className="h-full w-full" />
                        </button>
                      ))}
                    </div>
                  )}
                </Panel>

                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="Report details">
                    <p className="text-[14px] leading-relaxed">{inc.description}</p>
                    <div className="mt-4 flex items-center gap-3 rounded-[14px] bg-surface-2 p-3">
                      <Avatar name={inc.reporter.name} size={38} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-[13px] font-semibold">
                          {inc.reporter.name} {inc.reporter.verified && <BadgeCheck size={14} className="text-success" aria-hidden="true" />}
                        </div>
                        <div className="text-[12px] text-ink-3">{inc.reporter.verified ? 'Verified resident' : 'Unverified reporter'}</div>
                      </div>
                      <Button size="sm" variant="secondary" icon={Phone} onClick={() => (inc.reporter.phone ? window.location.assign('tel:' + inc.reporter.phone.replace(/[^+\d]/g, '')) : toast('No contact number is available'))}>
                        Call
                      </Button>
                    </div>
                  </Panel>
                  <Panel title="Location" icon={MapPin} bodyClass="px-5 pb-5">
                    <div className="relative h-44 overflow-hidden rounded-[14px] ring-1 ring-line">
                      <MapView className="absolute inset-0" markers={[{ id: inc.id, x: inc.x, y: inc.y, category: inc.category, pulse: true }, ...dups.flatMap(({ o }) => o ? [{ id: o.id, x: o.x, y: o.y, category: o.category, dim: true }] : [])]} focus={{ x: inc.x, y: inc.y, zoom: 2.2 }} initialZoom={2.2} landmarks controls={false} />
                    </div>
                    <div className="mt-3 text-[14px] font-semibold">{inc.address}</div>
                    <div className="text-[12px] text-ink-3">
                      {inc.purok}
                      {inc.landmark && ` · near ${inc.landmark}`}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-ink-2">Boundary not verified</span>
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-ink-2">Location selected by reporter</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-ink-2">
                        {inc.lat}, {inc.lng}
                      </span>
                    </div>
                  </Panel>
                </div>
              </div>

              {/* Right rail */}
              <div className="min-w-0 space-y-4">
                {ctx.settings.aiEnabled && inc.ai ? (
                  <section className="staff-tilt-card rounded-[22px] bg-surface p-5 shadow-card ring-1 ring-[#7c5cff]/25">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-[16px] font-semibold">
                        <Sparkles size={17} className="text-[#7c5cff]" /> AI classification
                      </h3>
                      <AIBadge compact />
                    </div>
                    <p className="mt-1 text-[12px] text-ink-3">Suggestion only — requires human verification</p>
                    <div className="mt-4 space-y-2.5">
                      {[{ category: inc.ai.category, confidence: inc.ai.confidence }, ...inc.ai.alts].map((s, i) => (
                        <div key={s.category}>
                          <div className="mb-1 flex items-center justify-between text-[13px]">
                            <span className={cx('flex items-center gap-2', i === 0 ? 'font-semibold' : 'text-ink-2')}>
                              <CategoryIcon category={s.category} size={20} /> {CATEGORIES[s.category].label}
                            </span>
                            <span className="font-semibold tabular">{Math.round(s.confidence * 100)}%</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${s.confidence * 100}%`, background: i === 0 ? '#7c5cff' : 'var(--ink-3)' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    {aiLow && (
                      <div className="mt-3 flex gap-2 rounded-[12px] bg-[#ef8a2b]/10 p-2.5 text-[12px] text-ink-2">
                        <TriangleExclamationPoint size={14} className="mt-0.5 shrink-0 text-[#ef8a2b]" />
                        Below your {ctx.settings.aiThreshold}% confidence threshold. Rely on manual review.
                      </div>
                    )}
                    <div className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
                      <div className="rounded-[12px] bg-surface-2 p-2.5">
                        <div className="text-ink-3">Est. severity</div>
                        <div className="text-[14px] font-semibold">{inc.ai.severity}</div>
                      </div>
                      <div className="rounded-[12px] bg-surface-2 p-2.5">
                        <div className="text-ink-3">Reported as</div>
                        <div className="truncate text-[14px] font-semibold">{CATEGORIES[inc.category].short}</div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {inc.ai.tags.map((t) => (
                        <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                          {t}
                        </span>
                      ))}
                    </div>
                    <p className="mt-3 text-[12px] leading-relaxed text-ink-2 italic">"{inc.ai.summary}"</p>
                    {inc.ai.category !== inc.category ? (
                      <div className="mt-4 rounded-[14px] bg-[#7c5cff]/8 p-3">
                        <div className="text-[12px] font-semibold">Differs from resident's category</div>
                        <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => setApplyAI(inc.ai!.category)}>
                          Review & apply "{CATEGORIES[inc.ai.category].short}"
                        </Button>
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center gap-2 text-[12px] text-ink-2">
                        <CircleCheck size={14} className="text-[#22a06b]" /> Matches the resident's selected category
                      </div>
                    )}
                    <div className="mt-3 border-t border-line pt-3 text-[11px] leading-snug text-ink-3">Classification from the connected AI service; requires human confirmation.</div>
                  </section>
                ) : null}

                <div id="verification-duplicates" tabIndex={-1} className="scroll-mt-4 rounded-[26px] focus-visible:outline-2 focus-visible:outline-accent">
                <Panel title="Possible duplicates" subtitle={`Nearby reports: ${ctx.settings.dupRadius} m · 24 h. Photo history includes older reports and other categories.`} icon={GitMerge} bodyClass="px-3 pb-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" icon={Sparkles} disabled={checking} onClick={() => setMlRetry(value => value + 1)}>
                      {checking ? 'Checking…' : 'Check again'}
                    </Button>
                    <span role="status" className="text-xs text-ink-2">{checking ? 'Checking nearby reports…' : mlResult.matches ? 'ML text check complete' : 'ML unavailable. Using local suggestions.'}</span>
                  </div>
                  <PhotoCheck status={mlResult?.status} count={pairCount} />
                  {!checking && !dups.length && <p className="text-xs text-ink-2">No suggestions from the completed checks.</p>}
                  <div className="space-y-3">
                    {dups.map(({ id, o, d, text, pairs }) => (
                      <article key={id} className="space-y-2 rounded-[14px] border border-line bg-blue-soft p-2.5 text-xs leading-relaxed text-ink">
                        <div className="flex items-start gap-2">
                          {!pairs.length && o && <EvidencePhoto src={o.photos[0]} thumbnail className="size-11" />}
                          <div className="min-w-0 break-words">
                            <h4 className="text-sm font-semibold">{o?.title ?? 'Historical report unavailable'}</h4>
                            {o ? <p>{o.code} · {CATEGORIES[o.category].short} · {d} m · {timeAgo(o.createdAt)}</p> : <p className="break-all">{id}</p>}
                            {o?.status === 'rejected' && <strong>Rejected · reference only</strong>}
                          </div>
                        </div>
                        {text && <p className="tabular-nums">
                          <strong>{text.duplicate_level === 'high' ? 'High similarity' : 'Possible duplicate'}</strong> · Model scores (0–1): overall {text.score.toFixed(2)}, description {text.description_similarity.toFixed(2)}
                          {validScore(text.original_score) && `, before photo adjustment ${text.original_score.toFixed(2)}`}
                          {validScore(text.photo_score) && `, photo ${text.photo_score.toFixed(2)}`}. Not probabilities.
                        </p>}
                        <PhotoComparison source={inc} candidate={o} pairs={pairs} compact />
                        <Button size="sm" variant="secondary" className="w-full" onClick={() => setCompare(id)}>Compare reports</Button>
                      </article>
                    ))}
                  </div>
                </Panel>
                </div>

                <Panel title="Verification checklist" subtitle={`${doneChecks} of ${CHECKS.length} complete`} icon={ShieldCheck}>
                  <progress aria-label="Verification checklist progress" value={doneChecks} max={CHECKS.length} className="mb-3 block h-1.5 w-full overflow-hidden rounded-full border-0 bg-surface-3 appearance-none [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-blue [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-blue dark:[&::-moz-progress-bar]:bg-blue dark:[&::-webkit-progress-value]:bg-blue" />
                  <div className="space-y-2.5">
                    {CHECKS.map((c) => (
                      <label key={c.k} className="flex cursor-pointer items-start gap-2.5 text-[13px]">
                        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-emerald-600" disabled={c.k === 'dup' && checking} checked={!!checks[c.k]} onChange={event => setChecks({ ...checks, [c.k]: event.target.checked })} />
                        <span className={cx(checks[c.k] && 'text-ink-3 line-through')}>{c.l}</span>
                      </label>
                    ))}
                  </div>
                </Panel>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lightbox */}
      {inc && inc.photos.length > 0 && (
        <Modal open={lightbox} onClose={() => setLightbox(false)} width={1100} title={`${inc.code} · Photo ${photo + 1} of ${inc.photos.length}`}>
          <div className="relative">
            <EvidencePhoto src={inc.photos[photo]} alt={`${inc.title} photo ${photo + 1}`} className="h-[65dvh] w-full" />
            {inc.photos.length > 1 && (
              <>
                <button onClick={() => setPhoto((photo - 1 + inc.photos.length) % inc.photos.length)} aria-label="Previous" className="glass-strong absolute top-1/2 left-3 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full shadow-float">
                  <ChevronLeft size={20} />
                </button>
                <button onClick={() => setPhoto((photo + 1) % inc.photos.length)} aria-label="Next" className="glass-strong absolute top-1/2 right-3 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full shadow-float">
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Reject */}
      <Modal
        open={reject}
        onClose={() => setReject(false)}
        title="Reject report"
        subtitle="The resident will be notified with the reason you select."
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-soft text-danger"><XCircle size={20} /></span>}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReject(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (!inc) return
                const rejectionReason = `${reason}${rejectNote ? ` — ${rejectNote}` : ''}`
                if (!await updateReport(inc.id, 'reject', rejectionReason)) return
                toast(`${inc.code} rejected`)
                setReject(false)
                setRejectNote('')
                const n = nextId()
                if (n) select(n)
                else setSelId(null)
              }}
            >
              Reject report
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Reason">
            <select value={reason} onChange={(e) => setReason(e.target.value)} className="h-9 w-full rounded-lg border border-line-2 bg-surface px-2 text-sm focus-visible:outline-2 focus-visible:outline-accent">
              {REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Note to resident (optional)">
            <TextArea rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Explain what was found or what's needed…" />
          </Field>
        </div>
      </Modal>

      {/* Ask info */}
      <Modal
        open={askInfo}
        onClose={() => setAskInfo(false)}
        title="Request more information"
        subtitle={inc ? `Messaging unavailable for ${inc.reporter.name}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAskInfo(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setAskInfo(false)
                
                toast('Messaging is not connected')
              }}
            >
              Send request
            </Button>
          </>
        }
      >
        <TextArea aria-label="Message to resident" rows={4} value={askMsg} onChange={(e) => setAskMsg(e.target.value)} />
      </Modal>

      {/* Apply AI */}
      <Modal
        open={!!applyAI}
        onClose={() => setApplyAI(null)}
        title="Apply AI-suggested category?"
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7c5cff]/12 text-[#7c5cff]"><Sparkles size={20} /></span>}
        footer={
          <>
            <Button variant="ghost" onClick={() => setApplyAI(null)}>
              Keep original
            </Button>
            <Button
              onClick={() => {
                if (!inc || !applyAI) return
                updateIncident(inc.id, { category: applyAI })
                addAudit({ actor: ctx.user.name, role: 'official', action: `Applied AI category suggestion → ${CATEGORIES[applyAI].label} (human-confirmed)`, type: 'ai', target: inc.code })
                toast('Category updated after your confirmation', 'success')
                setApplyAI(null)
              }}
            >
              I've verified — apply
            </Button>
          </>
        }
      >
        {inc && applyAI && (
          <div className="space-y-3 text-[14px] text-ink-2">
            <div className="flex items-center gap-3 rounded-[14px] bg-surface-2 p-3">
              <CategoryIcon category={inc.category} size={32} />
              <ArrowRight size={16} />
              <CategoryIcon category={applyAI} size={32} />
              <span className="font-semibold text-ink">
                {CATEGORIES[inc.category].label} → {CATEGORIES[applyAI].label}
              </span>
            </div>
            <p>Please confirm you have personally reviewed the photos and description. This change will be recorded in the audit log under your name.</p>
          </div>
        )}
      </Modal>

      {/* Compare */}
      <Modal open={!!comparison} onClose={() => setCompare(null)} width={860} title="Compare reports" subtitle={compare && inc ? `${comparison?.d} m apart · ${Math.round(Math.abs(compare.createdAt.getTime() - inc.createdAt.getTime()) / 60000)} min apart` : 'Historical report unavailable'}
              footer={<><Button variant="ghost" onClick={() => setCompare(null)}>Close comparison</Button>{compare && compare.status !== 'rejected' && <Button variant="secondary" icon={GitMerge} disabled={busy || checking} onClick={() => {
                setReason(REJECT_REASONS[0])
                setRejectNote(`Keep ${compare.code} as the primary report.`)
                setCompare(null)
                setReject(true)
              }}>Keep matched report</Button>}</>}>
        {comparison && inc && (
          <div className="space-y-3">
            {limited && <PhotoCheck status={mlResult?.status} count={comparison.pairs.length} />}
            {compare?.status === 'rejected' && <p className="rounded-xl bg-[#fff1ce] p-3 text-sm text-[#653909]">Rejected report · compare evidence only. This report cannot be the primary.</p>}
            <PhotoComparison key={comparison.id} source={inc} candidate={compare} pairs={comparison.pairs} />
            <div className="grid gap-4 md:grid-cols-2">
            {[inc, compare].map((x, i) => x ? (
              <div key={x.id} className="rounded-[18px] bg-surface-2 p-3">
                <div className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">{i === 0 ? 'Current report' : 'Possible duplicate'}</div>
                {!comparison.pairs.length && <EvidencePhoto src={x.photos[0]} alt={`${x.title} evidence photo`} className="aspect-video w-full" />}
                <div className="text-xs text-ink-2">{CATEGORIES[x.category].label} · {x.status}</div>
                <div className="mt-3 text-[15px] font-semibold">{x.title}</div>
                <div className="text-[12px] text-ink-3">
                  <span className="block break-all">{x.code}</span>{x.reporter.name} · {fmtDateTime(x.createdAt)}
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-2"><MapPin size={14} className="mt-px shrink-0" />{x.address || 'Address not provided'}</p>
                <p className="mt-2 text-[13px] text-ink-2">{x.description || 'No description provided.'}</p>
              </div>
            ) : <p key={comparison.id} className="text-sm text-ink-2">Matched report not available in this feed.</p>)}
            </div>
          </div>
        )}
      </Modal>

      {/* After verify */}
      <Modal
        open={!!verified}
        onClose={() => setVerified(null)}
        width={440}
        title="Report verified"
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-soft text-blue"><BadgeCheck size={20} /></span>}
        footer={
          <>
            <Button variant="ghost" onClick={() => setVerified(null)}>
              Continue reviewing
            </Button>
            <Button iconRight={ArrowRight} onClick={() => verified && ctx.go('assign', verified.id)}>
              Assess & dispatch
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-2">{verified?.title} is now verified. Set its priority and assign a responder next.</p>
      </Modal>
    </>
  )
}
