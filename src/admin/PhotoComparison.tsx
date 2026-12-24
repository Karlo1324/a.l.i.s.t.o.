import { useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import type { Incident } from '../data/records'
import { EvidencePhoto } from './EvidencePhoto'

export type PhotoMatch = {
  candidate_id: string
  source_image_id: string
  candidate_image_id: string
  exact_match: boolean
  distance: number | null
}

export type PhotoStatus = 'ready' | 'incomplete' | 'unavailable' | 'no_photos'

type PhotoReport = Incident & { photoIds?: string[] }

export function matchedPhoto(report: PhotoReport | undefined, id: string) {
  const index = report?.photoIds?.indexOf(id) ?? -1
  return index < 0 ? undefined : report?.photos[index]
}

export function PhotoCheck({ status, count }: { status?: PhotoStatus; count: number }) {
  const warning = status === 'incomplete' || status === 'unavailable'
  const message = {
    ready: count ? 'Photo history checked' : 'No matching photos found in report history',
    incomplete: 'Photo check incomplete. Some matches may be missing.',
    unavailable: 'Photo check unavailable. Review evidence manually or retry.',
    no_photos: 'No photos to compare for this report.',
  }
  return <div role="status" className={`mb-3 rounded-xl border p-3 text-xs leading-relaxed ${warning ? 'border-[#d4ac62] bg-[#fff1ce] text-[#653909]' : 'border-[#aacfc9] bg-[#e1f5ef] text-[#17483f]'}`}>
    <strong>{status ? message[status] : 'Checking photo history…'}</strong>
    {count > 0 && <p>{count} matched photo {count === 1 ? 'pair' : 'pairs'} across report history. A shared photo alone does not prove a duplicate.</p>}
  </div>
}

export function PhotoComparison({ source, candidate, pairs, compact = false }: {
  source: PhotoReport
  candidate?: PhotoReport
  pairs: PhotoMatch[]
  compact?: boolean
}) {
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState<number | null>(null)
  const pair = pairs[index] ?? pairs[0]
  if (!pair) return null
  const controls = 'rounded-lg border border-[#9386b5] bg-white px-2 py-1.5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#382958] disabled:opacity-50'
  const sides = [
    { label: 'Current report', report: source, id: pair.source_image_id },
    { label: 'Matched report', report: candidate, id: pair.candidate_image_id },
  ]
  return <section aria-label="Matched evidence" className="rounded-xl border border-[#cbbde7] bg-[#f1ecff] p-2.5 text-xs text-[#382958]">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2" aria-live="polite">
      <strong className="rounded-md bg-[#e0d5fa] px-2 py-1">{pair.exact_match ? 'Exact photo match' : 'Visually similar photos'}</strong>
      {!pair.exact_match && pair.distance !== null && <span>Image distance: {pair.distance} (lower is closer)</span>}
      {pairs.length > 1 && (compact ? <span>{pairs.length} matched pairs</span> : <div className="flex items-center gap-2">
        <button type="button" className={controls} disabled={!index} onClick={() => setIndex(index - 1)}>Previous pair</button>
        {index + 1} of {pairs.length}
        <button type="button" className={controls} disabled={index >= pairs.length - 1} onClick={() => setIndex(index + 1)}>Next pair</button>
      </div>)}
    </div>
    <div className="grid grid-cols-2 gap-2">
      {sides.map(({ label, report, id }, i) => {
        const src = matchedPhoto(report, id)
        const large = expanded === i
        const size = large ? 'h-[55dvh]' : compact ? 'h-24' : 'h-52'
        return <figure key={label} className={large ? 'col-span-2 min-w-0' : 'min-w-0'}>
          <figcaption className="mb-1 font-semibold">{label}</figcaption>
          {src ? <EvidencePhoto src={src} alt={`${label} ${report?.code} matched evidence`} className={`${size} w-full`} /> :
            <div className={`${size} grid place-items-center rounded-xl bg-white p-2 text-center`}>Matched photo unavailable or private</div>}
          {!compact && src && <button type="button" aria-pressed={large} aria-label={`${large ? 'Reduce' : 'Enlarge'} ${label.toLowerCase()} photo`} className={`${controls} mt-2 inline-flex items-center gap-1`} onClick={() => setExpanded(large ? null : i)}>
            {large ? <Minimize2 size={14} /> : <Maximize2 size={14} />}{large ? 'Reduce' : 'Enlarge'}
          </button>}
        </figure>
      })}
    </div>
  </section>
}
