# A.L.I.S.T.O. backend

`api/` contains Vercel-compatible route handlers. `server/app.ts` exposes those same handlers on a persistent Node server. Feature directories contain authentication, evidence, profiles, staff operations, ML, realtime, monitoring, HTTP middleware and jobs. Supabase is still the authority for resident and staff reports; direct RPC calls do not pass through Node.

## Production

1. Run `npm ci` with Node 22.18+ or 24. Set environment variables in your hosting platform, not in a web build. `npm run start:api` requires `SUPABASE_URL` (HTTPS), `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` and does not load `.env.local`. Configure Cloudinary credentials for evidence and profile photos. Deploy the [audit migration](../docs/security-audit.md) after earlier migrations and verify it in staging. Administrators can read recorded events under Activity & Audit → Security audit. Session logs remain separate.
2. The server listens on `API_HOST` (default `127.0.0.1`) and `API_PORT`, then `PORT`, then 8787. Set `API_HOST=0.0.0.0` only behind a protected container ingress. Reverse-proxy `/api/` under the web origin, and forward WebSocket upgrades at `/socket.io/`. Do not cache API responses or log query strings containing photo tickets. Use HTTPS and preserve Host. Set `SOCKET_ALLOWED_ORIGINS` to comma-separated web origins. Set `VITE_SOCKET_URL` at web build time to a trusted HTTPS endpoint. Each Node instance subscribes to Supabase independently. SIGINT/SIGTERM stop scheduling and close sockets and HTTP connections.
3. Run ML separately in production with a shared random `ALISTO_ML_SECRET` of at least 32 printable ASCII characters and `ALISTO_ML_URL` pointing to its HTTPS origin. Do not expose the secret to browsers. Only when configured, duplicate checks send titles, descriptions, coordinates, categories, times, status and report IDs to that service. See [ML guide](../docs/ML_GUIDE.md). Use `npm run dev:api:ml` for local development only.
4. Enable [bounded photo jobs](../docs/photo-scheduler.md) on **one** persistent instance only. Cloudinary downloads may incur bandwidth costs. The scheduler is off by default. Vercel functions do not run background timers or host sockets.

## Monitoring and limits

- `GET /api/health` or `HEAD /api/health`: public liveness only. `GET /api/diagnostics` requires an active Supabase admin bearer token. It returns per-process counts and mean latency, a timed database authorization check, optional ML health, Cloudinary configuration presence (not a connectivity test), and realtime stats on a persistent instance. `API_REQUEST_LOGS=true` adds route-only JSON logs with request ID, status, and latency.
- Requests receive `X-Request-Id` and private no-store headers. HTTP limits per client address per minute: 600 total, 180 ordinary POSTs, 60 duplicate checks and 15 diagnostics. Throttled requests return 429 with `Retry-After`. Socket auth has a separate 12-attempt/minute and 20-connection limit per address. Set `TRUSTED_PROXY_IP` only if the direct proxy has a fixed address, overwrites `X-Real-IP` and cannot be bypassed. Otherwise clients behind one proxy share a bucket. Limits are per process; configure shared ingress limits for multiple replicas or Vercel and separate Supabase Auth/RPC limits. These limits do not cover direct database calls.
- Test with `npm run test:backend` and `npm run typecheck:api`. Never use production credentials for automated tests.

## Staff operations API

The `/api/operations` endpoint backs the optional read-only Cognito staff pilot. The regular staff workspace and resident app still use Supabase directly; neither is migrated by enabling the pilot.

## Setup

1. Choose/configure a Cognito User Pool and public app client for the web app. Use Authorization Code + PKCE; do not put a client secret in browser code.
2. Apply `supabase/migrations/202612040001_backend_staff_api.sql` **after** the existing migrations. The existing initial database schema is also required. Do not run the migration blindly against an unrelated database.
3. Set backend-only environment variables `COGNITO_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`. Never prefix the service-role key with `VITE_` or serve it to the browser. The operations endpoint uses the service role to read scoped data and invoke the restricted SQL action function.
4. A trusted administrator must verify each Cognito account and existing `profiles.id`, then provision a link in `cognito_profile_links(subject, profile_id)`. This is an explicit account migration step, **not** an automatic match by email or unverified claims. The linked profile must be active and have an assigned active barangay (or be covered by the single-active-barangay fallback). Provisioning is not exposed as a public endpoint.
5. Run `npm run dev:api` alongside `npm run dev` for local development. Vercel exposes `api/operations.ts`; ensure the server-side variables are configured there. A missing migration or setting fails closed; no mock identities are used.

