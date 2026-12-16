import { useEffect, useState } from 'react'
import { Button } from '../components/ui'
import { fmtDateTime } from '../lib/format'

type Entry = {
  id: number
  occurred_at: string
  operation: string
  entity_type: string
  entity_id: string
  actor_id: string | null
  database_role: string
  changed_fields: string[]
}

const pageSize = 25

export function SecurityAudit({ token }: { token: string }) {
  const [cursors, setCursors] = useState<number[]>([])
  const [entries, setEntries] = useState<Entry[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setEntries(undefined)
    setFailed(false)
    async function load() {
      const response = await fetch(new URL('/rest/v1/rpc/read_security_audit', import.meta.env.VITE_SUPABASE_URL), {
        method: 'POST', cache: 'no-store', signal: controller.signal,
        headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_before_id: cursors[cursors.length - 1] ?? null, p_limit: pageSize + 1 }),
      })
      if (!response.ok) throw new Error()
      const rows = await response.json()
      if (!Array.isArray(rows)) throw new Error()
      if (!controller.signal.aborted) setEntries(rows)
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [cursors, token])

  return <section aria-label="Security audit" className="rounded-2xl border border-line bg-surface p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p>Recorded database changes in your barangay</p>
      <Button size="sm" variant="secondary" onClick={() => setCursors([])}>Refresh</Button>
    </div>
    {failed ? <p role="alert" className="py-4">Could not load security events. Check administrator access and the audit migration.</p>
      : !entries ? <p role="status" className="py-4">Loading events…</p>
      : !entries.length ? <p className="py-4">No events recorded.</p>
      : <ol className="divide-y divide-line">{entries.slice(0, pageSize).map(entry => <li key={entry.id} className="break-words py-3">
          <div className="flex flex-wrap justify-between gap-2"><strong>{entry.operation} · {entry.entity_type.replace(/_/g, ' ')}</strong><time dateTime={entry.occurred_at}>{fmtDateTime(new Date(entry.occurred_at))}</time></div>
          <p className="mt-1 text-xs text-ink-2">Record: {entry.entity_id} · Actor: {entry.actor_id ?? entry.database_role}</p>
          <p className="text-xs text-ink-2">Fields: {entry.changed_fields.join(', ') || '—'}</p>
        </li>)}</ol>}
    <div className="flex gap-2">
      {!!cursors.length && <Button size="sm" variant="secondary" onClick={() => setCursors(cursors.slice(0, -1))}>Newer</Button>}
      {entries && entries.length > pageSize && <Button size="sm" variant="secondary" onClick={() => setCursors([...cursors, entries[pageSize - 1].id])}>Older</Button>}
    </div>
  </section>
}
