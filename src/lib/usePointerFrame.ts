import { useEffect, useRef, type PointerEvent } from 'react'

export type PointerSample<T extends HTMLElement> = Pick<PointerEvent<T>, 'currentTarget' | 'target' | 'clientX' | 'clientY' | 'pointerType' | 'buttons'>

export function usePointerFrame<T extends HTMLElement>(move: (sample: PointerSample<T>) => void, reset: (element: T) => void) {
  const frame = useRef<number | null>(null)
  const latest = useRef<PointerSample<T> | null>(null)
  function cancel() {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    latest.current = null
  }
  useEffect(() => cancel, [])
  function leave(event: PointerEvent<T>) {
    cancel()
    reset(event.currentTarget)
  }
  function onPointerMove({ currentTarget, target, clientX, clientY, pointerType, buttons }: PointerEvent<T>) {
    // React clears currentTarget after dispatch. Keep only the newest sample.
    latest.current = { currentTarget, target, clientX, clientY, pointerType, buttons }
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      const sample = latest.current
      latest.current = null
      if (sample?.currentTarget.isConnected) move(sample)
    })
  }
  return { onPointerMove, onPointerLeave: leave, onPointerCancel: leave }
}
