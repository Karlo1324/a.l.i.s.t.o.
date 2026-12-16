# Security audit

Migration: `supabase/migrations/202612160002_security_audit.sql`. It is additive;
no live database application is part of this change.

## Coverage and privacy

AFTER ROW triggers persist committed INSERT/DELETE events for `damage_reports`
and `profiles`, plus UPDATE events when allowlisted security/workflow fields
change. Profile fields are role, account status and barangay; report fields cover
ownership, area, workflow, assignment, acceptance, priority, progress/checklist,
submission and decision/dispatch changes. Other edits (including names and report
content) are not covered. `web_report_photos` logs linking/unlinking/relinking and
insertion/deletion of linked photos; unlinked draft uploads are excluded.

Events contain entity UUID, operation, timestamp, old/new area UUIDs, actor UUID
when trustworthy, database role and changed column **names**, never old/new row
values. No names, email, coordinates, notes, reasons, checklist content, tokens,
request headers, image identifiers or URLs are copied. UUIDs are still linkable
pseudonymous personal data: restrict access and include this store in privacy,
backup and deletion policies. There are no foreign keys; entity/actor deletion
must not erase audit history. This is separate from `incident_activity`.

Triggers cover direct Supabase writes and SECURITY DEFINER RPCs, not just API
routes. The invoking SQL role (`current_setting('role')`, falling back to
`session_user`) is recorded, not the definer's `current_user` or a JWT role claim.
Only the authenticated SQL role gets an `auth.uid()` actor. Profile role and
user-supplied actor arguments/metadata are deliberately not trusted. Service-role
and SQL maintenance writes have a null actor and their database role. In
particular, existing Cognito backend RPC actor arguments cannot be independently
verified by these triggers; end-user attribution there remains a limitation.
Privileged SQL clients can impersonate roles/claims and disable triggers: this
is not tamper-proof against database owners or credential compromise.

## Reading and area isolation

Authenticated callers use `read_security_audit(p_before_id, p_limit)`; defaults
are null/100, with a 1–200 row cap. Pass the last returned `id` as the next cursor.
IDs, not timestamps, determine ordering. Concurrent transactions may commit out
of ID order; this is a browsing cursor, not a lossless streaming checkpoint.

Every call rechecks the current profile: active ADMIN only, with an active area.
A null profile area uses the existing single-active-barangay fallback. There is
no client-selected area or actor. No client or service-role table/sequence access,
insert RPC, or read RLS policy is granted. Only this read RPC is client executable.

Rows must belong to the current area in both non-null area snapshots. Cross-area
transfers and events without a resolvable area remain available only to trusted
SQL operators; they are intentionally hidden from this RPC. Deleted rows retain
their old area. Photo area resolution uses the parent report at event time; if
that parent is already absent during deletion, the photo event can be unscoped.
The report's own deletion event still records its area.

## Retention and performance

No automatic purge is installed: retain until an approved policy exists. Before
production, assign a data owner and retention period (for example 90 days only
if approved by legal/operations). A privileged scheduled maintenance job should
delete expired rows in small batches by `occurred_at`, observe locks/bloat and
vacuum, and account for backup retention and legal holds. Do not grant purge or
write privileges to application roles. Large deployments should evaluate a
retention index/partitioning separately after measuring volume.

Each relevant mutation adds one small transactional insert and two narrow index
updates (one partial); unrelated updates produce no event. No full-row values
are stored, although temporary JSONB conversion inspects the source row. Photo
transitions add indexed parent primary-key lookups. There are no external calls,
extra source-row locks or history scans. Audit insertion failure aborts the
source write; rolled-back/denied attempts, SELECT, TRUNCATE, DDL, and historical
writes are not logged. Protect privileged maintenance separately.

## Rollout and verification

1. Review all preceding migrations, actual base tables and migration ownership.
   The base schema is not versioned here. Standard Supabase roles and owner RLS
   bypass are assumed; migration ownership must remain trusted.
2. Run `node --test tests/security-audit.cjs` for static SQL contract checks.
3. Apply through the normal migration workflow to an isolated staging database
   first. Trigger installation briefly locks source tables; schedule accordingly.
4. Exercise authenticated direct DML and existing RPCs, service-role writes,
   role/status/area changes, no-op updates, photo submission/retry, deletions and
   transaction rollback. Verify metadata-only events and service actor nulls.
5. Verify anonymous, resident, official, inactive-admin, cross-area and direct
   table/sequence access are denied; test same-area admin pagination and inactive
   areas. Measure write latency, storage growth and query plans under load.
6. Apply to production only after approval. No backfill is attempted. For rollback,
   disable/drop the three audit triggers under controlled maintenance first;
   preserve/export the audit table according to retention rather than dropping it.

The Node tests are textual SQL contracts, not PostgreSQL execution or an RLS
integration suite. Staging behavioral and performance verification is required.
