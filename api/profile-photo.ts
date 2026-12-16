import { withApiMiddleware } from '../server/http/middleware.ts'
import { createProfilePhotoHandler } from '../server/profiles/profilePhotos.ts'
import { createProfilePhotoServices } from '../server/profiles/profilePhotoServices.ts'

let handler: ReturnType<typeof createProfilePhotoHandler> | undefined

export default withApiMiddleware(async (req, res) => {
  if (!handler) {
    const env = createProfilePhotoServices()
    const secret = process.env.CLOUDINARY_API_SECRET
    if (!secret) throw new Error('Profile photo signing key is not configured.')
    handler = createProfilePhotoHandler(env, secret)
  }
  await handler(req, res)
}, 'Profile photo service is unavailable.')
