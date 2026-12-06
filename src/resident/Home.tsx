import { BroadcastFeed } from './BroadcastFeed'
import { ThemeToggle } from '../components/ThemeToggle'
import { WeatherForecast } from '../components/WeatherForecast'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Check, ChevronRight, Copy, Inbox, MapPin, Phone, Plus, ShieldCheck, X } from 'lucide-react'
import { Button, CategoryIcon, EmptyState, IconButton, Sheet, StatusPill } from '../components/ui'
import { Switch } from './ResidentControls'
import { MapView } from '../components/Map'
import type { Announcement } from '../data/records'
import { useStore } from '../store'
import { supabase } from '../lib/supabase'
import { getCachedProfilePhoto, getCachedProfilePhotoForUser, loadProfilePhoto } from '../lib/profilePhotoCache'
import type { MyProfileArea } from '../lib/staffAuth'
import { Screen, useNav } from './common'
import UseAnimations from 'react-useanimations'
import notification4 from 'react-useanimations/lib/notification4'

export const LEVEL: Record<Announcement['level'], { color: string; label: string }> = {
  critical: { color: '#e5372a', label: 'Critical' }, warning: { color: '#ef8a2b', label: 'Warning' },
  info: { color: '#3b6ef0', label: 'Advisory' }, community: { color: '#22a06b', label: 'Community' },
}

