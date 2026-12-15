const { createServer } = require('node:http')
const { spawn } = require('node:child_process')

const binary = process.argv[2] || 'k6'
let submitted
const server = createServer(async (req, res) => {
  const send = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  if (req.method !== 'POST' || req.headers.apikey !== 'fixture-key') return send(403, null)
  if (req.url === '/rest/v1/rpc/submit_resident_report' && req.headers.authorization === 'Bearer fixture-resident') {
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const { d } = JSON.parse(Buffer.concat(chunks).toString())
      if (!/^[\da-f-]{36}$/.test(d.id) || d.paths?.length !== 0) return send(400, null)
      submitted = `ALI-${d.id}`
      return send(200, submitted)
    } catch { return send(400, null) }
  }
  if (req.url === '/rest/v1/rpc/official_reports' && req.headers.authorization === 'Bearer fixture-staff') {
    return send(200, submitted ? [{ code: submitted, status: 'PENDING' }] : [])
  }
  return send(403, null)
})
server.on('error', error => { console.error(error.message); process.exitCode = 1 })
server.listen(0, '127.0.0.1', () => {
  const script = require('node:path').join(__dirname, 'performance-test.js')
  const child = spawn(binary, ['run', script], { stdio: 'inherit', env: {
    ...process.env, LAB_PHASE: 'smoke', LAB_ORIGIN: `http://127.0.0.1:${server.address().port}`,
    LAB_API_KEY: 'fixture-key', LAB_RESIDENT_TOKEN: 'fixture-resident', LAB_STAFF_TOKEN: 'fixture-staff',
    LAB_LAT: '6.8', LAB_LNG: '125.2', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1',
  } })
  child.on('error', error => { console.error(error.message); process.exitCode = 1; server.close() })
  child.on('exit', code => { process.exitCode = code ?? 1; server.close() })
})
