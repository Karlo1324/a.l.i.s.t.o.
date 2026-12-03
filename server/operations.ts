import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authenticateCognitoAccessToken } from './cognito.ts'
import { HttpError, isUuid } from './evidence.ts'

type Request = IncomingMessage & { body?: unknown }
type Staff = { id: string; full_name: string; role: 'ADMIN' | 'OFFICIAL'; barangay_id: string }
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = () => new HttpError(503, 'Operations are temporarily unavailable.')
const bad = (message: string) => new HttpError(400, message)
const reportFields = 'id,report_no,title,description,app_category,workflow_status,assignee_id,reporter_id,barangay_id,submitted_at,updated_at,priority,dispatch_priority,acceptance_status,rejection_reason,task_checklist,task_progress,dispatch_notes,assigned_at,accepted_at'
const profileFields = 'id,full_name,role,account_status,barangay_id,phone'
const actions = ['review', 'start_review', 'verify', 'reject', 'assign', 'accept', 'decline', 'start_work', 'resolve', 'update_checklist', 'reopen'] as const
const adminActions: readonly string[] = ['review', 'start_review', 'verify', 'reject', 'assign', 'reopen']
const responderActions: readonly string[] = ['accept', 'decline', 'start_work', 'resolve']
const statuses = ['pending', 'review', 'verified', 'rejected', 'assigned', 'progress', 'resolved']
const priorities = ['critical', 'high', 'medium', 'low']

function params(url: URL, allowed: string[]) {
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key) || url.searchParams.getAll(key).length !== 1) throw bad('Invalid query parameters.')
  }
}
function uuid(value: unknown): string {
  if (!isUuid(value)) throw bad('Invalid ID.')
  return value
}
function page(url: URL) {
  const parse = (key: string, fallback: number, max: number) => {
    const value = url.searchParams.get(key)
    if (value === null) return fallback
    if (!/^(0|[1-9][0-9]*)$/.test(value) || value.length > 5 || Number(value) > max || key === 'limit' && value === '0') throw bad('Invalid pagination.')
    return Number(value)
  }
  return { limit: parse('limit', 25, 100), offset: parse('offset', 0, 10000) }
}
function keys(body: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(body).some(key => !allowed.includes(key))) throw bad('Invalid action fields.')
}
async function body(req: Request): Promise<Record<string, unknown>> {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new HttpError(415, 'Use application/json.')
  const length = Number(req.headers['content-length'] ?? 0)
  if (!Number.isFinite(length) || length < 0 || length > 16_000) throw new HttpError(413, 'Request is too large.')
  let raw: Buffer
  if (req.body !== undefined) {
    raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
  } else {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk)
      size += bytes.length
      if (size > 16_000) throw new HttpError(413, 'Request is too large.')
      chunks.push(bytes)
    }
    raw = Buffer.concat(chunks)
  }
  if (raw.length > 16_000) throw new HttpError(413, 'Request is too large.')
  let parsed: unknown
  try { parsed = JSON.parse(raw.toString('utf8')) } catch { throw bad('Invalid JSON request.') }
  if (!object(parsed)) throw bad('Expected a JSON object.')
  return parsed
}
function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || value.length > max) throw bad('Invalid text field.')
  return value.trim() || null
}
function checklist(value: unknown): { text: string; done: boolean }[] {
  if (!Array.isArray(value) || value.length > 50 || value.some(item => !object(item)
    || Object.keys(item).some(key => !['text', 'done'].includes(key))
    || typeof item.text !== 'string' || !item.text.trim() || item.text.length > 300 || typeof item.done !== 'boolean')) {
    throw bad('Invalid checklist.')
  }
  return value.map(item => ({ text: item.text.trim(), done: item.done }))
}
function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(data))
}

