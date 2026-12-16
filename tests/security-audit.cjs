// Static SQL contracts only; deliberately no database connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const sql = readFileSync(join(__dirname,
  '../supabase/migrations/202612160002_security_audit.sql'), 'utf8')
  .replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const capture = sql.slice(sql.indexOf('create function public.capture_security_audit()'),
  sql.indexOf('revoke all on function public.capture_security_audit()'));
const read = sql.slice(sql.indexOf('create function public.read_security_audit('));

test('transactional persistent private store with no cascading entity dependencies', () => {
  assert.match(sql, /^begin; create table public.security_audit_events/);
  assert.match(sql, /commit;$/);
  assert.match(sql, /id bigint generated always as identity primary key/);
  assert.match(sql, /alter table public.security_audit_events enable row level security;/);
  for (const object of ['table public.security_audit_events', 'sequence public.security_audit_events_id_seq',
    'function public.capture_security_audit()', 'function public.read_security_audit(bigint, integer)']) {
    assert.ok(sql.includes(`revoke all on ${object} from public, anon, authenticated, service_role;`));
  }
  assert.deepEqual(sql.match(/grant .*?;/g), [
    'grant execute on function public.read_security_audit(bigint, integer) to authenticated;',
  ]);
  assert.doesNotMatch(sql, /references |create policy|exception when|truncate/i);
});

test('row triggers cover direct DML and RPC writes on all three sources', () => {
  for (const source of ['damage_reports', 'profiles', 'web_report_photos']) {
    assert.ok(sql.includes(`create trigger security_audit_${source} after insert or update or delete on public.${source} for each row execute function public.capture_security_audit();`));
  }
  assert.match(capture, /security definer set search_path = ''/);
  assert.match(capture, /TG_OP <> 'INSERT' then before_data := to_jsonb\(OLD\)/);
  assert.match(capture, /TG_OP <> 'DELETE' then after_data := to_jsonb\(NEW\)/);
  assert.match(capture, /TG_OP = 'UPDATE' and cardinality\(fields\) = 0 then return null/);
  assert.match(capture, /before_data->>'report_id' is null and after_data->>'report_id' is null then return null/);
});

test('bounded allowlist and metadata-only insert exclude row values and secrets', () => {
  assert.match(capture, /allowed := array\['role', 'account_status', 'barangay_id'\]/);
  for (const name of ['workflow_status', 'assignee_id', 'acceptance_status', 'dispatch_priority', 'submitted_at']) {
    assert.ok(capture.includes(`'${name}'`));
  }
  assert.match(capture, /where before_data->k is distinct from after_data->k/);
  const insert = capture.slice(capture.indexOf('insert into public.security_audit_events'));
  assert.match(insert, /TG_OP, old_area, new_area, actor, caller_role, fields\)/);
  assert.doesNotMatch(insert, /to_jsonb|before_data->[^>]|after_data->[^>]/);
  assert.doesNotMatch(sql, /email|full_name|cloudinary|authorization|user_metadata|request\.headers|inet_client_addr/);
});

test('actor comes from SQL role and authenticated subject, never effective definer or supplied actor', () => {
  assert.match(capture, /current_setting\('role', true\)/);
  assert.match(capture, /session_user::text/);
  assert.match(capture, /if caller_role = 'authenticated' then actor := auth.uid\(\); end if/);
  assert.doesNotMatch(capture, /current_user|auth\.role|auth\.jwt|set_config/);
});

test('read authorizes current active admin and active area without caller actor or area parameters', () => {
  assert.match(read, /read_security_audit\(p_before_id bigint default null, p_limit integer default 100\)/);
  assert.match(read, /p.id = auth.uid\(\) and p.role = 'ADMIN' and p.account_status = 'ACTIVE'/);
  assert.match(read, /if not found then raise exception/);
  assert.match(read, /select count\(\*\) from public.barangays where is_active\) = 1/);
  assert.match(read, /b.id = area and b.is_active/);
  assert.match(read, /e.new_area_id = area or \(e.new_area_id is null and e.old_area_id = area\)/);
  assert.match(read, /and \(e.old_area_id is null or e.old_area_id = area\)/);
  assert.match(read, /e.id < p_before_id/);
  assert.match(read, /order by e.id desc limit least\(greatest\(coalesce\(p_limit, 100\), 1\), 200\)/);
  assert.match(sql, /on public.security_audit_events \(new_area_id, id desc\)/);
  assert.match(sql, /on public.security_audit_events \(old_area_id, id desc\) where new_area_id is null/);
});
