// Static SQL contract checks only; these do not replace PostgreSQL integration
// tests against the original schema (which is absent from this repository).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const sql = readFileSync(join(__dirname,
  '../supabase/migrations/202612030001_private_web_report_photos.sql'), 'utf8')
  .replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const submit = sql.slice(sql.indexOf('create function public.submit_web_resident_report'),
  sql.indexOf('create function public.web_photo_access'));
const access = sql.slice(sql.indexOf('create function public.web_photo_access'));

function before(text, first, second) {
  assert.ok(text.includes(first), `Missing ${first}`);
  assert.ok(text.includes(second), `Missing ${second}`);
  assert.ok(text.indexOf(first) < text.indexOf(second), `${first} must precede ${second}`);
}

test('new transactional migration leaves all existing SQL functions and feeds intact', () => {
  assert.match(sql, /^begin; .* commit;$/);
  assert.doesNotMatch(sql, /create or replace|drop |alter function|storage\.|public\.report_images/i);
  assert.equal((sql.match(/create function /g) || []).length, 2);
  assert.equal((sql.match(/security definer set search_path = ''/g) || []).length, 2);
  assert.match(submit, /public\.submit_resident_report\(jsonb_set\(d, '\{paths\}', '\[\]'::jsonb, true\)\)/);
});

test('private metadata table has required constraints and no draft FK', () => {
  for (const fragment of [
    'id uuid primary key default gen_random_uuid()',
    'uploader_id uuid not null references public.profiles(id)',
    'intended_report_id uuid not null,',
    'report_id uuid references public.damage_reports(id)',
    'cloudinary_public_id text not null unique',
    'cloudinary_asset_id text not null unique',
    'version bigint not null',
    "format text not null check (format in ('jpg', 'jpeg', 'png', 'webp'))",
    'byte_size integer not null check (byte_size > 0 and byte_size <= 4000000)',
    'created_at timestamptz not null default now()',
    'report_id is null or report_id = intended_report_id',
  ]) assert.ok(sql.includes(fragment), fragment);
  assert.match(sql, /alter table public\.web_report_photos enable row level security/);
  assert.match(sql, /revoke all on table public\.web_report_photos from public, anon, authenticated, service_role/);
  assert.match(sql, /grant select, insert, update, delete on table public\.web_report_photos to service_role/);
  assert.doesNotMatch(sql, /create policy/);
});

test('submission rejects inactive callers, missing IDs, null, duplicate and oversized sets', () => {
  assert.match(submit, /uid is null or not exists .*p\.id = uid and p\.account_status = 'ACTIVE'/);
  assert.match(submit, /jsonb_typeof\(d\) is distinct from 'object'/);
  assert.match(submit, /rid := \(d->>'id'\)::uuid/);
  assert.match(submit, /photo_ids is null or cardinality\(photo_ids\) > 6/);
  assert.match(submit, /array_agg\(distinct x\.id order by x\.id\), '\{\}'::uuid\[\]/);
  assert.match(submit, /where x\.id is not null/);
  assert.match(submit, /cardinality\(requested\) <> cardinality\(photo_ids\)/);
});

test('lock timeout is function-local and restores the caller setting on exit', () => {
  assert.match(submit, /returns text language plpgsql security definer set search_path = '' set lock_timeout = '5s' as \$\$/);
  const body = submit.slice(submit.indexOf('as $$'));
    assert.doesNotMatch(body, /set_config\(|set (?:local |session )?lock_timeout\s*=/i);
});

test('locks precede verification and legacy call, including empty-set and legacy races', () => {
  before(submit, 'pg_advisory_xact_lock', 'lock table public.damage_reports');
  before(submit, 'lock table public.damage_reports in share row exclusive mode', 'order by w.id for update');
  before(submit, 'order by w.id for update', 'select count(*) into verified_count');
  before(submit, 'select count(*) into verified_count', 'public.submit_resident_report(');
  assert.match(submit, /w\.id = any\(requested\) or w\.report_id = rid/);
  assert.match(submit, /w\.uploader_id = uid and w\.intended_report_id = rid and \(w\.report_id is null or w\.report_id = rid\)/);
  assert.match(submit, /verified_count <> cardinality\(requested\)/);
});

test('existing reports require same author and exact sorted photo set, never extra attachments', () => {
  assert.match(submit, /where r\.id = rid for update; if found then if report_owner is distinct from uid then raise exception/);
  assert.match(submit, /coalesce\(array_agg\(w\.id order by w\.id\), '\{\}'::uuid\[\]\) into linked/);
  assert.match(submit, /if linked is distinct from requested then raise exception/);
  before(submit, 'return ref; end if;', 'public.submit_resident_report(');
  before(submit, 'public.submit_resident_report(', 'update public.web_report_photos');
  assert.match(submit, /where r\.id = rid and r\.reporter_id = uid/);
  assert.match(submit, /grant execute on function public\.submit_web_resident_report\(jsonb, uuid\[\]\) to authenticated/);
});

test('service-only access is bounded, active, linked and author-or-local-staff scoped', () => {
  assert.match(access, /report_ids uuid\[\] default null, photo_id uuid default null/);
  assert.match(access, /cardinality\(report_ids\) > 100 then raise exception/);
  assert.match(access, /actor_id is null or \(report_ids is null and photo_id is null\) then return/);
  assert.match(access, /select to_jsonb\(w\)/);
  assert.match(access, /join public\.damage_reports r on r\.id = w\.report_id/);
  assert.match(access, /actor\.id = actor_id and actor\.account_status = 'ACTIVE'/);
  assert.match(access, /\(report_ids is null or r\.id = any\(report_ids\)\) and \(photo_id is null or w\.id = photo_id\)/);
  assert.match(access, /r\.reporter_id = actor\.id or \( actor\.role::text in \('ADMIN', 'OFFICIAL'\) and r\.barangay_id = coalesce\(actor\.barangay_id/);
  assert.match(access, /select b\.id from public\.barangays b where b\.is_active and \(select count\(\*\) from public\.barangays where is_active\) = 1/);
  assert.match(access, /revoke all on function public\.web_photo_access\(uuid, uuid\[\], uuid\) from public, anon, authenticated, service_role/);
  assert.match(access, /grant execute on function public\.web_photo_access\(uuid, uuid\[\], uuid\) to service_role/);
  assert.doesNotMatch(access, /to authenticated|to anon|auth\.uid\(\)|'RESPONDER'/);
});
