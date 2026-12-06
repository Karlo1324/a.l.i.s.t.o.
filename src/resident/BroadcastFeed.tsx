import { useEffect, useState } from 'react'

interface Broadcast { id: string; title: string; body: string; published_at: string }

export function BroadcastFeed({ title = 'Resident news' }: { title?: string }) {
  const [items, setItems] = useState<Broadcast[]>([])
  const [status, setStatus] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    let loading = false
    async function refresh() {
      if (loading) return
      loading = true
      try {
        const { supabase } = await import('../lib/supabase')
        const { data, error } = await supabase.from('official_broadcasts')
          .select('id,title,body,published_at').order('published_at', { ascending: false }).order('id', { ascending: false }).limit(1)
        if (error) throw error
        if (active) {
          setItems(data)
          setStatus(data.length ? '' : 'No broadcasts yet.')
        }
      } catch {
        if (active) setStatus('Could not refresh resident news.')
      } finally {
        loading = false
      }
    }
    const onPublished = () => { void refresh() }
    void refresh()
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    window.addEventListener('alisto:broadcast-published', onPublished)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('alisto:broadcast-published', onPublished)
    }
  }, [])
  return <section className="space-y-3"><h2 className="text-lg font-bold">{title}</h2>
    {status === null ? (
      <div role="status" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <span className="sr-only">Loading broadcasts…</span>
        <div aria-hidden="true" className="space-y-2 motion-safe:animate-pulse">
          <div className="h-4 w-1/2 rounded bg-ink/10" />
          <div className="h-3 w-full rounded bg-ink/10" />
          <div className="h-3 w-3/4 rounded bg-ink/10" />
        </div>
      </div>
    ) : status && <p role="status" className="text-sm text-ink-3">{status}</p>}
    {items.map((item, index) => <article key={item.id} className="relative overflow-hidden break-words rounded-lg border border-accent/30 border-l-4 border-l-accent bg-accent-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-semibold text-ink">{item.title}</h3>
        {index === 0 && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-accent">Latest</span>}
      </div>
      <time className="mt-1 block text-xs text-ink-3" dateTime={item.published_at}>{new Date(item.published_at).toLocaleString()}</time>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink">{item.body}</p>
    </article>)}
  </section>
}
