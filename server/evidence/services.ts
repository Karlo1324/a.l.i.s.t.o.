import { activeAccount } from '../auth/account.ts'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary'
import { HttpError, MAX_PHOTO_BYTES, type EvidenceServices, type Photo } from './evidence.ts'

import { photoFingerprint } from './photoFingerprint.ts'

export function createServices(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  const cloudName = env.CLOUDINARY_CLOUD_NAME
  const apiKey = env.CLOUDINARY_API_KEY
  const apiSecret = env.CLOUDINARY_API_SECRET
  if (!url || !anonKey || !serviceKey || !cloudName || !apiKey || !apiSecret) {
    throw new HttpError(503, 'Evidence service is not configured. Ask an administrator to configure the backend.')
  }
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  const boundedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) })
  const admin = createClient(url, serviceKey, { auth, global: { fetch: boundedFetch } })
  const identity = createClient(url, anonKey, { auth, global: { fetch: boundedFetch } })
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true })

  const list = async (actorId: string, filter: { reportIds?: string[]; photoId?: string }): Promise<Photo[]> => {
    const { data, error } = await admin.rpc('web_photo_access', {
      actor_id: actorId, report_ids: filter.reportIds ?? null, photo_id: filter.photoId ?? null,
    })
    if (error) throw new HttpError(503, 'Photo access is unavailable. Check that the evidence database migration is applied.')
    return data ?? []
  }

  async function saveFingerprint(imageId: string, bytes: Buffer) {
    const fingerprint = await photoFingerprint(bytes)
    const { error } = await admin.from('report_image_fingerprints').upsert(
      { image_id: imageId, ...fingerprint }, { onConflict: 'image_id', ignoreDuplicates: true })
    if (error) throw new Error('Could not store photo fingerprint.')
    return fingerprint.phash !== null
  }

  const services: EvidenceServices = {
    authenticate: (token: string) => activeAccount(identity, admin, token),
    async upload(actorId, reportId, bytes) {
      const { data: existing, error: reportError } = await admin.from('damage_reports').select('id').eq('id', reportId).maybeSingle()
      if (reportError) throw new HttpError(503, 'Could not verify this report draft.')
      if (existing) throw new HttpError(409, 'Photos cannot be added to a submitted report. Refresh your reports.')
      const { count: draftCount, error: draftError } = await admin.from('web_report_photos')
        .select('id', { count: 'exact', head: true }).eq('uploader_id', actorId).eq('intended_report_id', reportId)
      const { count: recentCount, error: quotaError } = await admin.from('web_report_photos')
        .select('id', { count: 'exact', head: true }).eq('uploader_id', actorId)
        .gte('created_at', new Date(Date.now() - 86_400_000).toISOString())
      if (draftError || quotaError) throw new HttpError(503, 'Photo uploads are unavailable. Apply the evidence database migration first.')
      // These guard normal usage, not concurrent distributed abuse. Enforce a
      // per-account request limit at the deployment gateway before public rollout.
      if ((draftCount ?? 0) >= 12 || (recentCount ?? 0) >= 60) throw new HttpError(429, 'Photo upload limit reached. Please try again later.')
      const id = randomUUID()
      const publicId = `alisto/evidence/${actorId}/${reportId}/${id}`
      try {
        const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream({
            public_id: publicId, resource_type: 'image', type: 'authenticated',
            overwrite: false, allowed_formats: ['jpg', 'jpeg', 'png', 'webp'], timeout: 30_000,
          }, (error, result) => {
            if (error || !result) {
              console.error('[evidence] Cloudinary upload failed', {
                code: error?.http_code,
                message: error?.message,
              })
              reject(new HttpError(502, 'Photo storage could not accept the image. Please retry.'))
            } else resolve(result)
          })
          stream.on('error', reject)
          stream.end(bytes)
        })
        if (uploaded.type !== 'authenticated' || uploaded.resource_type !== 'image' || uploaded.public_id !== publicId
          || !uploaded.asset_id || !['jpg', 'jpeg', 'png', 'webp'].includes(uploaded.format)
          || !(uploaded.bytes > 0 && uploaded.bytes < MAX_PHOTO_BYTES)) {
          throw new HttpError(502, 'Photo storage returned invalid evidence metadata.')
        }
        const { error } = await admin.from('web_report_photos').insert({
          id, uploader_id: actorId, intended_report_id: reportId,
          cloudinary_public_id: publicId, cloudinary_asset_id: uploaded.asset_id,
          version: uploaded.version, format: uploaded.format, byte_size: uploaded.bytes,
        })
        if (error) throw new HttpError(503, 'Could not register the uploaded photo. Please retry.')
      } catch (error) {
        try { await cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'authenticated', invalidate: true }) }
        catch { console.error('Evidence upload cleanup required for asset:', publicId) }
        throw error
      }
      // A missing migration or fingerprint failure must never delete registered evidence.
      try {
        if (!await saveFingerprint(id, bytes)) console.warn('[evidence] Exact fingerprint only:', id)
      } catch {
        console.warn('[evidence] Fingerprint deferred to backfill:', id)
      }
      return id
    },
    async submit(token, report, photoIds) {
      // Run this RPC as the resident, not service_role: SQL checks auth.uid().
      const caller = createClient(url, anonKey, { auth, global: { headers: { Authorization: `Bearer ${token}` }, fetch: boundedFetch } })
      const { data, error } = await caller.rpc('submit_web_resident_report', { d: report, photo_ids: photoIds })
      if (error) throw new HttpError(error.code === 'P0001' ? 400 : 503,
        error.code === 'P0001' ? error.message : 'Report submission is unavailable. Check the database migration and retry.')
      if (typeof data !== 'string' || !data.trim()) throw new HttpError(502, 'Report submission returned no tracking reference.')
      return data
    },
    list,
    async download(photo) {
      // This signed download URL is used ONLY server-to-server. Never redirect
      // the browser to it, or return Cloudinary's permanent signed CDN URL.
      let remote = cloudinary.utils.private_download_url(photo.cloudinary_public_id, photo.format, {
        resource_type: 'image', type: 'authenticated', attachment: false,
        expires_at: Math.floor(Date.now() / 1000) + 60,
      })
      const signal = AbortSignal.timeout(20_000)
      for (let redirects = 0; redirects <= 3; redirects++) {
        const target = new URL(remote)
        if (target.protocol !== 'https:' || !['api.cloudinary.com', 'res.cloudinary.com'].includes(target.hostname)) {
          throw new HttpError(502, 'Invalid photo storage response.')
        }
        const response = await fetch(target, { redirect: 'manual', signal })
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location')
          await response.body?.cancel()
          if (!location) break
          remote = new URL(location, target).href
          continue
        }
        if (!response.ok || !response.body) { await response.body?.cancel(); break }
        const reader = response.body.getReader()
        const parts: Buffer[] = []
        let size = 0
        try {
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            size += value.length
            if (size >= MAX_PHOTO_BYTES) throw new HttpError(502, 'Stored photo exceeds the permitted size.')
            parts.push(Buffer.from(value))
          }
        } finally { await reader.cancel() }
        const mime = photo.format === 'jpg' || photo.format === 'jpeg' ? 'image/jpeg' : `image/${photo.format}`
        return { bytes: Buffer.concat(parts), mime }
      }
      throw new HttpError(502, 'Could not retrieve the private photo. Please refresh and retry.')
    },
  }
  const backfill = {
    async pending(limit: number, after: string | null) {
      const { data, error } = await admin.rpc('pending_photo_fingerprints', { p_limit: limit, p_after: after })
      if (error || !data) throw new Error('Cannot list pending photos. Check the fingerprint migration.')
      const pending: { image_id: string; cloudinary_public_id: string }[] = data
      if (!pending.length) return []
      const { data: photos, error: lookupError } = await admin.from('web_report_photos')
        .select('id, report_id, cloudinary_public_id, cloudinary_asset_id, format, version, byte_size')
        .in('id', pending.map(row => row.image_id))
      if (lookupError) throw new Error('Cannot read evidence metadata.')
      return pending.map(row => ({
        id: row.image_id,
        photo: photos.find(photo => photo.id === row.image_id && photo.report_id && photo.cloudinary_public_id === row.cloudinary_public_id),
      }))
    },
    async process(photo: Photo) {
      const { bytes } = await services.download(photo)
      if (!bytes.length || bytes.length !== photo.byte_size) throw new Error('Incomplete evidence download.')
      return saveFingerprint(photo.id, bytes)
    },
  }
  return { services, ticketSecret: apiSecret, backfill }
}