/** The service-role client must never be exposed to the browser. Inject dependencies for isolated tests. */
export function createOperationsHandler(admin: SupabaseClient, authenticate: (token: string) => Promise<string> = authenticateCognitoAccessToken) {
  async function staff(subject: string): Promise<Staff> {
    const link = await admin.from('cognito_profile_links').select('profile_id').eq('subject', subject).maybeSingle()
    if (link.error) throw fail()
    if (!link.data || !isUuid(link.data.profile_id)) throw new HttpError(403, 'Staff access is required.')
    const result = await admin.from('profiles').select(profileFields).eq('id', link.data.profile_id).maybeSingle()
    if (result.error) throw fail()
    const p = result.data
    if (!p || !isUuid(p.id) || p.account_status !== 'ACTIVE' || !['ADMIN', 'OFFICIAL'].includes(p.role))
      throw new HttpError(403, 'Active staff access is required.')
    let area = p.barangay_id
    if (!area) {
      const rows = await admin.from('barangays').select('id').eq('is_active', true).limit(2)
      if (rows.error) throw fail()
      if (rows.data?.length === 1) area = rows.data[0].id
    }
    if (!isUuid(area)) throw new HttpError(403, 'An active reporting area is required.')
    const active = await admin.from('barangays').select('id').eq('id', area).eq('is_active', true).maybeSingle()
    if (active.error) throw fail()
    if (!active.data) throw new HttpError(403, 'An active reporting area is required.')
    return { id: p.id, full_name: p.full_name, role: p.role as Staff['role'], barangay_id: area }
  }
  const scoped = (actor: Staff) => {
    let query = admin.from('damage_reports').select(reportFields).eq('barangay_id', actor.barangay_id)
    if (actor.role === 'OFFICIAL') query = query.eq('assignee_id', actor.id)
    return query
  }
  async function incident(actor: Staff, id: string) {
    const result = await scoped(actor).eq('id', id).maybeSingle()
    if (result.error) throw fail()
    if (!result.data) throw new HttpError(404, 'Incident not found.')
    return result.data
  }
  return async (req: Request, res: ServerResponse): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0')
    res.setHeader('CDN-Cache-Control', 'no-store')
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    try {
      const url = new URL(req.url ?? '', 'http://localhost')
      if (url.pathname !== '/api/operations') throw new HttpError(404, 'Not found.')
      const resource = url.searchParams.get('resource')
      const get = ['me', 'incidents', 'incident', 'summary', 'responders', 'activity', 'notifications', 'users']
      const post = ['assign', 'act']
      if (!resource || ![...get, ...post].includes(resource)) throw new HttpError(404, 'Unknown operation.')
      params(url, ['resource', ...(resource === 'incident' || resource === 'activity' ? ['id'] : []),
        ...['incidents', 'notifications', 'users', 'responders'].includes(resource) ? ['limit', 'offset'] : [],
        ...(resource === 'incidents' ? ['status', 'priority'] : [])])
      if (req.method !== (post.includes(resource) ? 'POST' : 'GET')) {
        res.setHeader('Allow', post.includes(resource) ? 'POST' : 'GET')
        throw new HttpError(405, 'Method not allowed.')
      }
      const header = req.headers.authorization
      if (typeof header !== 'string' || !/^Bearer [^\s]+$/.test(header) || header.length > 16_384)
        throw new HttpError(401, 'Sign in to access operations.')
      const actor = await staff(await authenticate(header.slice(7)))
      if (resource === 'me') { send(res, 200, { staff: actor }); return }
      if (resource === 'incident' || resource === 'activity') {
        const id = uuid(url.searchParams.get('id'))
        const report = await incident(actor, id)
        if (resource === 'incident') { send(res, 200, { incident: report }); return }
        const rows = await admin.from('incident_activity')
          .select('id,report_id,actor_id,action,at,from_status,to_status,from_acceptance_status,to_acceptance_status')
          .eq('report_id', id).order('at', { ascending: false }).limit(100)
        if (rows.error) throw fail()
        send(res, 200, { activity: rows.data ?? [] }); return
      }
      if (resource === 'incidents') {
        const { limit, offset } = page(url)
        const status = url.searchParams.get('status')
        const priority = url.searchParams.get('priority')
        if (status !== null && !statuses.includes(status) || priority !== null && !priorities.includes(priority)) throw bad('Invalid filter.')
        let query = scoped(actor)
        if (status) query = query.eq('workflow_status', status)
        if (priority) query = query.eq('dispatch_priority', priority)
        const result = await query.order('submitted_at', { ascending: false }).order('id').range(offset, offset + limit - 1)
        if (result.error) throw fail()
        send(res, 200, { incidents: result.data ?? [], limit, offset }); return
      }
      if (resource === 'summary') {
        const counts: Record<string, number> = {}
        for (const status of statuses) {
          let query = admin.from('damage_reports').select('id', { count: 'exact', head: true })
            .eq('barangay_id', actor.barangay_id).eq('workflow_status', status)
          if (actor.role === 'OFFICIAL') query = query.eq('assignee_id', actor.id)
          const result = await query
          if (result.error) throw fail()
          counts[status] = result.count ?? 0
        }
        send(res, 200, { counts }); return
      }
      if (resource === 'responders' || resource === 'users') {
        if (actor.role !== 'ADMIN') throw new HttpError(403, 'Administrator access is required.')
        const { limit, offset } = page(url)
        let query = admin.from('profiles').select(profileFields).eq('barangay_id', actor.barangay_id)
        if (resource === 'responders') query = query.eq('role', 'OFFICIAL').eq('account_status', 'ACTIVE')
        const result = await query.order('id').range(offset, offset + limit - 1)
        if (result.error) throw fail()
        send(res, 200, { [resource]: result.data ?? [], limit, offset }); return
      }
      if (resource === 'notifications') {
        const { limit, offset } = page(url)
        // Collect recent visible reports first; never query activity across an unscoped area.
        const reports = await scoped(actor).order('updated_at', { ascending: false }).limit(100)
        if (reports.error) throw fail()
        const ids = (reports.data ?? []).map(row => row.id)
        if (!ids.length) { send(res, 200, { notifications: [], limit, offset }); return }
        const result = await admin.from('incident_activity')
          .select('id,report_id,actor_id,action,at,from_status,to_status,from_acceptance_status,to_acceptance_status')
          .in('report_id', ids).order('at', { ascending: false }).range(offset, offset + limit - 1)
        if (result.error) throw fail()
        send(res, 200, { notifications: result.data ?? [], limit, offset }); return
      }
      const input = await body(req)
      keys(input, ['id', 'action', 'assigneeId', 'priority', 'dispatchNotes', 'checklist', 'rejectionReason'])
      const id = uuid(input.id)
      const action = resource === 'assign' ? 'assign' : input.action
      if (typeof action !== 'string' || !actions.includes(action as typeof actions[number]) || resource === 'act' && action === 'assign')
        throw bad('Invalid action.')
      if (resource === 'assign' && input.action !== undefined) throw bad('Invalid action fields.')
      if (adminActions.includes(action) && actor.role !== 'ADMIN') throw new HttpError(403, 'Administrator access is required.')
      if (responderActions.includes(action) && actor.role !== 'OFFICIAL') throw new HttpError(403, 'Responder access is required.')
      // Precheck visibility even though the RPC independently locks and authorizes the row.
      await incident(actor, id)
      const allowed = action === 'assign' ? ['id', 'assigneeId', 'priority', 'dispatchNotes', 'checklist']
        : action === 'reject' ? ['id', 'action', 'rejectionReason']
        : action === 'update_checklist' ? ['id', 'action', 'checklist'] : ['id', 'action']
      keys(input, allowed)
      const assignee = action === 'assign' ? uuid(input.assigneeId) : null
      const priority = action === 'assign' && typeof input.priority === 'string' && priorities.includes(input.priority) ? input.priority : null
      if (action === 'assign' && !priority) throw bad('Invalid priority.')
      const notes = action === 'assign' ? optionalText(input.dispatchNotes, 2000) : null
      const tasks = action === 'assign' || action === 'update_checklist' ? checklist(input.checklist) : null
      const reason = action === 'reject' ? optionalText(input.rejectionReason, 2000) : null
      if (action === 'reject' && !reason) throw bad('Rejection reason is required.')
      const result = await admin.rpc('api_staff_action', {
        actor_id: actor.id, report_id: id, action, assignee_id: assignee, priority,
        dispatch_notes: notes, checklist: tasks, rejection_reason: reason,
      })
      // SQL failures may contain database details; do not forward their messages.
      if (result.error) throw new HttpError(result.error.code === 'P0001' ? 409 : 503,
        result.error.code === 'P0001' ? 'Action could not be applied to this incident. Refresh and retry.' : 'Operations are temporarily unavailable.')
      send(res, 200, { incident: await incident(actor, id) })
    } catch (error) {
      send(res, error instanceof HttpError ? error.status : 503, {
        message: error instanceof HttpError ? error.message : 'Operations are temporarily unavailable.',
      })
    }
  }
}
