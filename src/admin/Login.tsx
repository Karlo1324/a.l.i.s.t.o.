import { useEffect, useState, type FormEvent } from 'react'
import { LoginPage } from '../components/ui/sign-in-page'
import { Button, LogoMark, Segmented } from '../components/ui'
import { LabelInput } from '../components/LabelInput'
import type { StaffSession } from '../lib/staffAuth'
import { ThemeToggle } from '../components/ThemeToggle'
import { supabase } from '../lib/supabase'
import { staffPilotEnabled } from '../lib/staffCognito'

const staffGoogleAttemptKey = 'alisto:staff-google-attempt'

export function StaffLogin({ onAuthenticated, onExit }: { onAuthenticated: (session: StaffSession) => void; onExit: () => void }) {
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
  return <LoginPage onBack={onExit} backLabel="Home" actions={<ThemeToggle compact />}>
      <form className="space-y-5" onSubmit={submit} onChange={() => setError('')}>
        <div className="border-b border-line pb-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span aria-hidden="true" className="flex"><LogoMark size={28} /></span>
            <span className="text-xs font-bold tracking-widest text-accent">A.L.I.S.T.O. / Staff portal</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Staff sign in</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in with your assigned staff account.</p>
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
        <Button type="submit" loading={busy} disabled={googleBusy} className="w-full">Sign in</Button>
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
  </LoginPage>
}
