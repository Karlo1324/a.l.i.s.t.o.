import { useEffect, useState, type FormEvent } from 'react'
import { LoginPage } from '../components/ui/sign-in-page'
import { Button, LogoMark, Segmented } from '../components/ui'
import { LabelInput } from '../components/LabelInput'
import type { StaffSession } from '../lib/staffAuth'
import { ThemeToggle } from '../App'
import { supabase } from '../lib/supabase'

export function StaffLogin({ onAuthenticated, onExit }: { onAuthenticated: (session: StaffSession) => void; onExit: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [method, setMethod] = useState<'email' | 'phone'>('email')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [warning, setWarning] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  async function finishGoogle(session: NonNullable<Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']>) {
    const { staffProfile } = await import('../lib/staffAuth')
    const profile = await staffProfile(session.access_token)
    onAuthenticated({ token: session.access_token, expiresAt: Date.now() + (session.expires_in ?? 3600) * 1000, role: profile.role, id: profile.id, name: profile.name, email: session.user.email ?? '' })
  }
  async function googleSignIn() {
    setError(''); setGoogleBusy(true)
    const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.href } })
    if (oauthError) { setGoogleBusy(false); setError(oauthError.message) }
  }
  useEffect(() => { void supabase.auth.getSession().then(({ data }) => { if (data.session) void finishGoogle(data.session).catch(err => setError(err instanceof Error ? err.message : 'This Google account is not an active staff account.')) }) }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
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
      <form className="space-y-5" onSubmit={submit}>
        <div className="border-b border-line pb-5">
          <div className="mb-4 flex items-center gap-2.5">
            <span aria-hidden="true" className="flex"><LogoMark size={28} /></span>
            <span className="text-xs font-bold tracking-widest text-accent">A.L.I.S.T.O. / Staff portal</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Staff sign in</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in with your assigned staff account.</p>
        </div>
        <Segmented full value={method} onChange={setMethod} options={[{ value: 'email', label: 'Work email' }, { value: 'phone', label: 'Phone number' }]} />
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
        <Button type="submit" loading={busy} className="w-full">Sign in</Button>
        <div className="flex items-center gap-3 text-xs text-ink-3"><span className="h-px flex-1 bg-line" /><span>OR</span><span className="h-px flex-1 bg-line" /></div>
        <Button type="button" variant="secondary" disabled={busy || googleBusy} onClick={googleSignIn} className="flex w-full items-center justify-center gap-3">
          <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-white text-[17px] font-bold text-[#4285F4] ring-1 ring-line">G</span>
          {googleBusy ? 'Opening Google…' : 'Continue with Google'}
        </Button>
      </form>
  </LoginPage>
}
