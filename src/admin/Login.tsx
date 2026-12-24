import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Button, LogoMark, Segmented } from '../components/ui'
import { LabelInput } from '../components/LabelInput'
import { Mascot } from '../components/Mascot'
import { SafetyTips } from '../components/SafetyTips'
import { WaveLines } from '../components/WaveLines'
import type { StaffSession } from '../lib/staffAuth'
import { ThemeToggle } from '../components/ThemeToggle'
import { supabase } from '../lib/supabase'
import { cx } from '../lib/format'
import { staffPilotEnabled } from '../lib/staffCognito'

const staffGoogleAttemptKey = 'alisto:staff-google-attempt'

export function StaffLogin({ onAuthenticated, onExit }: { onAuthenticated: (session: StaffSession) => void; onExit: () => void }) {
  const [talking, setTalking] = useState(false)
  const [pokes, setPokes] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [method, setMethod] = useState<'email' | 'phone'>('email')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [warning, setWarning] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)

  async function googleSignIn() {
    setError(''); setGoogleBusy(true)
    try {
      sessionStorage.setItem(staffGoogleAttemptKey, String(Date.now()))
      const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.href } })
      if (oauthError) throw oauthError
    } catch {
      try { sessionStorage.removeItem(staffGoogleAttemptKey) } catch { /* Storage may be blocked. */ }
      setGoogleBusy(false)
      setError('Couldn’t start Google sign-in. Please try again.')
    }
  }
  useEffect(() => {
    let attemptedAt: number
    try {
      attemptedAt = Number(sessionStorage.getItem(staffGoogleAttemptKey))
      if (!attemptedAt || Date.now() - attemptedAt > 10 * 60 * 1000) {
        sessionStorage.removeItem(staffGoogleAttemptKey)
        return
      }
    } catch { return }

    let active = true
    setGoogleBusy(true)
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!active) return
      if (error || !data.session) throw new Error('Google sign-in didn’t finish. Please try again.')
      const { access_token, expires_at, user } = data.session
      const { verifyStaffSession } = await import('../lib/staffAuth')
      const session = await verifyStaffSession({ token: access_token, expiresAt: (expires_at ?? 0) * 1000, userId: user.id, email: user.email })
      if (active) onAuthenticated(session)
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'Couldn’t sign in with Google. Please try again.')
    }).finally(() => {
      if (active) {
        sessionStorage.removeItem(staffGoogleAttemptKey)
        setGoogleBusy(false)
      }
    })
    return () => { active = false }
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || googleBusy) return
    const password = String(new FormData(event.currentTarget).get('password') ?? '')
    setBusy(true)
    setError('')
    try {
      const { signInStaff } = await import('../lib/staffAuth')
      onAuthenticated(await signInStaff(method === 'phone' ? { phone } : { email: email.trim() }, password))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staff sign-in is unavailable.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="staff-workspace @container relative isolate flex min-h-full flex-col overflow-clip bg-linear-to-br! from-[#cf153e] via-[#900c33] to-[#400820] dark:from-[#800e31] dark:via-[#390c20] dark:to-[#100d13]">
    <WaveLines className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 w-full @4xl:h-[78dvh]" />
    <Mascot busy={busy || googleBusy} upset={!!error} talking={talking} onPoke={() => setPokes(count => count + 1)} className="pointer-events-none absolute top-24 -right-10 -z-10 h-48 -rotate-12 @4xl:top-auto @4xl:right-auto @4xl:-bottom-[16dvh] @4xl:-left-[3cqw] @4xl:h-[min(62dvh,40cqw)] @4xl:rotate-12" />
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-4 sm:px-8">
      <button type="button" onClick={onExit} className="flex items-center gap-2 rounded-full border border-white/25 bg-black/10 px-4 py-2 text-sm font-semibold text-white hover:bg-black/20 focus-visible:outline-white">
        <ArrowLeft size={16} aria-hidden="true" /> Home
      </button>
      <ThemeToggle compact />
    </header>
    <div className="mx-auto grid w-full max-w-6xl flex-1 content-center items-center justify-items-center gap-5 px-4 pb-8 @4xl:grid-cols-2 @4xl:gap-10 @4xl:px-8 @4xl:pb-16">
      <div className="w-full max-w-md text-white @4xl:mt-[4dvh] @4xl:max-w-none @4xl:self-start">
        <div className="flex items-center gap-3">
          <span aria-hidden="true"><LogoMark size={48} /></span>
          <div>
            <p className="text-xl font-extrabold tracking-tight">A.L.I.S.T.O.</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-100">Officials portal</p>
          </div>
        </div>
        <p className="mt-[4dvh] hidden text-[min(3.75rem,6.4dvh)] leading-[1.04] font-extrabold tracking-[-0.05em] @4xl:block">
          {'From incident report to coordinated response.'.split(' ').map((word, index) => <Fragment key={word}>
            <span className={cx('headline-word inline-block', index > 3 && 'text-rose-200')} style={{ animationDelay: `${200 + index * 110}ms` }}>{word}</span>{' '}
          </Fragment>)}
        </p>
        <SafetyTips quiet={busy || googleBusy || !!error} skip={pokes} onTalk={setTalking} className="mt-4 min-h-32 w-[calc(100%-7rem)] @4xl:mt-0 @4xl:min-h-0" />
      </div>
      <form className="sign-in-card-rise w-full min-w-0 max-w-md space-y-5 rounded-3xl border border-white/70 bg-white/95 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl sm:p-8 dark:border-white/15 dark:bg-[#1c171c]/95" onSubmit={submit} onChange={() => setError('')}>
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-widest text-rose-800 uppercase dark:text-rose-300">
            <ShieldCheck size={17} aria-hidden="true" /> Staff access
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Staff sign in</h1>
          <p className="mt-1.5 text-sm text-ink-2">Sign in with your assigned staff account.</p>
        </div>
        <Segmented full value={method} onChange={value => { setMethod(value); setError('') }} options={[{ value: 'email', label: 'Work email' }, { value: 'phone', label: 'Phone number' }]} />
        {method === 'email' ? (
          <LabelInput key="email" label="Work email" name="email" type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} />
        ) : (
          <LabelInput key="phone" label="Phone number" name="phone" type="tel" required autoComplete="tel" value={phone}
            onChange={e => {
              const cleaned = e.target.value.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '')
              setWarning(cleaned !== e.target.value)
              setPhone(cleaned)
            }} />
        )}
        {method === 'phone' && warning && <p role="alert" className="text-sm text-danger">Use digits only, with an optional + at the start.</p>}
        <LabelInput label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className="rounded-lg border border-danger/20 bg-danger/10 px-3 py-2 text-sm leading-relaxed text-danger">{error}</p>}
        <Button type="submit" loading={busy} disabled={googleBusy} className="w-full bg-linear-to-r from-[#c8133c] to-[#860d32] text-white! shadow-md shadow-rose-950/15 enabled:hover:brightness-110">Sign in</Button>
        <div className="flex items-center gap-3 text-xs text-ink-3"><span className="h-px flex-1 bg-line" /><span>OR</span><span className="h-px flex-1 bg-line" /></div>
        <Button type="button" variant="secondary" disabled={busy || googleBusy} onClick={googleSignIn} className="flex w-full items-center justify-center gap-3">
          <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-white text-[17px] font-bold text-[#4285F4] ring-1 ring-line">G</span>
          {googleBusy ? 'Opening Google…' : 'Continue with Google'}
        </Button>
        {staffPilotEnabled && <a href="#staff-pilot" className="block text-center text-sm font-medium text-accent hover:underline">Staff pilot sign-in</a>}
        {import.meta.env.DEV && <Button type="button" variant="ghost" className="w-full" onClick={() => onAuthenticated({
          token: '', expiresAt: Date.now() + 8 * 60 * 60 * 1000, role: 'official', id: 'local-preview-responder',
          name: 'Preview Responder', email: '', preview: true,
        })}>Open local preview without signing in</Button>}
      </form>
    </div>
  </div>
}
