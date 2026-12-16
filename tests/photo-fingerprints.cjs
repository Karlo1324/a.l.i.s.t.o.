// Static SQL contract, like cloudinary-migration.cjs. No database connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const sql = readFileSync(join(__dirname,
  '../supabase/migrations/202612160001_private_photo_fingerprints.sql'), 'utf8')
  .replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

function rpc(name) {
  const start = sql.indexOf(`create function public.${name}(`);
  assert.notEqual(start, -1, name);
  return sql.slice(start, sql.indexOf('$$;', start));
}

const matches = rpc('report_photo_matches');
const coverage = rpc('report_photo_coverage');
const pending = rpc('pending_photo_fingerprints');

test('one private fingerprint per Cloudinary photo, removed with its evidence', () => {
  assert.match(sql, /^begin; create table public\.report_image_fingerprints \( image_id uuid primary key references public\.web_report_photos\(id\) on delete cascade,/);
  assert.match(sql, /sha256 text not null .*phash bit\(64\), algorithm_version text not null default 'v1', created_at timestamptz not null default now\(\)/);
  assert.match(sql, /alter table public\.report_image_fingerprints enable row level security;/);
  assert.doesNotMatch(sql, /create policy|intended_report_id|public\.report_images/);
  assert.match(sql, /revoke all on table public\.report_image_fingerprints from public, anon, authenticated, service_role;/);
  assert.deepEqual(sql.match(/grant .*?;/g), [
    'grant select, insert, update, delete on table public.report_image_fingerprints to service_role;',
    'grant execute on function public.report_photo_matches(uuid) to authenticated;',
    'grant execute on function public.report_photo_coverage(uuid) to authenticated;',
    'grant execute on function public.pending_photo_fingerprints(integer, uuid) to service_role;',
  ]);
  for (const signature of ['report_photo_matches(uuid)', 'report_photo_coverage(uuid)', 'pending_photo_fingerprints(integer, uuid)']) {
    assert.ok(sql.includes(`revoke all on function public.${signature} from public, anon, authenticated, service_role;`));
  }
  assert.match(sql, /commit;$/);
});

test('both staff RPCs require a submitted source in the current reporting area', () => {
  for (const body of [matches, coverage]) {
    assert.match(body, /\(p_report_id uuid\).*stable security definer set search_path = ''/);
    assert.match(body, /from public\.damage_reports r join public\.web_report_photos w on w\.report_id = r\.id/);
    assert.match(body, /where r\.id = p_report_id and r\.barangay_id = public\.official_reporting_area\(\) and r\.submitted_at is not null/);
  }
  assert.match(coverage, /returns boolean .*select case when count\(\*\) = 0 then null else count\(f\.phash\) = count\(\*\) and not exists/);
  assert.match(coverage, /other\.barangay_id = public\.official_reporting_area\(\).*fp\.phash is null/);
  assert.match(coverage, /left join public\.report_image_fingerprints f on f\.image_id = w\.id/);
});

test('same-area history excludes self and drafts, not rejected, old or other-category reports', () => {
  assert.match(matches, /from source s join public\.damage_reports r on r\.barangay_id = s\.barangay_id join public\.web_report_photos w on w\.report_id = r\.id/);
  assert.match(matches, /where r\.id <> p_report_id and r\.submitted_at is not null/);
  assert.doesNotMatch(matches, /status|category|interval|submitted_at\s*[<>=]|created_at/);
  assert.match(matches, /returns table \( candidate_id uuid, source_image_id uuid, candidate_image_id uuid, exact_match boolean, distance integer \)/);
  assert.match(matches, /r\.id as candidate_id, s\.image_id as source_image_id, f\.image_id as candidate_image_id/);
});

test('SHA or compatible 64-bit Hamming distance, best pair before global cap', () => {
  assert.match(matches, /lower\(s\.sha256\) = lower\(f\.sha256\) as exact_match/);
  assert.ok(matches.includes("case when s.algorithm_version = f.algorithm_version then length(replace((s.phash # f.phash)::text, '0', '')) end as distance"));
  assert.match(matches, /distinct on \(candidate_id\) \* from pairs where exact_match or distance <= 10 order by candidate_id, exact_match desc, distance nulls last, source_image_id, candidate_image_id/);
  assert.match(matches, /from best order by exact_match desc, distance nulls last, candidate_id limit 50;/);
});

test('backfill only pages missing linked images by exclusive UUID cursor', () => {
  assert.match(pending, /\(p_limit integer, p_after uuid default null\) returns table \(image_id uuid, cloudinary_public_id text\)/);
  assert.match(pending, /security invoker set search_path = '' .*select w\.id, w\.cloudinary_public_id from public\.web_report_photos w/);
  assert.match(pending, /w\.report_id is not null and \(p_after is null or w\.id > p_after\)/);
  assert.match(pending, /not exists \(select 1 from public\.report_image_fingerprints f where f\.image_id = w\.id\) order by w\.id limit least\(greatest\(p_limit, 0\), 500\)/);
});
