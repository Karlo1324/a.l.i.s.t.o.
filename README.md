# A.L.I.S.T.O.

Automated Local Incident & Spatial Tracking Operations connects residents with barangay staff. Residents can submit geotagged reports and track them by reference number. Staff can verify reports, assign responders, monitor incidents on a map, and publish broadcasts to signed-in residents.

## Project layout

| Folder | Contents |
| --- | --- |
| `src/landing/`, `src/admin/`, `src/resident/` | Landing page, staff dashboard, and resident web screens |
| `src/components/`, `src/lib/`, `src/data/` | Shared UI, client services, and data types |
| `resident/` | Standalone resident HTML entry, PWA build plugin, and service worker |
| `apps/resident-mobile/` | Native Expo app |
| `api/`, `server/` | Vercel routes, shared backend logic, and local HTTP/Socket.IO server |
| `public/` | Static assets, including the canonical Android builds in `public/apk-releases/` |
| `supabase/`, `ml-model/` | Database migrations, Edge Functions, and Python ML service |
| `tests/` | Automated tests and performance fixtures |
| `docs/` | [ML guide](docs/ML_GUIDE.md), [handoff](docs/handoff.md), and [performance analysis](docs/performance/performance-analysis.md) |

## Run the web app locally

1. Install Node.js 22 with npm. Open a terminal in the repository root, beside this README.
2. Install dependencies. The setup script installs both the web app and the native Android app.

   ```sh
   ./setup
   ```

   For a web-only checkout, use `npm ci` in the repository root.
3. Create or edit `.env.local` in the repository root. Use the project URL and **publishable key** (or legacy anon key) from your team's Supabase project. Both values are included in the client bundle, so use only a public client key.

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_CLIENT_KEY
   ```

4. Start the development server. Restart it after changing environment variables.

   ```sh
   npm run dev
   ```

5. Open the URL printed by Vite, normally [localhost:8443](http://localhost:8443/). Choose **Resident App** or **Official Dashboard**. The [standalone resident app](http://localhost:8443/resident/) opens directly without the desktop phone preview. For GPS, allow browser location access and use localhost or HTTPS.

## Connect a Supabase database

For an existing deployment, ask the project owner which migrations have already been applied. **For a new Supabase project, obtain the original A.L.I.S.T.O. database schema and reference data first.** The migrations in this checkout extend existing tables such as `profiles`, `barangays`, `damage_categories`, and `damage_reports`. A blank project cannot be initialized from these files alone.

- On the intended project, open **SQL Editor** and run pending schema migrations individually in filename order. Review errors before continuing. The report migration configures the private `incident-evidence` bucket and upload policies. The category lookup migration improves submission errors for missing category or evidence records. [Migration directory](supabase/migrations)
- Two files are deployment-specific data changes. Review them separately with your database administrator. One assigns **all active admin and official profiles** to Binaton. The other grants admin access to a **specific email address** and requires its confirmed, active profile. On another deployment, apply only the assignments intended for that project. [Binaton assignment](supabase/migrations/202611250007_assign_staff_to_binaton.sql) · [Named administrator assignment](supabase/migrations/202611250010_assign_karlofamoso4_admin.sql)
- Register and confirm a resident account to test submission. Assign the resident a reporting barangay. For staff testing, use a confirmed account with an active staff profile. An existing administrator can assign roles in **Users & Roles** and approve responder access requests. Use matching barangay assignments to test report delivery and dispatch.

### Create incidents as staff

Apply [the staff incident creation migration](supabase/migrations/202612040002_staff_create_incident.sql) before using **Incidents → Create → New incident**. Active officials and administrators can submit a manual report for their reporting area. It receives a regular report reference and enters Verification as Pending; creating it does not verify or dispatch it.

## Try the monitoring map with sample incidents

Sign in to the staff dashboard, open the monitoring map, and select **Map filters → Preview sample incidents**. Use **Test place** to switch between **Barangay Binaton** and **Digos City (city center)**. Select **Last 30 days** and **Include resolved incidents** to see all six examples. Turn off the preview to return to workspace reports. Sample incidents are generated locally.

## Run the native Android app

The resident app on the web includes an Android-style desktop preview. To install the native app on an emulator or phone, follow the [Android setup instructions](apps/resident-mobile/README.md). Signed-in reports use Supabase for records and Cloudinary for new photo files, while guest drafts are saved on the device.

## Backend quick start

Use Node 22.18+ or 24. In separate terminals run `npm run dev` and `npm run dev:api`. To include local Python duplicate detection, use `npm run dev:api:ml` **instead of** `dev:api`. It starts FastAPI on loopback port 8000 with a temporary shared secret. On a fresh Windows checkout, first run:

```powershell
python -m venv ml-model/.venv
.\ml-model\.venv\Scripts\python.exe -m pip install -r ml-model/requirements.txt
```

Check `http://127.0.0.1:8787/api/health`. See [server deployment and limits](server/README.md), [security audit rollout](docs/security-audit.md), and [optional photo scheduler](docs/photo-scheduler.md). Run `npm run test:backend` for offline API, socket, evidence, job and SQL contract checks. The API does not replace Supabase Auth, RPCs, or row-level policies.

