import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary'
import { HttpError, MAX_PHOTO_BYTES, type EvidenceServices, type Photo } from './evidence.ts'

export function createServices(env: NodeJS.ProcessEnv = process.env): { services: EvidenceServices; ticketSecret: string } {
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

  const services: EvidenceServices = {
    async authenticate(token) {
      // getUser verifies with the auth server; never trust a locally decoded JWT.
      const { data, error } = await identity.auth.getUser(token)
      if (error || !data.user) throw new HttpError(401, 'Your session has expired. Sign in again.')
      const { data: profile, error: profileError } = await admin.from('profiles').select('account_status').eq('id', data.user.id).maybeSingle()
      if (profileError) {
        console.error('[evidence] account profile lookup failed', { code: profileError.code, message: profileError.message })
        throw new HttpError(503, 'Account verification is temporarily unavailable.')
      }
      if (profile?.account_status !== 'ACTIVE') throw new HttpError(403, 'An active account is required.')
      return data.user.id
    },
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
        return id
      } catch (error) {
        try { await cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'authenticated', invalidate: true }) }
        catch { console.error('Evidence upload cleanup required for asset:', publicId) }
        throw error
      }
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
  return { services, ticketSecret: apiSecret }
}
