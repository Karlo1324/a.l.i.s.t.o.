# Staff operations API

The new `/api/operations` endpoint is a backend-only entry point for the staff dashboard. It does **not** replace the existing Supabase-backed web UI yet. The web frontend still calls Supabase directly; migrate it separately before claiming an API-only frontend. The Expo app is unchanged.

## Setup

1. Choose/configure a Cognito User Pool and public app client for the web app. Use Authorization Code + PKCE; do not put a client secret in browser code.
2. Apply `supabase/migrations/202612040001_backend_staff_api.sql` **after** the existing migrations. The existing initial database schema is also required. Do not run the migration blindly against an unrelated database.
3. Set backend-only environment variables `COGNITO_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_APP_CLIENT_ID`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`. Never prefix the service-role key with `VITE_` or serve it to the browser. The operations endpoint uses the service role to read scoped data and invoke the restricted SQL action function.
4. A trusted administrator must verify each Cognito account and existing `profiles.id`, then provision a link in `cognito_profile_links(subject, profile_id)`. This is an explicit account migration step, **not** an automatic match by email or unverified claims. The linked profile must be active and have an assigned active barangay (or be covered by the single-active-barangay fallback). Provisioning is not exposed as a public endpoint.
5. Run `npm run dev:api` alongside `npm run dev` for local development. Vercel exposes `api/operations.ts`; ensure the server-side variables are configured there. A missing migration or setting fails closed; no mock identities are used.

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

**Current limits:** This is not a complete migration of authentication or user management. There is no Cognito login/registration UI, no admin create/update-user action, no read/unread staff inbox, and no streaming map feed yet. The read endpoints provide the data needed for a polling-based map and initial dashboard. Existing Supabase Auth-backed `/api/evidence` and web calls require a separate identity migration before the whole frontend can be Cognito/API-only.
