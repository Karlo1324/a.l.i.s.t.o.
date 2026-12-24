import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Radio, X } from 'lucide-react'
import { Button, Field, TextArea, TextInput } from '../components/ui'
import { useDialogFocus } from '../lib/useDialogFocus'
import { useAdmin } from './common'

export function BroadcastForm() {
  const { token } = useAdmin()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [published, setPublished] = useState(false)
  const [status, setStatus] = useState('')
  const panel = useDialogFocus(open)
  const headline = useRef<HTMLInputElement>(null)

  // Not autoFocus: useDialogFocus must record the opener before focus moves.
  useEffect(() => { if (open) headline.current?.focus() }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy])

  async function publish(event: FormEvent) {
    event.preventDefault()
    if (busy || !title.trim() || !body.trim()) return
    setBusy(true)
    setStatus('')
    try {
      const { publishBroadcast } = await import('../lib/staffAuth')
      await publishBroadcast(token, title.trim(), body.trim())
      setTitle('')
      setBody('')
      setPublished(true)
      setStatus('Broadcast published to residents and responders assigned to your barangay.')
      window.dispatchEvent(new Event('alisto:broadcast-published'))
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not publish the broadcast.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Button icon={Radio} onClick={() => { setStatus(''); setPublished(false); setOpen(true) }}>Create broadcast</Button>
    {open && createPortal(
      <div className="ops-modal-root fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) setOpen(false)
      }}>
        <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="broadcast-dialog-title" className="ops-modal-panel flex max-h-full w-full max-w-lg flex-col overflow-hidden outline-none rounded-3xl border border-line bg-surface shadow-pop">
          <header className="ops-modal-header flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div><h2 id="broadcast-dialog-title" className="ops-modal-title text-lg font-semibold">Create barangay broadcast</h2><p className="mt-1 text-sm text-ink-3">Visible in-app to residents and responders assigned to your barangay.</p></div>
            <button type="button" aria-label="Close broadcast dialog" disabled={busy} onClick={() => setOpen(false)} className="rounded-xl p-2 text-ink-2 hover:bg-surface-2 disabled:opacity-50"><X size={18} /></button>
          </header>
          {published ? <div className="min-h-0 space-y-4 overflow-y-auto p-5">
            <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4"><CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success" /><p role="status" className="text-sm font-medium text-ink">{status}</p></div>
            <div className="flex justify-end"><Button type="button" autoFocus onClick={() => setOpen(false)}>Done</Button></div>
          </div> : <form onSubmit={publish} className="ops-modal-body min-h-0 space-y-4 overflow-y-auto p-5">
            {!title && !body && <button type="button" disabled={busy} className="text-sm font-semibold text-accent hover:underline" onClick={() => {
              setTitle('Heavy rain advisory')
              setBody('Heavy rain has been reported in our area. Please avoid flooded roads and watch for further updates.')
              setStatus('')
            }}>Use heavy rain template</button>}
            <Field label="Headline"><TextInput ref={headline} required disabled={busy} value={title} maxLength={120} onChange={e => setTitle(e.target.value)} /></Field>
            <Field label="Message"><TextArea required disabled={busy} rows={5} value={body} maxLength={3000} onChange={e => setBody(e.target.value)} /></Field>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {status && <p role="alert" className="min-w-0 flex-1 text-sm text-danger">{status}</p>}
              <Button type="submit" loading={busy} disabled={!title.trim() || !body.trim()}>Publish broadcast</Button>
            </div>
          </form>}
        </section>
      </div>, document.body,
    )}
  </>
}