## Live report updates (web)

Run `npm run dev:api` and `npm run dev` in separate terminals. Vite proxies `/socket.io` WebSocket connections to the API on port 8787. The API needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Use the same project for all three.

In Supabase, check that `public.damage_reports` is included in the `supabase_realtime` publication and that row-level security is correctly configured before enabling replication. The API listens for inserts and updates. It verifies user sessions and uses `official_reporting_area()` for staff access. Only a refresh signal goes to the reporter and staff in that area. Clients reload through the normal authorized queries. Polling every 30 seconds still covers missed events and deletes.

For production, use a persistent Node process behind an HTTPS reverse proxy with WebSocket upgrades on `/socket.io/`. Set `VITE_SOCKET_URL` to that trusted HTTPS origin **before building**; clients send their Supabase access token there. Vercel functions alone do not host the socket server. Leave the variable unset for polling-only production builds.

Test locally with `node --experimental-strip-types --test tests/report-socket.test.ts` (no database required). For an end-to-end check, submit a test report while a staff member in the same reporting area has the dashboard open, then verify the report and check the resident feed.

## Photo storage

New report photos from both the web and native Android clients use the authenticated `/api/evidence` backend, which stores the files privately in Cloudinary. Profile photos use `/api/profile-photo` with the same private storage provider. Files are not uploaded to Supabase Storage. Supabase still holds authentication, report records, and photo metadata. Existing Supabase photos remain readable; this change does not migrate or delete them.

The backend needs `SUPABASE_SERVICE_ROLE_KEY`, the Supabase URL/public key, and `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Keep service-role and Cloudinary secrets server-only. Apply the private-evidence and profile-photo migrations before enabling uploads. Web uploads no longer depend on the old storage feature flags and never silently fall back to Supabase. Run `npm run dev:api` during local web development.

For Android, set `EXPO_PUBLIC_ALISTO_API_ORIGIN` to your deployed HTTPS application origin and rebuild the APK. The origin must serve `/api/evidence` using the same Supabase project. Missing configuration prevents photo submissions; no-photo reports can still use the database RPC. See the [Android setup instructions](apps/resident-mobile/README.md).

## Photo duplicate checks

Apply `supabase/migrations/202612160001_private_photo_fingerprints.sql` after the private evidence migrations. Run `npm ci` and deploy the updated API with Sharp's native dependencies. New uploads through `/api/evidence` get a private SHA-256 and a 64-bit perceptual hash. Fingerprinting is best effort and never a reason to reject a report.

For existing Cloudinary report photos, run `npm run photos:backfill -- --limit 50` on a trusted server with the evidence credentials. This downloads private originals and writes fingerprints to Supabase; storage bandwidth charges may apply. Resume with `--after UUID` using the returned cursor, then retry failures from the start. SHA-only rows are not automatically retried. Legacy Supabase Storage files are not indexed.

Verification checks submitted Cloudinary evidence across the official's area, independent of date, category and the Python service. The best pair per report is returned (up to 50 reports). Exact matches use SHA-256; visual matches allow up to 10 different bits, a heuristic to calibrate with local samples. When both checks match, the displayed score uses 40% photo, 25% text, 25% proximity and 10% time. A match requires human review and never automatically rejects or merges reports. Run `npm run test:photos` for local checks.

## Machine-learning implementation guide

The [ML guide](docs/ML_GUIDE.md) covers duplicate detection, location validation, incident clustering, official broadcast drafting, and photo assistance. These features are designed as reviewable suggestions for officials rather than automatic decisions.

## Verify the installation

Run these commands from the repository root after setup.

```sh
npm test
npx tsc --noEmit
npm run build
npm --prefix apps/resident-mobile run typecheck
```

The web build writes to `dist/`. Run `npm run preview` to inspect the built app. To check the connected workflow, submit a test report in your test Supabase project, copy its tracking number, and find it in the staff verification queue for the same barangay.

## Deploy to Vercel

This repository includes `vercel.json`. Import the repository in Vercel and keep the default Node project settings; Vercel will run `npm run build` and publish `dist/`. Add these project environment variables before deploying if the connected Supabase workflow is enabled:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_MAP_TILE_URL       # optional; the app has a map fallback
VITE_MAP_ATTRIBUTION    # optional
```

The resident experience is available at `/resident/`, the main landing page at `/`, and the current Android release is served from `/apk-releases/v11/alisto-v11.apk`.

Supabase Auth — email/password authentication and JWT sessions.
PostgreSQL — profiles, reports, assignments, barangays, notifications, broadcasts, and audit data.
Custom PostgreSQL RPC APIs — functions such as submit_resident_report(), official_reports(), staff_assign_report(), and staff_update_report().
Row-Level Security — restricts records by user, role, account status, and barangay.
Cloudinary — new private report evidence and profile photos, uploaded through authenticated backend routes. Supabase Storage remains read-only in the clients for older evidence.
PostGIS/geospatial data — report coordinates and map locations.
OpenFreeMap + MapLibre — map rendering and location display.
Expo Location and Notifications — Android GPS tracking and local assignment alerts.