import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/ui'
import { LoginPage } from '../components/ui/sign-in-page'
import { PageSkeleton } from '../components/ui/page-skeleton'
import { finishStaffPilotLogin, isStaffPilotCallback, signOutStaffPilot, startStaffPilotLogin } from '../lib/staffCognito'

const overviewTimeoutMs = 10_000

type Session = Awaited<ReturnType<typeof finishStaffPilotLogin>>
type Staff = { full_name: string; role: 'ADMIN' | 'OFFICIAL' }
type Incident = { id: string; report_no: string; title: string; workflow_status: string }
type Overview = { staff: Staff; counts: Record<string, number>; incidents: Incident[] }

class OperationsError extends Error {
  constructor(readonly status: number) { super('Staff operations request failed.') }
}

async function load<T>(query: string, token: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/operations?resource=${query}`, {
    headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal,
  })
  if (!response.ok) throw new OperationsError(response.status)
  return response.json()
}

export function CognitoOverview({ onBack, themeToggle }: { onBack: () => void; themeToggle: React.ReactNode }) {
  const callback = useRef<Promise<Session> | null>(null)
  const [busy, setBusy] = useState(isStaffPilotCallback)
  const [session, setSession] = useState<Session | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const retry = () => setRefresh(value => value + 1)

  useEffect(() => {
    if (!callback.current && !isStaffPilotCallback()) return
    const pending = callback.current ??= finishStaffPilotLogin()
    let active = true
    void pending.then(value => { if (active) setSession(value) }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'Couldn’t complete sign-in.')
    }).finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!session) return
    const controller = new AbortController()
    let active = true
    let timedOut = false
    const endSession = (message: string) => {
      active = false
      controller.abort()
      window.clearTimeout(deadline)
      setSession(null)
      setOverview(null)
      setRefreshing(false)
      setError(message)
    }
    const token = session.token
    const deadline = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, overviewTimeoutMs)
    const expiry = window.setTimeout(() => {
      endSession('Your session expired. Please sign in again.')
    }, Math.max(0, session.expiresAt - Date.now()))

    async function request<T>(query: string) {
      try {
        return await load<T>(query, token, controller.signal)
      } catch (err) {
        if (active && err instanceof OperationsError && (err.status === 401 || err.status === 403)) {
          endSession(err.status === 403 ? 'This account doesn’t have access to the staff pilot. Contact your administrator for help.' : 'Your session ended. Please sign in again.')
        }
        throw err
      }
    }

    setRefreshing(true)
    void Promise.allSettled([
      request<{ staff: Staff }>('me'),
      request<{ counts: Overview['counts'] }>('summary'),
      request<{ incidents: Incident[] }>('incidents&limit=25'),
    ]).then(([profile, summary, reports]) => {
      if (!active) return
      if (!timedOut && profile.status === 'fulfilled' && summary.status === 'fulfilled' && reports.status === 'fulfilled') {
        setOverview({ staff: profile.value.staff, counts: summary.value.counts, incidents: reports.value.incidents })
        setError('')
      } else {
        setError(timedOut ? 'The report request timed out.' : 'Reports are temporarily unavailable.')
      }
      setRefreshing(false)
    }).finally(() => window.clearTimeout(deadline))
    return () => {
      active = false
      controller.abort()
      window.clearTimeout(deadline)
      window.clearTimeout(expiry)
    }
  }, [session, refresh])

  async function signIn() {
    setBusy(true)
    setError('')
    try { await startStaffPilotLogin() }
    catch { setBusy(false); setError('Couldn’t start sign-in. Use a secure connection and allow session storage, then try again.') }
  }

  if (!session) return <LoginPage onBack={onBack} backLabel="Staff sign in" actions={themeToggle}>
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Staff access pilot</h1>
      <p className="text-sm text-ink-2">Use your assigned pilot account to open the read-only Overview.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {busy ? <PageSkeleton layout="form" label="Signing in…" className="p-0" /> : <Button className="w-full" onClick={signIn}>Continue to staff sign-in</Button>}
    </div>
  </LoginPage>

  return <main className="staff-workspace min-h-full bg-bg px-4 py-6 sm:px-8">
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm text-ink-2">Staff pilot · Read-only</p><h1 className="text-2xl font-semibold">Overview</h1></div>
        <div className="flex items-center gap-2">{themeToggle}<Button variant="secondary" onClick={() => { setOverview(null); setSession(null); signOutStaffPilot() }}>Sign out</Button></div>
      </header>
      {error && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-2 bg-surface p-4">
        <p role="status" className="text-sm">{error}{overview && ' Showing reports from the last successful refresh. These may be out of date.'}</p>
        {!overview && <Button size="sm" onClick={retry} loading={refreshing}>{refreshing ? 'Retrying…' : 'Try again'}</Button>}
      </div>}
      {!overview ? (!error && <PageSkeleton layout="dashboard" label="Loading reports…" />) : <>
        <div className="flex items-center justify-between gap-3"><p className="text-sm text-ink-2">{overview.staff.full_name} · {overview.staff.role === 'ADMIN' ? 'Administrator' : 'Responder'}</p><Button size="sm" variant="secondary" onClick={retry} loading={refreshing}>{refreshing ? 'Refreshing…' : error ? 'Try again' : 'Refresh reports'}</Button></div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(overview.counts).map(([status, count]) => <div key={status} className="rounded-xl border border-line bg-surface p-4"><dt className="text-sm capitalize text-ink-2">{status.replace(/_/g, ' ')}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{count}</dd></div>)}
        </dl>
        <section className="rounded-xl border border-line bg-surface" aria-labelledby="pilot-incidents">
          <h2 id="pilot-incidents" className="border-b border-line px-4 py-3 font-semibold">Recent reports</h2>
          {overview.incidents.length ? <ul className="divide-y divide-line">{overview.incidents.map(report => <li key={report.id} className="flex items-start justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="break-words font-medium">{report.title}</p><p className="break-all text-xs text-ink-2">{report.report_no}</p></div><span className="shrink-0 text-sm capitalize text-ink-2">{report.workflow_status.replace(/_/g, ' ')}</span></li>)}</ul> : <p className="p-4 text-sm text-ink-2">No reports are available for your account.</p>}
        </section>
      </>}
    </div>
  </main>
}
