import { useEffect, useRef } from 'react'
import { cx } from '../lib/format'
import body from '../assets/mascot/body.webp'
import eye from '../assets/mascot/eye.webp'
import helmet from '../assets/mascot/helmet.webp'
import mouth from '../assets/mascot/mouth.webp'
import './Mascot.css'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Decorative sign-in character. Position, size and tilt (a `rotate` utility) come from className. */
export function Mascot({ busy, upset, talking, onPoke, className }: { busy: boolean; upset: boolean; talking: boolean; onPoke: () => void; className?: string }) {
  const root = useRef<HTMLSpanElement>(null)
  const act = useRef<HTMLSpanElement>(null)
  const hat = useRef<HTMLImageElement>(null)
  const smile = useRef<HTMLImageElement>(null)
  const poked = useRef(onPoke)
  poked.current = onPoke

  useEffect(() => {
    const mascot = root.current!
    let frame = 0
    let lastMove = 0

    const look = (x: number, y: number) => {
      mascot.style.setProperty('--look-x', x.toFixed(3))
      mascot.style.setProperty('--look-y', y.toFixed(3))
    }
    const lookAt = (x: number, y: number) => {
      const box = mascot.getBoundingClientRect()
      const dx = x - (box.left + box.right) / 2
      const dy = y - (box.top + box.height * .42)
      // He is tilted, so turn the screen direction into his own axes. Full turn is reached 260px away.
      const tilt = -parseFloat(getComputedStyle(mascot).rotate) * Math.PI / 180 || 0
      const reach = Math.max(260, Math.hypot(dx, dy))
      look((dx * Math.cos(tilt) - dy * Math.sin(tilt)) / reach, (dx * Math.sin(tilt) + dy * Math.cos(tilt)) / reach)
    }
    const lookAtField = (field: Element) => {
      const box = field.getBoundingClientRect()
      lookAt(box.left + box.width / 3, box.top + box.height / 2)
    }
    const hop = (height = 9) => {
      if (still()) return
      act.current?.animate([
        { transform: 'none' },
        { transform: 'scale(1.09, .88)', offset: .18, easing: 'cubic-bezier(.2,.8,.4,1)' },
        { transform: `translateY(-${height}%) scale(.95, 1.07)`, offset: .46, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: 'scale(1.1, .87)', offset: .7 },
        { transform: 'scale(.98, 1.03)', offset: .85 },
        { transform: 'none' },
      ], { duration: 720 })
      hat.current?.animate([
        { transform: 'none', offset: .3 },
        { transform: `translateY(-${height * 1.5}%) rotate(-5deg)`, offset: .62 },
        { transform: 'translateY(2%) rotate(2deg)', offset: .8 },
        { transform: 'translateY(-2%)', offset: .9 },
        { transform: 'none' },
      ], { duration: 820, easing: 'ease-in-out' })
      smile.current?.animate([{ transform: 'none' }, { transform: 'scale(1.55, 1.8)', offset: .3 }, { transform: 'scale(1.4, 1.5)', offset: .8 }, { transform: 'none' }], { duration: 1100, easing: 'ease-out' })
    }

    // Shuts his eyes while a hidden password is being typed; peeks with one eye when it is shown.
    const watchField = () => requestAnimationFrame(() => {
      const field = document.activeElement
      const secret = field instanceof HTMLInputElement && field.name === 'password'
      mascot.dataset.eyes = !secret ? 'open' : field.type === 'password' ? 'shut' : 'peek'
      if (secret && !still()) look(-.75, .35)
      else if (field instanceof HTMLInputElement && !still()) lookAtField(field)
    })
    const onMove = (event: PointerEvent) => {
      lastMove = Date.now()
      if (mascot.dataset.eyes === 'shut' || still()) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => lookAt(event.clientX, event.clientY))
    }
    const onPress = (event: PointerEvent) => {
      const box = mascot.getBoundingClientRect()
      const hit = event.clientX > box.left && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom
      if (hit && event.target instanceof Element && !event.target.closest('form, button, a')) {
        hop(13)
        poked.current()
      }
    }
    const onType = () => {
      lastMove = Date.now()
      if (!still()) act.current?.animate([{ transform: 'none' }, { transform: 'scale(1.015, .975)' }, { transform: 'none' }], 170)
    }
    // Nobody around: glance about, and hop now and then.
    const bored = window.setInterval(() => {
      if (still() || document.hidden || Date.now() - lastMove < 3500 || mascot.dataset.eyes === 'shut') return
      if (Math.random() < .18) hop(6)
      look(Math.random() * 1.8 - .9, Math.random() * 1.2 - .6)
    }, 2400)

    if (!still()) act.current?.animate([
      { transform: 'translateY(75%)' },
      { transform: 'translateY(-7%) scale(.96, 1.05)', offset: .55 },
      { transform: 'scale(1.05, .93)', offset: .76 },
      { transform: 'none' },
    ], { duration: 950, easing: 'ease-out' })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onPress)
    document.addEventListener('focusin', watchField)
    document.addEventListener('focusout', watchField)
    document.addEventListener('click', watchField)
    document.addEventListener('input', onType)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(bored)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onPress)
      document.removeEventListener('focusin', watchField)
      document.removeEventListener('focusout', watchField)
      document.removeEventListener('click', watchField)
      document.removeEventListener('input', onType)
    }
  }, [])

  useEffect(() => {
    if (upset && !still()) act.current?.animate(
      [0, -5, 5, -4, 4, -2, 0].map(angle => ({ transform: `translateX(${angle / 2}%) rotate(${angle}deg)` })), { duration: 620, easing: 'ease-in-out' })
  }, [upset])

  return <span ref={root} aria-hidden="true" data-mood={busy ? 'busy' : upset ? 'upset' : undefined} data-talking={talking || undefined} className={cx('mascot', className)}>
    <span className="mascot-lean">
      <span className="mascot-breathe">
        <span ref={act} className="mascot-act">
          <img src={body} alt="" className="mascot-body" />
          <span className="mascot-face">
            <span className="mascot-eye"><img src={eye} alt="" /></span>
            <span className="mascot-eye"><img src={eye} alt="" /></span>
            <span className="mascot-mouth"><img ref={smile} src={mouth} alt="" /></span>
            <svg className="mascot-talk" viewBox="0 0 100 80">
              <defs><clipPath id="mascot-talk-shape"><path d="M8 14Q50 26 92 14Q98 14 96 24Q86 76 50 76Q14 76 4 24Q2 14 8 14Z" /></clipPath></defs>
              <g clipPath="url(#mascot-talk-shape)"><rect width="100" height="80" fill="#160206" /><ellipse cx="50" cy="74" rx="30" ry="22" fill="#ff5a5f" /><ellipse cx="42" cy="62" rx="9" ry="4" fill="#ff9a9c" opacity=".7" /></g>
              <path d="M8 14Q50 26 92 14Q98 14 96 24Q86 76 50 76Q14 76 4 24Q2 14 8 14Z" fill="none" stroke="#0a0002" strokeWidth="5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="mascot-helmet"><img ref={hat} src={helmet} alt="" /></span>
        </span>
      </span>
    </span>
  </span>
}
