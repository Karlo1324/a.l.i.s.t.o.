import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createOperationsHandler } from '../server/operations/operations.ts'

const ADMIN = '11111111-1111-4111-8111-111111111111'
const OFFICIAL = '22222222-2222-4222-8222-222222222222'
const AREA = '33333333-3333-4333-8333-333333333333'
const REPORT = '44444444-4444-4444-8444-444444444444'

type Row = Record<string, unknown>
function setup(role: 'ADMIN' | 'OFFICIAL' | 'USER' = 'OFFICIAL', assigned = OFFICIAL) {
  const calls: { table: string; filters: [string, unknown][] }[] = []
  const rpcCalls: unknown[] = []
  const data: Record<string, Row[]> = {
    cognito_profile_links: [{ subject: 'verified-subject', profile_id: role === 'ADMIN' ? ADMIN : OFFICIAL }],
    profiles: [{ id: role === 'ADMIN' ? ADMIN : OFFICIAL, full_name: 'Staff', role, account_status: 'ACTIVE', barangay_id: AREA }],
    barangays: [{ id: AREA, is_active: true }],
    damage_reports: [{ id: REPORT, barangay_id: AREA, assignee_id: assigned, workflow_status: 'assigned', updated_at: '2026-01-01', submitted_at: '2026-01-01' }],
    incident_activity: [],
  }
  function from(table: string) {
    const filters: [string, unknown][] = []
    calls.push({ table, filters })
    let max = Infinity
    let range: [number, number] | null = null
    const rows = () => {
      let values = data[table].filter(row => filters.every(([key, value]) => row[key] === value))
      if (range) values = values.slice(range[0], range[1] + 1)
      return values.slice(0, max)
    }
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { filters.push([key, value]); return query },
      in: () => query,
      order: () => query,
      limit: (n: number) => { max = n; return query },
      range: (a: number, b: number) => { range = [a, b]; return query },
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (result: { data: Row[]; error: null; count: number }) => void) =>
        Promise.resolve({ data: rows(), error: null, count: rows().length }).then(resolve),
    }
    return query
  }
  const admin = { from, rpc: async (_name: string, args: unknown) => { rpcCalls.push(args); return { error: null } } } as unknown as SupabaseClient
  const handler = createOperationsHandler(admin, async () => 'verified-subject')
  async function request(resource: string, method = 'GET', input?: Row) {
    const req = { method, url: `/api/operations?resource=${resource}`, headers: {
      authorization: 'Bearer verified-token', 'content-type': 'application/json',
    }, body: input } as unknown as IncomingMessage
    const headers: Record<string, string> = {}
    let result: unknown
    const res = { statusCode: 200, setHeader: (key: string, value: string) => { headers[key] = value },
      end: (value: string) => { result = JSON.parse(value) } } as unknown as ServerResponse
    await handler(req, res)
    return { status: res.statusCode, result: result as Record<string, unknown>, headers }
  }
  return { calls, rpcCalls, request }
}

test('denies nonstaff profiles even with a valid subject', async () => {
  const app = setup('USER')
  const result = await app.request('incidents')
  assert.equal(result.status, 403)
  assert.equal(app.calls.some(call => call.table === 'damage_reports'), false)
})

test('official only sees their own assigned incident, including activity', async () => {
  const app = setup('OFFICIAL', ADMIN)
  assert.equal((await app.request('incident&id=' + REPORT)).status, 404)
  assert.equal((await app.request('activity&id=' + REPORT)).status, 404)
  assert.equal((await app.request('act', 'POST', { id: REPORT, action: 'accept' })).status, 404)
  assert.equal(app.rpcCalls.length, 0)
  assert.equal(app.calls.some(call => call.table === 'incident_activity'), false)
})

test('official cannot perform administrator actions or list users', async () => {
  const app = setup()
  assert.equal((await app.request('act', 'POST', { id: REPORT, action: 'verify' })).status, 403)
  assert.equal((await app.request('assign', 'POST', { id: REPORT, assigneeId: OFFICIAL, priority: 'high', checklist: [] })).status, 403)
  assert.equal((await app.request('users')).status, 403)
  assert.equal(app.rpcCalls.length, 0)
})

test('passes only validated fields and verified database actor ID to RPC', async () => {
  const app = setup('ADMIN')
  const result = await app.request('assign', 'POST', {
    id: REPORT, assigneeId: OFFICIAL, priority: 'high', checklist: [{ text: ' Check ', done: false }],
  })
  assert.equal(result.status, 200)
  assert.equal(result.headers['Cache-Control'], 'private, no-store, max-age=0')
  assert.deepEqual(app.rpcCalls, [{ actor_id: ADMIN, report_id: REPORT, action: 'assign', assignee_id: OFFICIAL,
    priority: 'high', dispatch_notes: null, checklist: [{ text: 'Check', done: false }], rejection_reason: null }])
})

test('rejects malformed IDs, extra params and injected action fields', async () => {
  const app = setup('ADMIN')
  assert.equal((await app.request('incident&id=bad')).status, 400)
  assert.equal((await app.request('incidents&limit=1000')).status, 400)
  assert.equal((await app.request('incidents&resource=users')).status, 400)
  assert.equal((await app.request('act', 'POST', { id: REPORT, action: 'reopen', assigneeId: OFFICIAL })).status, 400)
  assert.equal(app.rpcCalls.length, 0)
})
