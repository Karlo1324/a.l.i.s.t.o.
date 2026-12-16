import { HttpError } from '../http/response.ts'

/** Parse credentials only; identity must still be verified by the service or caller-scoped RPC. */
export function bearerToken(header: unknown, message = 'Sign in to continue.'): string {
  if (typeof header !== 'string' || header.length > 16_384 || !/^Bearer [^\s]+$/i.test(header)) {
    throw new HttpError(401, message)
  }
  return header.slice(7)
}

export function requireRole(role: unknown, allowed: readonly string[], message = 'Staff access is required.'): void {
  if (typeof role !== 'string' || !allowed.includes(role)) throw new HttpError(403, message)
}
