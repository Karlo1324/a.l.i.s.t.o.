import test from 'node:test'
import assert from 'node:assert/strict'
import { bearerToken, requireRole } from '../server/auth/token.ts'
import { HttpError } from '../server/evidence/evidence.ts'

test('Bearer parser accepts scheme casing without changing the opaque token', () => {
  assert.equal(bearerToken('bEaReR opaque.Token-_'), 'opaque.Token-_')
})

test('Bearer parser rejects ambiguous, missing and oversized credentials', () => {
  for (const header of [undefined, null, [], ['Bearer token'], 'Basic token', 'Bearer ', 'Bearer  token', 'Bearer token extra', 'Bearer token\n', ' Bearer token', 'Bearer ' + 'a'.repeat(16_384)]) {
    assert.throws(() => bearerToken(header), (error: unknown) => error instanceof HttpError && error.status === 401)
  }
})

test('action roles fail closed and distinguish administrators from responders', () => {
  for (const role of [undefined, null, 'RESIDENT', 'admin', {}, ['ADMIN']]) {
    assert.throws(() => requireRole(role, ['ADMIN', 'OFFICIAL']), (error: unknown) => error instanceof HttpError && error.status === 403)
  }
  requireRole('ADMIN', ['ADMIN', 'OFFICIAL'])
  requireRole('OFFICIAL', ['ADMIN', 'OFFICIAL'])
  assert.throws(() => requireRole('OFFICIAL', ['ADMIN']))
  assert.throws(() => requireRole('ADMIN', ['OFFICIAL']))
})
