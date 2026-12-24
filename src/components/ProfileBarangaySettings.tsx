import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, TextInput } from './ui'
import { PsgcLocationPicker, type PsgcSelection } from './PsgcLocationPicker'
import { ProfilePhotoEditor } from './ProfilePhotoEditor'
import type { MyProfileArea, OfficialProfile } from '../lib/staffAuth'

export function ProfileBarangaySettings({ token, role = 'Responder / Official' }: { token: string; role?: string }) {
  const [profile, setProfile] = useState<OfficialProfile>({ full_name: '', nickname: '' })
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')
  const [profileArea, setProfileArea] = useState<MyProfileArea | null>(null)
  const [selection, setSelection] = useState<PsgcSelection | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  const [pickerRevision, setPickerRevision] = useState(0)
  const onSelectionChange = useCallback((value: PsgcSelection | null) => setSelection(value), [])
  const sameBarangay = !!selection && normalizeBarangay(selection.barangay.name) === normalizeBarangay(profileArea?.barangay_name)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    import('../lib/staffAuth').then(({ getMyProfileArea }) => getMyProfileArea(token)).then(result => {
      if (active) setProfileArea(result)
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'Could not load your reporting area.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [token, revision])

  useEffect(() => {
    let active = true
    import('../lib/staffAuth').then(({ getOfficialProfile }) => getOfficialProfile(token)).then(result => {
      if (active) setProfile(result)
    }).catch(reason => {
      if (active) setProfileMessage(reason instanceof Error ? reason.message : 'Profile details are unavailable until the latest Supabase migration is applied.')
    })
    return () => { active = false }
  }, [token, revision])

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    if (profileBusy) return
    setProfileBusy(true)
    setProfileMessage('')
    try {
      const { updateOfficialProfile } = await import('../lib/staffAuth')
      await updateOfficialProfile(token, { full_name: profile.full_name.trim(), nickname: profile.nickname.trim() })
      setProfileMessage('Profile name saved.')
      setRevision(value => value + 1)
    } catch (reason) {
      setProfileMessage(reason instanceof Error ? reason.message : 'Could not save your profile name.')
    } finally {
      setProfileBusy(false)
    }
  }

  async function submitRequest(event: FormEvent) {
    event.preventDefault()
    if (busy || !selection) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { requestMyProfileArea } = await import('../lib/staffAuth')
      await requestMyProfileArea(token, {
        selected_psgc_code: selection.barangay.code,
        selected_barangay_name: selection.barangay.name,
        selected_municipality: selection.city.name,
        selected_province: selection.province?.name ?? (selection.region.code === '130000000' ? 'Metro Manila' : selection.region.name),
        selected_region: selection.region.name,
      })
      setMessage('Request sent to the selected barangay. Your current reporting area stays active until its official approves the change.')
      setSelection(null)
      setPickerRevision(value => value + 1)
      setRevision(value => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit your reporting area request.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="@container rounded-2xl bg-surface p-4 ring-1 ring-line">
      <div className="mb-6 overflow-hidden rounded-[22px] bg-linear-to-br from-[#141a45] to-[#1b3a73] text-white shadow-card">
        <div className="relative p-5 sm:p-6">
          <div className="absolute -right-10 -top-12 size-44 rounded-full border border-white/10" />
          <div className="absolute -right-2 -top-4 size-28 rounded-full border border-white/10" />
          <div className="relative flex items-center gap-4">
            <ProfilePhotoEditor token={token} name={profile.full_name || profile.nickname || 'Official'} size={72} compact inverse />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold tracking-[0.18em] text-blue-200">A.L.I.S.T.O. · OFFICIAL ID</div>
              <div className="mt-1 truncate text-xl font-semibold">{profile.full_name || profile.nickname || 'Official'}</div>
              <div className="mt-1 text-sm text-white/70">{role}</div>
            </div>
          </div>
          <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-white/55">Stationed at</div>
              <div className="mt-1 text-sm font-medium">{profileArea?.barangay_name ?? (loading ? 'Loading station…' : 'Not assigned')}</div>
            </div>
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-white/55">Status</div>
              <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium"><span className="size-1.5 rounded-full bg-emerald-400" /> Official account</div>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 bg-white/[0.04] px-5 py-2.5 text-[11px] text-white/55 sm:px-6">Tap the photo to upload or change your private profile picture.</div>
      </div>
      <div className="mb-6 border-b border-line pb-6">
        <h3 className="font-semibold">Your profile</h3>
        <p className="mt-1 text-sm text-ink-2">Choose the name officials and residents should see.</p>
        <form onSubmit={saveProfile} className="mt-4 grid w-full min-w-0 grid-cols-1 gap-4 @lg:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2">Full name
            <TextInput className="w-full min-w-0" required minLength={2} maxLength={80} value={profile.full_name} onChange={event => setProfile(value => ({ ...value, full_name: event.target.value }))} placeholder="Your full name" disabled={profileBusy} />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2"><span>Nickname <span className="font-normal text-ink-3">(optional)</span></span>
            <TextInput className="w-full min-w-0" maxLength={40} value={profile.nickname} onChange={event => setProfile(value => ({ ...value, nickname: event.target.value }))} placeholder="How colleagues can call you" disabled={profileBusy} />
          </label>
          <div className="flex min-w-0 flex-wrap items-center gap-3 @lg:col-span-2"><Button type="submit" loading={profileBusy} disabled={profile.full_name.trim().length < 2 || profileBusy}>Save profile</Button>{profileMessage && <span className="text-sm text-ink-2" role="status">{profileMessage}</span>}</div>
        </form>
      </div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Reporting barangay</h3>
          <p className="mt-1 text-sm text-ink-2">Your reports are routed to your assigned barangay.</p>
        </div>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => setRevision(value => value + 1)}>Refresh</Button>
      </div>
      {loading ? <p className="mt-3 text-sm text-ink-2" role="status">Loading your reporting area…</p>
        : error && !profileArea ? <p className="mt-3 text-sm text-danger" role="alert">{error}</p>
          : <>
            <p className="mt-3 text-sm" role="status">{profileArea?.barangay_id
              ? <>Currently assigned to <strong>{profileArea.barangay_name ?? 'a reporting barangay'}</strong>.</>
              : 'You do not have a reporting barangay yet.'}</p>
            {profileArea?.pending && <div className="mt-3 rounded-xl bg-accent-soft p-3 text-sm text-ink-2" role="status">
              Waiting for <strong className="text-ink">{profileArea.pending.barangay_name}</strong> to approve your request.
              Your current reporting area will not change while approval is pending.
            </div>}
            <form onSubmit={submitRequest} className="mt-4 space-y-4">
              <div>
                <h4 className="text-sm font-semibold">{profileArea?.barangay_id ? 'Request a different barangay' : 'Choose your barangay'}</h4>
                <p className="mt-1 text-sm text-ink-2">The selected barangay’s active official will review your request.</p>
              </div>
              <PsgcLocationPicker onChange={onSelectionChange} resetKey={pickerRevision} />
              {error && <p className="text-sm text-danger" role="alert">{error}</p>}
              {message && <p className="text-sm text-success" role="status">{message}</p>}
              <Button type="submit" loading={busy} disabled={!selection || sameBarangay}>
                {sameBarangay ? 'Already assigned to this barangay' : profileArea?.pending ? 'Update pending request' : profileArea?.barangay_id ? 'Request barangay change' : 'Request barangay assignment'}
              </Button>
            </form>
          </>}
    </section>
  )
}

function normalizeBarangay(value?: string | null) {
  return value?.trim().replace(/^(barangay|brgy\.?)\s+/i, '').toLowerCase() ?? ''
}
