import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'

export async function startLocalModel() {
  const cwd = fileURLToPath(new URL('../../ml-model/', import.meta.url))
  const python = fileURLToPath(new URL(process.platform === 'win32'
    ? '../../ml-model/.venv/Scripts/python.exe' : '../../ml-model/.venv/bin/python', import.meta.url))
  const secret = randomBytes(32).toString('hex')
  const env: NodeJS.ProcessEnv = { ALISTO_ML_SECRET: secret }
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const child = spawn(python, ['-m', 'uvicorn', 'server:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log'], {
    cwd, env, stdio: 'inherit',
  })
  await once(child, 'spawn')
  process.env.ALISTO_ML_URL = 'http://127.0.0.1:8000'
  process.env.ALISTO_ML_SECRET = secret
  child.once('exit', () => {
    delete process.env.ALISTO_ML_URL
    delete process.env.ALISTO_ML_SECRET
    console.info('Local ML stopped. Nearby and photo checks remain available.')
  })
  return child
}