## Enable the web pilot

- Set build-time `VITE_COGNITO_DOMAIN` to the full HTTPS origin of the Cognito managed login domain and `VITE_COGNITO_APP_CLIENT_ID` to the same public client ID used by the API. Do not share server-only secrets through `VITE_` variables.
- In Cognito, enable the Authorization Code grant and `openid` scope on that public client (no client secret). Add the exact web app URL without hash or query as both an allowed callback and sign-out URL (for example `http://localhost:8443/` for local development, using `localhost` directly). Use HTTPS outside localhost.
- Provision and link pilot users using the steps above. Enable MFA in the Cognito user pool for staff before production use.
- Visit **Staff sign in → Staff pilot sign-in**. Verify one administrator and one responder against the workspace permissions. The browser stores the short-lived PKCE attempt in session storage and keeps the API access token in memory only. Reloading the page requires a new authorization flow.
- Test Auth-only and full-project outages separately. Cognito login does not call Supabase Auth. The Overview still needs the Supabase database for authorization and reports, and shows an unavailable state rather than zero counts if the initial load fails. Overview requests time out after 10 seconds. If a refresh fails temporarily, the last complete results stay visible with an out-of-date warning and a retry button. The browser discards those results when the session expires or the API returns `401` or `403`.

All requests use `Authorization: Bearer <Cognito access token>`. The backend verifies the RS256 signature against Cognito JWKS and checks issuer, client ID, expiry and `token_use=access`; it takes the effective role, ID and barangay from the mapped database profile. An admin sees incidents in their active barangay; an official sees their own assigned incidents. Database authorization for mutations is rechecked transactionally in `api_staff_action`. Responses have `Cache-Control: private, no-store`.

## Routes

All routes use `/api/operations` with a `resource` query parameter:

| Method | Query | Result |
| --- | --- | --- |
| GET | `resource=me` | `{staff}` (verified profile, effective role and area) |
| GET | `resource=summary` | `{counts}` by incident status for visible incidents |
| GET | `resource=incidents&status=pending&priority=high&limit=25&offset=0` | `{incidents,limit,offset}`; filters optional; limit 1–100 |
| GET | `resource=incident&id=<uuid>` | `{incident}` if visible |
| GET | `resource=activity&id=<uuid>` | `{activity}` for visible incident; most recent 100 backend action events |
| GET | `resource=notifications&limit=25&offset=0` | `{notifications,limit,offset}`; recent activity on visible incidents (not a read/unread inbox) |
| GET | `resource=responders&limit=25&offset=0` | `{responders,limit,offset}`; admin only, active responders in area |
| GET | `resource=users&limit=25&offset=0` | `{users,limit,offset}`; admin only, profiles in area |
| POST | `resource=assign` | JSON `{id,assigneeId,priority,dispatchNotes?,checklist}`; admin only |
| POST | `resource=act` | JSON `{id,action,...}`; actions below |

`resource=act` supports admin actions `review`, `start_review`, `verify`, `reject` (requires `rejectionReason`), `reopen`; responder actions `accept`, `decline`, `start_work`, `resolve`; and `update_checklist` (requires `checklist`, available to the admin or assigned responder). Each checklist entry is `{text,done}`. The backend rechecks workflow transitions, responder ownership, and area inside one database transaction and writes an `incident_activity` event with the state change. The existing resident-decision trigger still handles resident verification/rejection notifications.

**Current limits:** This is not a complete migration of authentication or user management. There is no Cognito self-registration UI, no admin create/update-user action, no read/unread staff inbox, and no streaming map feed yet. The read endpoints provide the data needed for a polling-based map and initial dashboard. Existing Supabase Auth-backed `/api/evidence` and web calls require a separate identity migration before the whole frontend can be Cognito/API-only.
