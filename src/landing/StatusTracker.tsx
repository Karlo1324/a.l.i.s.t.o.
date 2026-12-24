import { useState } from 'react'
import { Check } from 'lucide-react'
import { WaveLines } from '../components/WaveLines'
import { STATUSES, STATUS_FLOW } from '../data/meta'
import { cx } from '../lib/format'

const ARC = 2 * Math.PI * 88 * .75 // the dial is three quarters of a circle

/** The app's report-status dial. Choosing a stage shows what it means. */
export function StatusTracker() {
  const [stage, setStage] = useState(3)
  const done = (stage + 1) / STATUS_FLOW.length
  return <div className="landing-reveal grid overflow-hidden rounded-[28px] border border-line bg-surface shadow-card lg:grid-cols-[1fr_1.15fr]">
    <div className="relative isolate grid content-center justify-items-center overflow-hidden bg-linear-to-br from-[#a30d1c] via-[#c8102e] to-[#e0303f] px-6 py-10 text-white">
      <WaveLines className="absolute inset-0 -z-10 size-full opacity-70" />
      <div className="relative grid place-items-center">
        <svg aria-hidden="true" viewBox="0 0 200 200" className="size-60 rotate-[135deg]" fill="none" strokeWidth="10" strokeLinecap="round">
          <circle cx="100" cy="100" r="88" stroke="#fff" strokeOpacity=".28" strokeDasharray={`${ARC} 999`} />
          <circle cx="100" cy="100" r="88" stroke="#fff" strokeDasharray={`${ARC * done} 999`} className="transition-[stroke-dasharray] duration-700 ease-out" />
        </svg>
        <div className="absolute text-center" aria-live="polite">
          <p className="text-5xl font-extrabold tracking-tight tabular-nums">{Math.round(done * 100)}%</p>
          <p className="mt-1 text-sm font-semibold">{STATUSES[STATUS_FLOW[stage]].label}</p>
          <p className="text-xs">Stage {stage + 1} of {STATUS_FLOW.length}</p>
        </div>
      </div>
      <p className="text-xs font-medium">Example report</p>
    </div>
    <ol className="p-3 sm:p-5">
      {STATUS_FLOW.map((status, index) => <li key={status}>
        <button type="button" aria-pressed={index === stage} onClick={() => setStage(index)}
          className={cx('flex min-h-14 w-full items-center gap-4 rounded-2xl px-3 py-2.5 text-left transition-colors', index === stage ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
          <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors', index <= stage ? 'bg-accent text-accent-ink' : 'bg-surface-3 text-ink-2')}>
            {index < stage ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : index + 1}
          </span>
          <span><strong className="block text-base text-head">{STATUSES[status].label}</strong><span className="block text-sm text-ink-2">{STATUSES[status].desc}</span></span>
        </button>
      </li>)}
    </ol>
  </div>
}
