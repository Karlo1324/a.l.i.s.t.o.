import { MAX_REPORT_PHOTO_BYTES } from './reportPhoto'

const endpoint = '/api/evidence'

export function isEvidenceId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function request(token: string, action: string, body: Blob | string, reportId?: string): Promise<unknown> {
  if (!token.trim()) throw new Error('Sign in again before accessing report evidence.')
  let response: Response
  try {
    response = await fetch(`${endpoint}?action=${action}${reportId ? `&reportId=${encodeURIComponent(reportId)}` : ''}`, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': typeof body === 'string' ? 'application/json' : body.type,
      },
      body,
    })
  } catch {
    throw new Error('Could not connect to the evidence service. Check your connection and retry.')
  }
  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new Error(`The evidence service returned an invalid response (${response.status}).`)
  }
  if (!response.ok) {
    throw new Error(object(data) && typeof data.message === 'string' && data.message.trim()
      ? data.message : `Evidence request failed (${response.status}).`)
  }
  return data
}

export async function uploadEvidence(token: string, reportId: string, blob: Blob): Promise<string> {
  if (!isEvidenceId(reportId)) throw new Error('Invalid report ID.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('Choose a JPEG, PNG, or WebP photo.')
  if (!blob.size || blob.size >= MAX_REPORT_PHOTO_BYTES) throw new Error('Choose a photo under 4 MB.')
  const data = await request(token, 'upload', blob, reportId)
  if (!object(data) || !isEvidenceId(data.id)) throw new Error('The evidence service did not return a valid photo ID.')
  return data.id
}

export async function submitEvidenceReport(token: string, report: Record<string, unknown>, photoIds: string[]): Promise<{ id: string; code: string }> {
  if (!isEvidenceId(report.id) || !photoIds.every(isEvidenceId)) throw new Error('Invalid report or photo ID.')
  const data = await request(token, 'submit', JSON.stringify({ report, photoIds }))
  if (!object(data) || !isEvidenceId(data.id) || data.id !== report.id || typeof data.code !== 'string' || !data.code.trim()) {
    throw new Error('The evidence service did not return a valid report reference. Retry this submission.')
  }
  return { id: data.id, code: data.code }
}

function viewLink(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith(`${endpoint}?`)) throw new Error('Invalid evidence view link.')
  const url = new URL(value, 'https://evidence.invalid')
  if (url.pathname !== endpoint || url.hash || url.searchParams.getAll('action').length !== 1
    || url.searchParams.get('action') !== 'view' || url.searchParams.getAll('ticket').length !== 1
    || !url.searchParams.get('ticket')?.trim()) throw new Error('Invalid evidence view link.')
  return `${url.pathname}${url.search}`
}

export type EvidencePhotoLink = { id: string; url: string }

export async function loadEvidencePhotos(token: string, reportIds: string[]) {
  if (!reportIds.every(isEvidenceId)) throw new Error('Invalid report ID.')
  const ids = [...new Set(reportIds)]
  const links = new Map<string, EvidencePhotoLink[]>()
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100)
    const data = await request(token, 'links', JSON.stringify({ reportIds: batch }))
    if (!object(data) || !Array.isArray(data.photos)) throw new Error('The evidence service returned invalid photo links.')
    for (const photo of data.photos) {
      if (!object(photo) || !isEvidenceId(photo.id) || !isEvidenceId(photo.reportId) || !batch.includes(photo.reportId)) {
        throw new Error('The evidence service returned invalid photo metadata.')
      }
      const link = { id: photo.id, url: viewLink(photo.url) }
      links.set(photo.reportId, [...(links.get(photo.reportId) ?? []), link])
    }
  }
  return links
}

export async function loadEvidenceLinks(token: string, reportIds: string[]): Promise<Map<string, string[]>> {
  const photos = await loadEvidencePhotos(token, reportIds)
  return new Map(Array.from(photos, ([id, links]) => [id, links.map(link => link.url)]))
}
