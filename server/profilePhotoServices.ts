import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary'
import { HttpError, MAX_PHOTO_BYTES, validateImage } from './evidence.ts'

export type ProfilePhoto = {
  id: string
  profile_id: string
  cloudinary_public_id: string
  cloudinary_asset_id: string
  format: string
  version: number
  byte_size: number
  updated_at: string
}

export interface ProfilePhotoServices {
  authenticate(token: string): Promise<string>
  current(profileId: string): Promise<ProfilePhoto | null>
  upload(profileId: string, bytes: Buffer, mime: string): Promise<ProfilePhoto>
  download(photo: ProfilePhoto): Promise<{ bytes: Buffer; mime: string }>
}

export function createProfilePhotoServices(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  const cloudName = env.CLOUDINARY_CLOUD_NAME
  const apiKey = env.CLOUDINARY_API_KEY
  const apiSecret = env.CLOUDINARY_API_SECRET
  if (!url || !anonKey || !serviceKey || !cloudName || !apiKey || !apiSecret) {
    throw new HttpError(503, 'Profile photo service is not configured.')
  }
  const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  const boundedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000) })
  const admin = createClient(url, serviceKey, { auth, global: { fetch: boundedFetch } })
  const identity = createClient(url, anonKey, { auth, global: { fetch: boundedFetch } })
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true })

  return {
    async authenticate(token: string) {
      const { data, error } = await identity.auth.getUser(token)
      if (error || !data.user) throw new HttpError(401, 'Your session has expired. Sign in again.')
      const { data: profile, error: profileError } = await admin.from('profiles')
        .select('account_status').eq('id', data.user.id).maybeSingle()
      if (profileError) {
        console.error('[profile-photo] account check failed', { code: profileError.code, message: profileError.message })
        throw new HttpError(503, 'Account verification is temporarily unavailable.')
      }
      if (profile?.account_status !== 'ACTIVE') throw new HttpError(403, 'An active account is required.')
      return data.user.id
    },

    async current(profileId: string): Promise<ProfilePhoto | null> {
      const { data, error } = await admin.from('profile_photos').select('*').eq('profile_id', profileId).maybeSingle()
      if (error) {
        console.error('[profile-photo] metadata lookup failed', { code: error.code, message: error.message })
        throw new HttpError(503, 'Profile photo is unavailable. Apply the profile photo database migration.')
      }
      return data as ProfilePhoto | null
    },

    async upload(profileId: string, bytes: Buffer, mime: string): Promise<ProfilePhoto> {
      validateImage(bytes, mime)
      if (bytes.length >= MAX_PHOTO_BYTES) throw new HttpError(413, 'Choose a photo under 4 MB.')
      const previous = await this.current(profileId)
      const publicId = `alisto/profiles/${profileId}/${randomUUID()}`
      const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
          public_id: publicId,
          resource_type: 'image',
          type: 'authenticated',
          overwrite: false,
          allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
          timeout: 30_000,
        }, (responseError, result) => {
          if (responseError || !result) {
            console.error('[profile-photo] Cloudinary upload failed', {
              code: responseError?.http_code,
              message: responseError?.message,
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
        try { await cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'authenticated', invalidate: true }) } catch { /* Cleanup is best effort. */ }
        throw new HttpError(502, 'Photo storage returned invalid profile image metadata.')
      }
      const { data, error } = await admin.from('profile_photos').upsert({
        profile_id: profileId,
        cloudinary_public_id: publicId,
        cloudinary_asset_id: uploaded.asset_id,
        format: uploaded.format,
        version: uploaded.version,
        byte_size: uploaded.bytes,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'profile_id' }).select('*').single()
      if (error || !data) {
        try { await cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'authenticated', invalidate: true }) } catch { /* Cleanup is best effort. */ }
        console.error('[profile-photo] metadata save failed', { code: error?.code, message: error?.message })
        throw new HttpError(503, 'Could not save the profile photo. Apply the profile photo database migration.')
      }
      if (previous?.cloudinary_public_id && previous.cloudinary_public_id !== publicId) {
        try { await cloudinary.uploader.destroy(previous.cloudinary_public_id, { resource_type: 'image', type: 'authenticated', invalidate: true }) }
        catch { console.error('[profile-photo] old photo cleanup failed') }
      }
      return data as ProfilePhoto
    },

    async download(photo: ProfilePhoto): Promise<{ bytes: Buffer; mime: string }> {
      let remote = cloudinary.utils.private_download_url(photo.cloudinary_public_id, photo.format, {
        resource_type: 'image', type: 'authenticated', attachment: false,
        expires_at: Math.floor(Date.now() / 1000) + 60,
      })
      const signal = AbortSignal.timeout(20_000)
      for (let redirects = 0; redirects <= 3; redirects++) {
        const target = new URL(remote)
        if (target.protocol !== 'https:' || !['api.cloudinary.com', 'res.cloudinary.com'].includes(target.hostname)) {
          throw new HttpError(502, 'Invalid profile photo storage response.')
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
        const chunks: Buffer[] = []
        let size = 0
        try {
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            size += value.length
            if (size >= MAX_PHOTO_BYTES) throw new HttpError(502, 'Stored profile photo exceeds the permitted size.')
            chunks.push(Buffer.from(value))
          }
        } finally { await reader.cancel() }
        return {
          bytes: Buffer.concat(chunks),
          mime: photo.format === 'jpg' || photo.format === 'jpeg' ? 'image/jpeg' : `image/${photo.format}`,
        }
      }
      throw new HttpError(502, 'Could not retrieve the private profile photo.')
    },
  }
}
