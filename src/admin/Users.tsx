import { useEffect, useState, type FormEvent } from 'react'
import { Pencil, UserPlus, Users, X } from 'lucide-react'
import { Button, EmptyState, RolePill, TextInput } from '../components/ui'
import { ROLES, type Role } from '../data/meta'
import type { ResponderAccessRequest } from '../lib/staffAuth'
import { ACCESS, PageHeader, Panel, useAdmin } from './common'
import { ResidentAreaAssignments } from './ResidentAreaAssignments'

export function UsersPage() {
  const { token, role: currentRole } = useAdmin()
  const isAdmin = currentRole === 'admin'
  const [staff, setStaff] = useState<{id: string; name: string; email: string; role: Role; phone?: string; activeTasks?: number}[]>([])
  const [accountsLoading, setAccountsLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('RESPONDER')
  const [busy, setBusy] = useState(false)
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inviteMessage, setInviteMessage] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [renameBusy, setRenameBusy] = useState(false)
  const [reviewing, setReviewing] = useState<{ id: string; approved: boolean } | null>(null)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [renameMessage, setRenameMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const [requestMessage, setRequestMessage] = useState('')
  const [requestError, setRequestError] = useState('')
  const [responderRequests, setResponderRequests] = useState<ResponderAccessRequest[]>([])
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    setAccountsLoading(true)
    setLoadError('')
    void import('../lib/staffAuth').then(async auth => {
      if (currentRole === 'official') {
        const responders = await auth.listStaffResponders(token)
        if (active) setStaff(responders.map(responder => ({
          id: responder.id, name: responder.full_name, email: '', role: 'official',
          phone: responder.phone, activeTasks: responder.active_tasks,
        })))
        return
      }
      const accountsResult = await auth.manageAccounts(token)
      if (active) setStaff(accountsResult)
      try {
        const requests = await auth.listResponderAccessRequests(token)
        if (active) {
          setResponderRequests(requests)
          setRequestError('')
        }
      } catch (err) {
        if (active) {
          setResponderRequests([])
          setRequestError(err instanceof Error ? err.message : 'Could not load responder access requests.')
        }
      }
    }).catch(err => { if (active) setLoadError(err instanceof Error ? err.message : 'Could not load staff accounts.') })
      .finally(() => { if (active) setAccountsLoading(false) })
    return () => { active = false }
  }, [token, revision, currentRole])

  async function assign(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const { manageAccounts } = await import('../lib/staffAuth')
      await manageAccounts(token, { account_email: email.trim(), staff_role: role })
      setMessage(`${email.trim()} now has the ${role === 'ADMIN' ? 'Administrator' : 'Responder (Official)'} role.`)
      setEmail('')
      setRevision(value => value + 1)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Role assignment failed.')
    } finally {
      setBusy(false)
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault()
    if (inviteBusy) return
    setInviteBusy(true)
    setInviteMessage('')
    try {
      const { inviteResponder } = await import('../lib/staffAuth')
      const responder = await inviteResponder(token, { email: inviteEmail.trim(), full_name: inviteName.trim() })
      setInviteMessage(`${responder.full_name} is now listed as a responder. An account activation email was sent to ${responder.email}.`)
      setInviteName('')
      setInviteEmail('')
      setRevision(value => value + 1)
    } catch (err) {
      setInviteMessage(err instanceof Error ? err.message : 'Could not register the responder.')
    } finally {
      setInviteBusy(false)
    }
  }

  async function saveResponderName(responderId: string) {
    if (renameBusy) return
    setRenameBusy(true)
    setRenameMessage(null)
    try {
      const { renameResponder } = await import('../lib/staffAuth')
      await renameResponder(token, responderId, editingName.trim())
      setRenameMessage({ text: 'Responder name updated everywhere in ALISTO.', failed: false })
      setEditingId(null)
      setEditingName('')
      setRevision(value => value + 1)
    } catch (err) {
      setRenameMessage({ text: err instanceof Error ? err.message : 'Could not rename the responder.', failed: true })
    } finally {
      setRenameBusy(false)
    }
  }

  async function reviewRequest(requestId: string, approved: boolean) {
    if (reviewing) return
    setReviewing({ id: requestId, approved })
    setRequestMessage('')
    try {
      const { reviewResponderAccessRequest } = await import('../lib/staffAuth')
      await reviewResponderAccessRequest(token, requestId, approved)
      setRequestMessage(approved ? 'Responder access approved. The account may need to request or receive a barangay assignment before dispatch.' : 'Responder access request rejected.')
      setRevision(value => value + 1)
    } catch (err) {
      setRequestMessage(err instanceof Error ? err.message : 'Could not review the responder request.')
    } finally {
      setReviewing(null)
    }
  }

  return <>
    <PageHeader title="Users & Roles" subtitle={isAdmin ? 'Invite responders, manage staff access, and keep display names current.' : 'View active responders assigned to your barangay.'} />
    <div className="grid min-w-0 grid-cols-1 gap-6 [&_section_h2]:whitespace-normal [&_section_h2]:overflow-visible [&_section_h2+div]:whitespace-normal [&_section_h2+div]:overflow-visible">
    {isAdmin && <>
    <div className="grid gap-4 sm:grid-cols-3">{(Object.keys(ROLES) as Role[]).map((role) => <div key={role} className="rounded-2xl bg-surface p-5 ring-1 ring-line"><RolePill role={role} /><div className="mt-3 text-3xl font-bold">{staff.filter((u) => u.role===role).length}</div></div>)}</div>
    <Panel title="Register responder" subtitle="Send a secure ALISTO invitation to a Gmail address. The responder will be assigned to your barangay.">
      <form onSubmit={invite} className="grid gap-4 py-3 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_auto] lg:items-end">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2">
          Responder name
          <TextInput required minLength={2} maxLength={80} autoComplete="name" disabled={inviteBusy} value={inviteName} onChange={event => setInviteName(event.target.value)} placeholder="e.g. Juan Dela Cruz" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2">
          Gmail address
          <TextInput required type="email" pattern="[^@\s]+@gmail\.com" autoComplete="email" disabled={inviteBusy} value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} placeholder="name@gmail.com" />
        </label>
        <Button type="submit" className="h-12" disabled={inviteName.trim().length < 2 || !inviteEmail.trim() || inviteBusy} loading={inviteBusy}><UserPlus size={18} />Send invite</Button>
      </form>
      {inviteMessage && <p role="status" className="text-sm text-ink-2">{inviteMessage}</p>}
    </Panel>
    <Panel title="Promote a registered account" subtitle="Use this when the person already has an ALISTO resident account.">
      <form onSubmit={assign} className="grid gap-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,0.65fr)_auto] lg:items-end">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2">
          Registered email
          <TextInput required type="email" autoComplete="email" disabled={busy} value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-ink-2">
          Role
          <select className="h-12 w-full rounded-[14px] bg-surface-2 px-3 text-base font-normal text-ink" value={role} disabled={busy} onChange={e => setRole(e.target.value)}>
            <option value="RESPONDER">Responder (Official)</option>
            <option value="ADMIN">Administrator</option>
          </select>
        </label>
        <Button type="submit" className="h-12" disabled={!email.trim() || busy} loading={busy}>Assign role</Button>
      </form>
      {message && <p role="status" className="mt-2 text-sm text-ink-2">{message}</p>}
    </Panel>
    <Panel title="Responder access requests" subtitle="Approval is required before an account receives staff access.">
      {requestError ? <p role="alert" className="py-3 text-sm text-danger">{requestError}</p> :
        !responderRequests.length ? <EmptyState icon={Users} title="No pending requests" body="Responder requests from resident registrations will appear here after the account email is confirmed." /> :
        <div className="divide-y divide-line">
          {responderRequests.map(request => (
            <div key={request.request_id} className="flex flex-wrap items-center gap-3 py-4">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{request.profile_name}</div>
                <div className="truncate text-sm text-ink-3">{request.profile_email} · requested {new Date(request.requested_at).toLocaleDateString()}</div>
              </div>
              <Button size="sm" variant="danger-tinted" disabled={reviewing !== null} loading={reviewing?.id === request.request_id && !reviewing.approved} onClick={() => void reviewRequest(request.request_id, false)}>Reject</Button>
              <Button size="sm" disabled={reviewing !== null} loading={reviewing?.id === request.request_id && reviewing.approved} onClick={() => void reviewRequest(request.request_id, true)}>Approve responder</Button>
            </div>
          ))}
        </div>}
      {requestMessage && <p role="status" className="mt-2 text-sm text-ink-2">{requestMessage}</p>}
    </Panel>
    <ResidentAreaAssignments showPicker />
    <Panel title="Workspace views" subtitle="Screen access definitions; these do not authenticate users"><div className="space-y-4 pt-3">{(['official','admin'] as const).map((role) => <div key={role}><RolePill role={role} /><p className="mt-2 text-sm text-ink-2">{ACCESS[role].join(', ')}</p></div>)}</div></Panel>
    </>}
    <Panel title={isAdmin ? 'Accounts' : 'Responders in your barangay'} subtitle={isAdmin ? 'Responder names are used in dispatch, assignments, and the mobile app.' : 'Only active responders assigned to your barangay are shown. This list is read-only.'}>
      {renameMessage && <p role={renameMessage.failed ? 'alert' : 'status'} className={`mb-3 text-sm ${renameMessage.failed ? 'text-danger' : 'text-ink-2'}`}>{renameMessage.text}</p>}
      {accountsLoading ? <p role="status" className="py-3 text-sm text-ink-2">Loading staff accounts…</p> : loadError ? <div className="space-y-3 py-3"><p role="alert" className="text-sm text-danger">{loadError}</p><Button size="sm" variant="secondary" onClick={() => setRevision(value => value + 1)}>Retry</Button></div> : !staff.length ? <EmptyState icon={Users} title={isAdmin ? 'No accounts' : 'No active responders'} body={isAdmin ? 'Registered profiles appear here.' : 'No active responders are currently assigned to your barangay.'} /> : <div className="divide-y divide-line">{staff.map((u) => <div key={u.id} className="flex flex-wrap items-center gap-4 py-4">
        <div className="min-w-0 flex-1">
          {isAdmin && editingId === u.id ? <label className="grid max-w-md gap-1.5 text-sm font-semibold text-ink-2">Responder name<TextInput autoFocus minLength={2} maxLength={80} value={editingName} disabled={renameBusy} onChange={event => setEditingName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setEditingId(null); if (event.key === 'Enter' && editingName.trim().length >= 2) void saveResponderName(u.id) }} /></label> : <><div className="truncate font-semibold">{u.name}</div>{isAdmin ? <div className="truncate text-sm text-ink-3">{u.email}</div> : <div className="truncate text-sm text-ink-3">{u.phone || 'Phone not listed'} · {u.activeTasks ?? 0} active tasks</div>}</>}
        </div>
        <RolePill role={u.role} />
        {isAdmin && u.role === 'official' && (editingId === u.id ? <div className="flex gap-2">
          <Button size="sm" variant="ghost" disabled={renameBusy} aria-label="Cancel rename" onClick={() => { setEditingId(null); setEditingName('') }}><X size={16} />Cancel</Button>
          <Button size="sm" loading={renameBusy} disabled={editingName.trim().length < 2 || renameBusy} onClick={() => void saveResponderName(u.id)}>Save name</Button>
        </div> : <Button size="sm" variant="ghost" disabled={renameBusy} onClick={() => { setEditingId(u.id); setEditingName(u.name) }}><Pencil size={16} />Rename</Button>)}
      </div>)}</div>}
    </Panel>
    </div>
  </>
}
