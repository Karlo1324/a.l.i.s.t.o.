import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'
import exec from 'k6/execution'
import { randomBytes } from 'k6/crypto'

const phase = __ENV.LAB_PHASE
const origin = __ENV.LAB_ORIGIN || ''
const loopback = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
if (!loopback && (!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) || __ENV.LAB_APPROVED_ORIGIN !== origin)) {
  throw new Error('Set LAB_ORIGIN and LAB_APPROVED_ORIGIN to the same approved HTTPS staging origin.')
}

const pending = { executor: 'shared-iterations', vus: 1, iterations: 1, maxDuration: '30s', exec: 'smoke' }
const read = (vus, duration, startTime = '0s', execName = 'queue') => ({
  executor: 'constant-vus', vus, duration, startTime, exec: execName, gracefulStop: '0s',
})
const scenarios = {
  smoke: { smoke: pending },
  baseline: { baseline: read(1, '2m') },
  load: {
    ramp: { executor: 'ramping-vus', startVUs: 1, stages: [{ duration: '30s', target: 4 }], exec: 'queue', gracefulRampDown: '0s', gracefulStop: '0s' },
    steady_read: read(4, '5m', '30s'),
    steady_write: { executor: 'per-vu-iterations', vus: 1, iterations: 20, startTime: '30s', maxDuration: '5m', exec: 'write', gracefulStop: '0s' },
  },
  stress: {
    stress: { executor: 'ramping-vus', startVUs: 4, stages: [
      { duration: '1m', target: 4 }, { duration: '30s', target: 7 }, { duration: '1m', target: 7 },
      { duration: '30s', target: 10 }, { duration: '1m', target: 10 }, { duration: '30s', target: 0 },
    ], exec: 'queue', gracefulRampDown: '0s', gracefulStop: '0s' },
  },
  recovery: { recovery_probe: read(1, '1m'), recovery_smoke: { ...pending, startTime: '1m' } },
}
if (!Object.hasOwn(scenarios, phase)) throw new Error('Set LAB_PHASE to smoke, baseline, load, stress, or recovery.')
const writes = ['smoke', 'load', 'recovery'].includes(phase)
const { LAB_API_KEY: key, LAB_STAFF_TOKEN: staff, LAB_RESIDENT_TOKEN: resident, LAB_SEEDED_REF: seeded } = __ENV
if (!key || !staff || (writes && (!resident || staff === resident))) throw new Error('Provide a public API key and separate test account tokens for the selected phase.')
if (phase !== 'smoke' && !seeded) throw new Error('Set LAB_SEEDED_REF to a known pending test report reference.')
const lat = Number(__ENV.LAB_LAT)
const lng = Number(__ENV.LAB_LNG)
if (writes && (!__ENV.LAB_LAT?.trim() || !__ENV.LAB_LNG?.trim() || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))) {
  throw new Error('Provide test barangay coordinates with LAB_LAT and LAB_LNG.')
}

const timing = new Trend('lab_rpc_ms', true)
const workflowTiming = new Trend('lab_submit_to_queue_ms', true)
const failure = new Rate('lab_http_failure')
const correctness = new Rate('lab_business_ok')
const limits = (scenario, avg, p95, failures, checks) => ({
  [`lab_rpc_ms{scenario:${scenario}}`]: [...(avg === null ? [] : [`avg<${avg}`]), `p(95)<${p95}`],
  [`lab_http_failure{scenario:${scenario}}`]: [failures],
  [`lab_business_ok{scenario:${scenario}}`]: [checks],
})
export const options = {
  scenarios: scenarios[phase],
  summaryTrendStats: ['count', 'avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: phase === 'load' ? {
    ...limits('steady_read', 750, 1500, 'rate<0.01', 'rate>=0.99'),
    ...limits('steady_write', 1000, 2000, 'rate<0.01', 'rate>=0.99'),
  } : phase === 'recovery' ? limits('recovery_probe', null, 1500, 'rate==0', 'rate==1') : {},
}

let consecutiveFailures = 0
function rpc(operation, token, body) {
  const tags = { name: operation, operation }
  if (phase === 'stress') {
    const elapsed = Date.now() - exec.scenario.startTime
    tags.stage = elapsed < 60000 ? '4-vu' : elapsed < 90000 ? 'ramp' : elapsed < 150000 ? '7-vu' : elapsed < 180000 ? 'ramp' : elapsed < 240000 ? '10-vu' : 'ramp-down'
  }
  const response = http.post(`${origin}/rest/v1/rpc/${operation}`, JSON.stringify(body), {
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    tags, redirects: 0, timeout: '8s',
  })
  const failed = response.status !== 200
  timing.add(response.timings.duration, tags)
  failure.add(failed, tags)
  if (response.status === 429) exec.test.abort('Provider rate-limited the test.')
  if (response.status === 401 || response.status === 403) exec.test.abort('Test authentication or authorization failed.')
  consecutiveFailures = failed ? consecutiveFailures + 1 : 0
  if (consecutiveFailures >= 3) exec.test.abort('Three consecutive RPC failures in one VU.')
  let data
  try { data = response.json() } catch { /* Invalid response is counted by the business check. */ }
  return { data, tags, failed }
}

function verify(result, label, predicate) {
  const passed = check(result, { [label]: ({ failed, data }) => !failed && predicate(data) }, result.tags)
  correctness.add(passed, result.tags)
  return passed
}

function submit() {
  const bytes = new Uint8Array(randomBytes(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  const result = rpc('submit_resident_report', resident, { d: {
    id, category: 'road', title: 'LAB10 synthetic report', description: 'Staging performance fixture; not a real incident.',
    lat, lng, source: 'MANUAL', landmark: 'Lab 10 test fixture', affected: 0, danger: false, anonymous: true, paths: [],
  } })
  return verify(result, 'submission returns the test report reference', data => data === `ALI-${id}`) ? result.data : null
}

function readQueue(reference) {
  return verify(rpc('official_reports', staff, {}), 'staff feed includes the pending test reference', data =>
    Array.isArray(data) && data.some(row => row?.code === reference && String(row.status).toUpperCase() === 'PENDING'))
}

export function smoke() {
  const startedAt = Date.now()
  const reference = submit()
  if (!reference || !readQueue(reference)) exec.test.abort('Submit-to-queue smoke check failed.')
  workflowTiming.add(Date.now() - startedAt)
}

export function queue() {
  readQueue(seeded)
  sleep(5)
}

export function write() {
  submit()
  sleep(15)
}
