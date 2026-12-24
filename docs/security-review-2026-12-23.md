# A.L.I.S.T.O. security review

**23 December 2026 · Local working tree on `main` at `163bd7b` with 19 modified files**

**Recommendation — Hold public Android distribution.** Confirm which app residents should install, establish its release signing identity, and verify the upgrade path before publishing. Prioritize the server image processor upgrade in parallel. The review found no evidence that the signing key was compromised. A valid signature alone cannot establish who controls the key or which source produced the APK.

This review covers the website and resident PWA, Android source and packaged downloads, Node and Vercel routes, Supabase migrations and invitation function, optional staff pilot, realtime service and Python ML service. It uses local inspection, existing tests, a clean web output directory, Android SDK metadata checks and public advisory lookups. No live accounts, production requests, database changes or package upgrades in the project were used. The priorities below combine impact and observed exposure. Registry severity is reported separately.

## Release and account controls

### 1. High · Android release identity needs verification

[The download page](../src/landing/Landing.tsx#L6) selects v17. The web build copied all eight checked-in APKs (v8 and v11–v17). Android SDK 36.0.0 `apksigner verify --print-certs` verified all eight with the same certificate bearing `CN=Android Debug`. The v17 manifest identifies `com.alisto.app`, version code 17, version 1.0.17. The [Expo source](../apps/resident-mobile/app.json) specifies `com.alisto.resident` version 1.0.0. Local generated Gradle configuration also selects debug signing for release builds at `apps/resident-mobile/android/app/build.gradle:115`. That file is ignored by Git and does not establish how v17 or EAS builds were signed.

| Local artifact | SHA-256 |
| --- | --- |
| v17 APK bytes | `7cdddea8ce5bbbbcc4cb559d73de8269cf18c0569c4c6e6b5942748cfe268d93` |
| Signer certificate shared by eight APKs | `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` |

The manifest disables backup and did not show the debuggable flag. v17 declares `SYSTEM_ALERT_WINDOW` and storage access through Android API 32. Confirm the need for those permissions. A declaration does not establish that a user granted it.

**Release check.** Identify the source revision and controlled signing key for the intended application. Compare the approved signer, application ID and increasing version code in CI. Test a real upgrade from v17 with synthetic drafts, or document a separate installation and data migration if switching applications. Retire old public artifacts after deciding how existing users will transition. See [Android signing guidance](https://developer.android.com/studio/publish/app-signing) and [application ID requirements](https://developer.android.com/build/configure-app-module).

### 2. High priority · Verify staff MFA and administrator provisioning

The [staff login](../src/admin/Login.tsx) supports passwords and Google. [Staff verification](../src/lib/staffAuth.ts#L140) checks identity and expiry. [Responder invitations](../supabase/functions/admin-invite-responder/index.ts) check the current user, active admin role and area. I found no explicit second-factor requirement in these paths or corresponding assurance-level check in the supplied migrations. Provider policies remain unknown. The optional Cognito pilot has separate settings.

Migration 202611250010 promotes one email-selected confirmed active account to administrator. This is a one-off operational dependency when initializing an environment. Verify the intended administrator independently, review current privileged memberships and separate future identity provisioning from reusable schema changes. Keep applied migration history intact.

**Release check.** Verify an enrolled admin can complete privileged actions and a session without the required assurance is denied by the server and database, including direct RPCs. Cover Google, password and any enabled pilot. Plan recovery before enforcement. See [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa).

### 3. Medium · Android sign-out and offline report retention

The [session module](../apps/resident-mobile/modules/resident-session/android/src/main/java/ph/alisto/session/SessionModule.kt) uses Android Keystore and AES-GCM. The [sign-out handler](../apps/resident-mobile/App.tsx#L46) clears the vault and UI state. I found no Supabase logout call in that native flow. Clearing device state alone does not request server-side refresh-token revocation. [Supabase sign-out behavior](https://supabase.com/docs/guides/auth/signout) also distinguishes refresh-token revocation from the remaining lifetime of an issued access token.

[Draft storage](../apps/resident-mobile/drafts.ts) uses parameterized SQLite queries and filters by owner when displaying drafts. [Report submission](../apps/resident-mobile/ReportForm.tsx#L53) saves details, coordinates and base64 JPEG data locally. [Successful delivery](../apps/resident-mobile/backend.ts#L148) records a reference. No automatic purge or app-level encryption of these rows was evident. The session vault protects a separate record. Guest drafts share the device's guest identity.

**Acceptance check.** Request local-scope provider logout when online and always clear local state, even on network failure. Verify the signed-out session can no longer refresh after successful revocation. Document offline behavior. Minimize retained data after confirmed delivery, offer guest deletion, protect sensitive drafts and verify account switching, app restart and pending retries. Confirm these controls separately in the actual release APK.

## Dependency results

Both full and production-only npm audits returned the same counts per project. They describe dependency trees, including transitive packages and development tools that Expo includes as dependencies. Counts do not establish how many problems affect installed Android users. [npm audit documentation](https://docs.npmjs.com/cli/v11/commands/npm-audit/)

| Scope | Observed | Priority and next check |
| --- | --- | --- |
| Web and Node npm lock | 1 high. Installed `sharp@0.34.5` uses libvips 8.17.3 | High priority. The API processes uploaded evidence with [Sharp](../server/evidence/photoFingerprint.ts#L22). Review [libvips](https://github.com/advisories/GHSA-f88m-g3jw-g9cj), [libheif](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c) and [librsvg](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) advisories. Format restrictions and size limits narrow applicability. Test native packaging and fingerprint consistency before rollout. |
| Expo npm lock | 1 critical, 12 high, 3 moderate | The [critical cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) concerns Windows processes. Version 7.0.6 appears through Expo tooling. Prioritize Windows build hosts. Other direct advisory sources are plist 3.1.1, zod 3.25.76, glob 13.0.7 and minimatch 10.2.6. Review compatible SDK updates and rerun the Android build. |
| Local ML environment | 32 installed distributions checked against PyPI. One match for Pillow 13.0.0 | [Pillow advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) covers ImageMath. The [photo module](../ml-model/photo_assistance.py) uses Image and ImageStat. No ImageMath call was found in the Python sources. Track the fix and lock reviewed production versions. |

**Upgrade simulation.** I copied only npm manifests and lockfiles into temporary directories and disabled install scripts. Resolving Sharp 0.35.6 reduced the root audit from 1 to 0. Updating the mobile lock resolved cross-spawn 7.1.2 and removed the critical alert, leaving 12 high and 3 moderate with Expo 56.0.24. No updated binaries were installed or tested. The project lockfiles remain unchanged. The root pnpm lock also specifies Sharp 0.34.5. Decide which lockfile drives deployments and keep any retained alternatives consistent. The Python requirements specify lower bounds. The Deno function references Supabase JS major version 2. Native Gradle dependencies, the Deno graph and the separate pnpm graph did not receive independent advisory scans.

## Deployment controls to verify

| Priority | Evidence in the repository | Acceptance check |
| --- | --- | --- |
| High | All 11 public tables created in 35 migration files have a corresponding RLS enable statement. Fourteen table names appear in those statements overall. The original base schema and live roles are outside this review. | Review actual grants, RLS policies and privileged functions against a staging copy with synthetic data. Cover anonymous, guest, resident, suspended, responder and administrator access in two barangays. Check reports, photos, assignments and audit reads through direct database APIs as well as Node. [Supabase API controls](https://supabase.com/docs/guides/api/securing-your-api) |
| Medium | All seven API handlers use [common middleware](../server/http/middleware.ts). Rate counters are [process-local](../server/http/limits.ts). Upload quotas are checked before storage. Direct Supabase traffic uses separate controls. | Confirm shared ingress limits across instances, trusted proxy settings, Auth and RPC limits, photo quotas and private ML ingress with a request-size limit. Verify request logs omit tickets, personal data and provider errors. |
| Medium | [Vercel configuration](../vercel.json) defines APK headers. No site-wide CSP or frame restriction is declared there. The [PWA worker](../resident/worker.js) caches listed assets and excludes query strings. | Check delivered HTML headers at the edge. Test a report-only content policy with maps and sign-in, then enforce framing and content restrictions. Check HTTPS, referrer policy and caching on both web entry points. |
| Medium | Evidence and profile ticket signatures have distinct prefixes but share the Cloudinary API secret in [evidence services](../server/evidence/services.ts#L170) and the [profile handler](../api/profile-photo.ts). | Use dedicated ticket keys with independent rotation. Test expiration and revocation. Treat URLs as sensitive and redact queries across proxies and monitoring. |
| Medium | [Audit triggers](security-audit.md) record selected committed changes to profiles, reports and linked evidence. Service-role actor IDs can be null. Reads, rejected attempts and automatic retention are outside that mechanism. | Verify the migration in staging, assign a retention owner and collect privileged access and denial events separately without copying report contents. |
| Operational | The local Android environment and checked-in preview profile omit `EXPO_PUBLIC_ALISTO_API_ORIGIN`. The [client](../apps/resident-mobile/backend.ts#L57) requires HTTPS and fails closed for photo submissions. | Verify the release environment supplies the intended API origin. Test delivery with and without photos. The deployed settings and v17 configuration are unknown. |

## How hashing works

| Use | Lifetime and purpose |
| --- | --- |
| Resident and standard staff passwords | [Web](../src/resident/Auth.tsx#L49), [staff](../src/lib/staffAuth.ts#L140) and [Android](../apps/resident-mobile/backend.ts#L26) use Supabase Auth for password sign-in. [Supabase documents salted bcrypt](https://supabase.com/docs/guides/auth/password-security). It stores a one-way verifier when a password is set or changed and checks future sign-ins against it. A successful login does not consume it. Google and the optional Cognito pilot have their own identity providers. |
| Evidence fingerprints | [Upload processing](../server/evidence/services.ts#L33) attempts SHA-256 over the uploaded bytes and a 64-bit perceptual hash over normalized pixels. The [private table](../supabase/migrations/202612160001_private_photo_fingerprints.sql) keeps one row per image and removes it on parent deletion. Duplicate review reuses those values for submitted reports in the same area. Exact bytes match by SHA-256. The current similarity rule allows up to ten differing bits for comparable versions. Similarity is a review signal. It cannot establish authenticity. Fingerprinting can be deferred, and some images have only an exact hash. |
| Private photo links | [Evidence](../server/evidence/evidence.ts#L35) and [profile photos](../server/profiles/profilePhotos.ts#L7) use HMAC-SHA-256 signed tickets for up to 300 seconds. Repeated views are possible. Each view checks the ticket and current evidence access or profile-photo association. The signature authenticates the payload and leaves its contents readable. |
| Optional Cognito staff sign-in | [PKCE](../src/lib/staffCognito.ts#L25) creates a fresh random verifier and SHA-256 challenge per login. The browser removes the stored attempt after validating the callback and before exchanging the code. It expires locally after ten minutes. |

## Checks and limitations

- Web build succeeded in a temporary output directory. Web, API, Edge Function and Expo TypeScript checks passed. Node was 24.16.0. The project tool configuration specifies Node 22.
- `npm run test:backend` passed 94 of 95 after enabling localhost for HTTP and Socket.IO. [One source assertion](../tests/evidence-client.cjs#L379) expects a photo-load warning on each resident report card. The list lacks the warning. Resident detail and staff drawer still display it. Restore the warning and test the rendered state.
- A focused rerun of audit SQL contracts, fingerprint and photo API tests passed 35 of 35. These are a subset of the 95. Staff-management and barangay-routing scripts passed. SQL source assertions do not execute policies.
- All 18 Python tests passed. `pip check` found no broken requirements. The separate `npm test` web rendering harness stopped on CommonJS and ES module incompatibility. A temporary in-memory adaptation for Vite globals and CSS encountered an undefined React component. The UI suite remains unverified.
- A limited local check of 386 tracked and generated non-APK files found no literal matches for three configured server credentials or selected common secret markers. No values were printed. This excludes APK contents, transformed values and a full history scan. Public Supabase client keys are expected in client builds.
- This is a local release review. No installed v17 runtime, live database policy execution, cloud provider settings, production telemetry or deployed headers were verified. Confirm these items before calling the deployment cleared.
