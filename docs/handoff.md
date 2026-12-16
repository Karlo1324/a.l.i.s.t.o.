# Handoff

## 1. The Goal

Support profile photos for residents and staff: let users select and replace a photo, move and zoom it within a square crop, compress it before upload, and display the saved photo consistently across profile and resident ID views. The related ML duplicate-report feature was also reviewed to confirm whether it compares report photos.

## 2. Current State

- The profile photo editor has a crop modal with drag-to-position and zoom controls. On save, it crops to a square, encodes JPEG, and iteratively reduces quality and dimensions toward a 500 KB target before calling the existing upload endpoint.
- The resident profile editor uses a compact photo control to avoid squeezing the resident name and contact details.
- The resident Home card and resident ID modal show the saved profile photo; initials remain as the fallback when no photo is available.
- A shared in-memory cache fetches and retains a blob URL so the photo can reappear immediately when navigating between pages. Newly uploaded photos refresh the cache.
- Profile photos are served through the existing authenticated/private backend flow. The Supabase migration `supabase/migrations/202612060006_private_profile_photos.sql` still needs to be applied in Supabase if it has not already been.
- **ML duplicate detection does not currently compare photos.** It evaluates report text similarity and category, location, and time constraints. The API does not send image data or photo references to the ML service.

## 3. Files Involved

- `src/components/ProfilePhotoEditor.tsx` — photo picker, crop modal, drag/zoom, JPEG compression, and upload.
- `src/lib/profilePhotoCache.ts` — shared in-memory cache of authenticated profile-photo blob URLs.
- `src/resident/Profile.tsx` — resident profile photo control and compact layout.
- `src/resident/Home.tsx` — profile-photo display in the resident Home card and ID modal.
- `api/profile-photo.ts` — profile-photo API endpoint.
- `server/profiles/profilePhotos.ts` and `server/profiles/profilePhotoServices.ts` — authenticated private photo links and storage services.
- `supabase/migrations/202612060006_private_profile_photos.sql` — database schema for profile-photo metadata.
- `api/duplicates.ts` — authenticated ML duplicate-check API proxy; currently sends report fields, not photos.
- `src/admin/Verification.tsx` — duplicate-check request and review UI.
- `ml-model/duplicate_detection.py` — duplicate algorithm based on text, category, distance, and time.
- `ml-model/test_duplicate_detection.py` — ML duplicate-description tests.

## 4. What Changed

- Replaced immediate photo uploads with a modal editing flow. Selecting an image opens a square preview; users can drag and zoom, then save the processed crop.
- Compression exports JPEG and makes repeated attempts with lower quality and smaller dimensions, aiming for 500 KB or less while remaining under the backend's 4 MB limit.
- Adjusted the resident profile view to use the compact photo control, so its help text does not crowd the account details.
- Added photo retrieval and display to the resident Home card and resident ID modal.
- Added an in-memory cache shared by the editor and resident views to reduce the brief initial/avatar flash when changing pages.
- Confirmed that ML duplicate matching is **not image-based**. No image matching was implemented during this work.

## 5. What Failed and Why

- An initial TypeScript check found an existing caller passing `inverse` to `ProfilePhotoEditor`, which the component's prop type did not declare. The prop was added for compatibility.
- A subsequent edit briefly introduced a missing parenthesis in the compression loop; it was fixed, and TypeScript passed afterward.
- No remaining test or typecheck failures were observed in the latest validations.
- The production build reports a large-chunk warning for an existing bundle; the build itself succeeds.
- Photo-based ML duplicate detection remains unimplemented, rather than failing: the current request payload and Python model contain no photo inputs or image-similarity logic.

## 6. Next Steps

1. If needed, apply `supabase/migrations/202612060006_private_profile_photos.sql` to the target Supabase project and verify required Cloudinary/backend environment variables are configured without exposing secrets.
2. Manually test selecting, dragging, zooming, canceling, and saving a photo on desktop and mobile; confirm it updates on Profile, the Home resident card, and the resident ID modal without a navigation flash.
3. Check the photo-cache behavior when signing out, switching accounts, replacing a photo, and when cached links expire. Cache is currently memory-only and keyed by the authenticated user ID decoded from the token.
4. If photo-based duplicate reports are desired, design and implement that separately: securely provide photos to the ML service, define an image-similarity approach and thresholds, update API validation and the review UI, and add tests. The current feature does not perform photo matching.
5. Re-run `npx tsc --noEmit`, `npm run typecheck:api`, `npm run test:evidence`, `git diff --check`, and `npm run build` after any follow-up changes.