export function Home() {
  const nav = useNav()
  const { resident, signedIn, incidents, residentNotifs } = useStore()
  const [showResidentId, setShowResidentId] = useState(false)
  const [residentPhotoUrl, setResidentPhotoUrl] = useState(() => getCachedProfilePhotoForUser(resident.id) || '')
  const [copiedId, setCopiedId] = useState(false)
  const [residentArea, setResidentArea] = useState<MyProfileArea | null>(null)
  const [areaLoading, setAreaLoading] = useState(false)
  const mine = incidents.filter((i) => i.reporter.id === resident.id && !['resolved','rejected'].includes(i.status))
  const unread = residentNotifs.filter((n) => !n.read).length
  useEffect(() => {
    if (!signedIn) { setResidentPhotoUrl(''); return }
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      const token = data.session?.access_token
      if (!token) { if (active) setResidentPhotoUrl(''); return }
      const cached = getCachedProfilePhoto(token)
      if (cached && active) setResidentPhotoUrl(cached)
      return loadProfilePhoto(token).then(photoUrl => {
        if (active) setResidentPhotoUrl(photoUrl || '')
      })
    }).catch(() => { if (active) setResidentPhotoUrl('') })
    return () => { active = false }
  }, [signedIn, resident.id, showResidentId])
  useEffect(() => {
    if (!showResidentId) return
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setShowResidentId(false)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showResidentId])
  useEffect(() => {
    if (!showResidentId) return
    let active = true
    setAreaLoading(true)
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession()
        const token = data.session?.access_token
        if (!token) throw new Error('Resident session unavailable.')
        const { getMyProfileArea } = await import('../lib/staffAuth')
        const area = await getMyProfileArea(token)
        if (active) setResidentArea(area)
      } catch {
        if (active) setResidentArea(null)
      } finally {
        if (active) setAreaLoading(false)
      }
    })()
    return () => { active = false }
  }, [showResidentId])
  async function copyResidentId() {
    try {
      await navigator.clipboard.writeText(resident.id)
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 1800)
    } catch {
      setCopiedId(false)
    }
  }
  return <Screen title="Home" right={<div className="flex items-center gap-2"><ThemeToggle compact /><button type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => nav.push({name:'notifications'})} className="relative grid size-9 place-items-center rounded-full border border-[var(--line-2)] bg-surface text-ink-2 transition hover:text-ink"><UseAnimations animation={notification4} size={24} strokeColor="currentColor" autoplay={unread > 0} /><span className="sr-only">Notifications</span>{unread > 0 && <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-danger"/>}</button></div>}>
    <div className="space-y-6 px-4">
      <button type="button" onClick={() => signedIn && setShowResidentId(true)} disabled={!signedIn} aria-label={signedIn ? 'View your resident ID' : 'Sign in to view your resident ID'} className="group flex w-full items-center gap-3 rounded-2xl border border-line-2 bg-surface-2 p-3.5 text-left transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default">
        <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface text-base font-bold text-ink" aria-hidden="true">{residentPhotoUrl && signedIn ? <img src={residentPhotoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : (signedIn ? resident.name : 'G').trim().charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold text-ink">{signedIn ? resident.name : 'Guest'}</span>
          <span className="mt-1 flex items-center gap-1 text-xs text-ink-2"><MapPin size={12} className="shrink-0" /> Tap to view resident ID</span>
        </span>
        {signedIn && <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success"><ShieldCheck size={13} /> Resident</span>}
      </button>
      {showResidentId && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#071126]/55 p-4 backdrop-blur-sm animate-fade-in" onMouseDown={event => {
          if (event.target === event.currentTarget) setShowResidentId(false)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="resident-id-title" className="w-full max-w-sm overflow-hidden rounded-[26px] border border-line bg-surface shadow-pop animate-pop">
            <header className="flex items-center justify-between px-5 pt-4">
              <span className="text-[11px] font-bold tracking-[0.16em] text-ink-3">A.L.I.S.T.O. · RESIDENT ID</span>
              <button type="button" onClick={() => setShowResidentId(false)} aria-label="Close resident ID" className="grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"><X size={18} /></button>
            </header>
            <div className="px-5 pb-5 pt-3">
              <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface-2 p-4">
                <span className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface text-2xl font-bold text-ink shadow-sm" aria-hidden="true">{residentPhotoUrl ? <img src={residentPhotoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : resident.name.trim().charAt(0).toUpperCase()}</span>
                <div className="min-w-0"><h2 id="resident-id-title" className="truncate text-xl font-bold">{resident.name}</h2><p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-ink-2"><ShieldCheck size={15} className="text-ink-3" /> Resident account</p></div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-surface-2 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Barangay</p><p className="mt-1 text-sm font-semibold">{areaLoading ? 'Loading…' : residentArea?.barangay_name || 'Not assigned'}</p>{residentArea?.municipality && <p className="mt-0.5 text-xs text-ink-3">{residentArea.municipality}{residentArea.province ? `, ${residentArea.province}` : ''}</p>}</div>
                <div className="rounded-xl bg-surface-2 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Member since</p><p className="mt-1 text-sm font-semibold">{resident.memberSince ? new Date(resident.memberSince).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '—'}</p></div>
                <div className="col-span-2 rounded-xl bg-surface-2 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Contact</p><p className="mt-1 break-words text-sm font-medium">{resident.phone || resident.email || 'No contact information on file'}</p>{resident.phone && resident.email && <p className="mt-0.5 break-words text-xs text-ink-3">{resident.email}</p>}</div>
                {(resident.address || resident.purok) && <div className="col-span-2 rounded-xl bg-surface-2 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Address</p><p className="mt-1 text-sm font-medium">{[resident.purok, resident.address].filter(Boolean).join(', ')}</p></div>}
              </div>
              <div className="mt-3 rounded-xl border border-dashed border-line-2 bg-surface-2 p-3">
                <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Account ID</p><code className="mt-1 block break-all text-xs font-medium text-ink">{resident.id}</code></div><button type="button" onClick={() => void copyResidentId()} aria-label="Copy account ID" className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-ink-2 ring-1 ring-line hover:text-accent">{copiedId ? <Check size={16} className="text-success" /> : <Copy size={16} />}</button></div>
                {copiedId && <p role="status" className="mt-1 text-xs text-success">Account ID copied</p>}
              </div>
              <p className="mt-3 text-center text-[11px] text-ink-3">Keep your account ID private.</p>
            </div>
          </section>
        </div>, document.body,
      )}
      <Button size="lg" className="w-full rounded-2xl shadow-card" icon={Plus} iconRight={ChevronRight} onClick={() => nav.push({name:'report'})}>Report an incident</Button>
      {signedIn && <WeatherForecast key={`weather-${resident.id}`} />}
      {signedIn && <BroadcastFeed key={`broadcasts-${resident.id}`} title="Barangay broadcasts" />}
      <section aria-labelledby="active-reports-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div><h2 id="active-reports-title" className="text-lg font-bold tracking-tight">Your active reports</h2><p className="mt-0.5 text-xs text-ink-3">Track the latest updates on your reports</p></div>
          {mine.length > 0 && <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2 ring-1 ring-line">{mine.length}</span>}
        </div>
        {!mine.length ? <EmptyState icon={Inbox} title="No active reports" /> : <div className="space-y-2.5">
          {mine.map(report => <button key={report.id} type="button" onClick={() => nav.push({name:'reportDetail',id:report.id})} aria-label={`View ${report.title}, ${report.status}`} className="group flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition hover:border-accent/40 hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99]">
            <CategoryIcon category={report.category} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{report.title || 'Incident report'}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3"><span>{report.code}</span><span aria-hidden="true">·</span><span className="inline-flex items-center gap-1"><CalendarDays size={12} />{report.createdAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span></span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-2"><StatusPill status={report.status} size="sm" /><ChevronRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
          </button>)}
        </div>}
      </section>
      <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line"><MapView className="h-52" interactive={false} controls={false} autoLocate followLocation markers={incidents.filter((i) => !['resolved','rejected'].includes(i.status)).map((i) => ({id:i.id,x:i.x,y:i.y,category:i.category}))} /><Button variant="ghost" className="w-full" onClick={() => nav.setTab('map')}>Open incident map</Button></section>

    </div>
  </Screen>
}

export function HotlinesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Emergency contacts"><div className="space-y-3 py-3"><div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3"><div className="min-w-0 flex-1"><div className="font-semibold">Digos Police</div><div className="text-sm text-ink-2">0939 924 0779</div></div><a href="tel:09399240779" aria-label="Call Digos Police" className="grid size-10 place-items-center rounded-full bg-danger text-white"><Phone size={18} /></a></div><p className="text-xs text-ink-3">For immediate danger, call emergency services first.</p></div></Sheet>
}

export function GoBagSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState(['Drinking water','Ready-to-eat food','Flashlight & batteries','First aid kit & medicines','Important documents','Power bank','Whistle & raincoat'].map((label) => ({label,done:false})))
  return <Sheet open={open} onClose={onClose} title="Go Bag checklist"><div className="space-y-3">{items.map((item,i) => <div key={item.label} className="flex items-center justify-between gap-3 py-2"><span>{item.label}</span><Switch checked={item.done} label={item.label} onChange={(done) => setItems((list) => list.map((x,j) => i===j?{...x,done}:x))} /></div>)}</div></Sheet>
}
