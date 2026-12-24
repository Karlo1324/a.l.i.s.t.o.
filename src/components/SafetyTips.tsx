import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { cx } from '../lib/format'

const TIPS = [
  'Never walk or drive through floodwater. Just 15 cm of fast-moving water can knock an adult over.',
  'Feel an earthquake? Drop, cover, and hold on until the shaking stops.',
  'Keep a three-day go bag ready: water, food, medicine, a flashlight, and copies of your IDs.',
  'See a fallen power line? Stay at least 10 metres away and warn others. Treat it as live.',
  'New cracks in a slope or tilting trees can mean a landslide is coming. Leave early.',
  'Never pour water on an oil fire. Turn off the heat and cover the pan with a lid.',
  'Caught in smoke? Stay low, get out, and close doors behind you to slow the fire.',
  'If you can hear thunder, lightning can reach you. Wait 30 minutes after the last rumble.',
  'Run generators outside, far from windows. Carbon monoxide has no smell and can kill.',
  'Choose a family meeting place now, before an emergency makes it hard to call each other.',
  'Clear drains and gutters before heavy rain. Blocked drains turn a downpour into a flood.',
  'Reporting an incident? Get to safety first, then share the exact location and a clear photo.',
  'In a life-threatening emergency, call 911 first. File the report once you are safe.',
]
const WORD_MS = 190
const READ_MS = 6000 // how long a finished tip stays up
const GONE_MS = 4000 // how long the bubble stays away

function nextTip(current: number) {
  return (current + 1 + Math.floor(Math.random() * (TIPS.length - 1))) % TIPS.length // never repeats itself
}

/** Speech bubble beside the sign-in mascot. onTalk drives his mouth; bump `skip` to jump to another tip. */
export function SafetyTips({ quiet, skip, onTalk, className }: { quiet: boolean; skip: number; onTalk: (talking: boolean) => void; className?: string }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length))
  const [shown, setShown] = useState(0)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const bubble = useRef<HTMLDivElement>(null)
  const words = TIPS[tip].split(' ')
  const done = shown >= words.length

  useEffect(() => {
    if (!skip) return
    setTip(nextTip)
    setShown(0)
    setPaused(false)
    setVisible(true)
  }, [skip])

  useEffect(() => {
    if (done || quiet || paused) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(Infinity); return }
    // Wait for his entrance (or a breath) before the first word.
    const timer = setTimeout(() => setShown(value => value + 1), shown ? WORD_MS : 900)
    return () => clearTimeout(timer)
  }, [shown, done, quiet, paused])

  useEffect(() => {
    if (!done || quiet || paused) return
    const timer = setInterval(() => {
      if (visible) {
        if (!bubble.current?.matches(':hover, :focus-within')) setVisible(false) // still being read otherwise
        return
      }
      if (document.hidden || document.activeElement instanceof HTMLInputElement) return // do not distract someone filling in the form
      setTip(nextTip)
      setShown(0)
      setVisible(true)
    }, visible ? READ_MS : GONE_MS)
    return () => clearInterval(timer)
  }, [done, quiet, paused, visible])

  // Pops in with the first word.
  const open = visible && !quiet && (shown > 0 || paused)
  useEffect(() => {
    const mascot = (bubble.current?.closest('[data-mascot-scene]') ?? document).querySelector('.mascot')
    const face = mascot?.querySelector('.mascot-face')
    if (!open || !mascot || !face || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0, x = 0, y = 0
    const limit = (value: number, most: number) => Math.max(-most, Math.min(most, value))
    // His outer box never moves, so the face's offset from it is every lean, breath and hop added up.
    const follow = () => {
      const rest = mascot.getBoundingClientRect(), now = face.getBoundingClientRect()
      x += (limit(now.left + now.width / 2 - rest.left - rest.width / 2, 28) - x) * .22
      y += (limit(now.top + now.height / 2 - rest.top - rest.height / 2, 64) - y) * .22
      bubble.current!.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`
      bubble.current!.style.rotate = `${(x * .09).toFixed(2)}deg`
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [open])

  const talking = shown > 0 && !done && !quiet && !paused
  useEffect(() => onTalk(talking), [talking, onTalk])

  return <div ref={bubble} inert={!open} data-open={open || undefined} className={cx('tip-bubble rounded-2xl bg-white p-3.5 text-[#191d29] shadow-xl shadow-black/25 @4xl:p-4', className)}>
    <div className="mb-1 flex items-center justify-between gap-2">
      <p className="text-xs font-bold text-[#c82032]">Safety tip</p>
      <button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Resume safety tips' : 'Pause safety tips'}
        className="relative grid size-6 place-items-center rounded-full text-[#565e6d] before:absolute before:-inset-2 hover:bg-black/5">
        {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
      </button>
    </div>
    <p className="sr-only">{TIPS[tip]}</p>
    {/* Unspoken words keep their space, so the bubble does not resize while he talks. */}
    <p aria-hidden="true" className="text-[13px] leading-snug font-medium @5xl:text-[15px]">{words.map((word, index) =>
      <span key={tip + '-' + index} className={cx('transition-opacity duration-150', index < shown || paused ? 'opacity-100' : 'opacity-0')}>{word} </span>)}</p>
  </div>
}
