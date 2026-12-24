import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** Moves focus into an open dialog, keeps Tab inside it, and restores focus on close. Put the ref on a tabIndex={-1} panel. */
export function useDialogFocus(open: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = ref.current
    if (!open || !panel) return
    const previous = document.activeElement as HTMLElement | null
    // preventScroll: sheets start off-screen, and focusing them would scroll their clipped parent.
    if (!panel.contains(previous)) panel.focus({ preventScroll: true })
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.getClientRects().length)
      const first = items[0]
      const last = items.at(-1)
      const active = document.activeElement
      if (event.shiftKey ? active === first || active === panel : active === last || !first) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
    panel.addEventListener('keydown', trap)
    return () => {
      panel.removeEventListener('keydown', trap)
      previous?.focus({ preventScroll: true })
    }
  }, [open])
  return ref
}
