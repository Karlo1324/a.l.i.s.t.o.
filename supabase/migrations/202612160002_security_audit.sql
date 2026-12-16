begin;

-- No foreign keys: evidence must survive deletion of the audited entity/actor.
create table public.security_audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  entity_type text not null check (entity_type in ('damage_reports', 'profiles', 'web_report_photos')),
  entity_id uuid not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  old_area_id uuid,
  new_area_id uuid,
  actor_id uuid,
  database_role text not null,
  changed_fields text[] not null
);
create index security_audit_events_area_cursor_idx
  on public.security_audit_events (new_area_id, id desc);
create index security_audit_events_deleted_area_cursor_idx
  on public.security_audit_events (old_area_id, id desc) where new_area_id is null;
alter table public.security_audit_events enable row level security;
revoke all on table public.security_audit_events from public, anon, authenticated, service_role;
revoke all on sequence public.security_audit_events_id_seq from public, anon, authenticated, service_role;

create function public.capture_security_audit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  before_data jsonb := '{}'::jsonb;
  after_data jsonb := '{}'::jsonb;
  fields text[];
  allowed text[];
  old_area uuid;
  new_area uuid;
  caller_role text := coalesce(nullif(nullif(current_setting('role', true), 'none'), ''), session_user::text);
  actor uuid;
begin
  -- Only column NAMES leave these temporary objects. Never persist full rows.
  if TG_OP <> 'INSERT' then before_data := to_jsonb(OLD); end if;
  if TG_OP <> 'DELETE' then after_data := to_jsonb(NEW); end if;
  if TG_TABLE_NAME = 'profiles' then
    allowed := array['role', 'account_status', 'barangay_id'];
  elsif TG_TABLE_NAME = 'damage_reports' then
    allowed := array['reporter_id', 'barangay_id', 'workflow_status', 'assignee_id',
      'acceptance_status', 'dispatch_priority', 'task_progress', 'task_checklist',
      'submitted_at', 'rejection_reason', 'dispatch_notes'];
  elsif TG_TABLE_NAME = 'web_report_photos' then
    -- Only submission/link transitions, not draft upload metadata churn.
    allowed := array['report_id'];
    if before_data->>'report_id' is null and after_data->>'report_id' is null then
      return null;
    end if;
  else
    raise exception 'Unsupported security audit source';
  end if;
  select coalesce(array_agg(k order by k), '{}'::text[]) into fields
  from unnest(allowed) as keys(k)
  where before_data->k is distinct from after_data->k;
  if TG_OP = 'UPDATE' and cardinality(fields) = 0 then return null; end if;

  if TG_TABLE_NAME = 'web_report_photos' then
    select r.barangay_id into old_area from public.damage_reports r
      where r.id = (before_data->>'report_id')::uuid;
    select r.barangay_id into new_area from public.damage_reports r
      where r.id = (after_data->>'report_id')::uuid;
  else
    old_area := (before_data->>'barangay_id')::uuid;
    new_area := (after_data->>'barangay_id')::uuid;
  end if;
  -- current_user would be this SECURITY DEFINER's owner. The SQL role setting
  -- retains the invoking PostgREST role, unlike caller-supplied JWT metadata.
  -- Never attribute service requests to an unverified end-user actor argument.
  if caller_role = 'authenticated' then actor := auth.uid(); end if;
  insert into public.security_audit_events
    (entity_type, entity_id, operation, old_area_id, new_area_id,
     actor_id, database_role, changed_fields)
  values (TG_TABLE_NAME, coalesce(after_data->>'id', before_data->>'id')::uuid,
    TG_OP, old_area, new_area, actor, caller_role, fields);
  return null;
end;
$$;
revoke all on function public.capture_security_audit() from public, anon, authenticated, service_role;

create trigger security_audit_damage_reports
  after insert or update or delete on public.damage_reports
  for each row execute function public.capture_security_audit();
create trigger security_audit_profiles
  after insert or update or delete on public.profiles
  for each row execute function public.capture_security_audit();
create trigger security_audit_web_report_photos
  after insert or update or delete on public.web_report_photos
  for each row execute function public.capture_security_audit();

create function public.read_security_audit(p_before_id bigint default null, p_limit integer default 100)
returns setof public.security_audit_events
language plpgsql stable security definer set search_path = '' as $$
declare
  area uuid;
begin
  select p.barangay_id into area from public.profiles p
  where p.id = auth.uid() and p.role = 'ADMIN' and p.account_status = 'ACTIVE';
  if not found then raise exception 'Active administrator access is required.' using errcode = '42501'; end if;
  -- Match the existing single-active-area fallback, but validate explicit areas.
  if area is null then
    select b.id into area from public.barangays b where b.is_active
      and (select count(*) from public.barangays where is_active) = 1;
  end if;
  if area is null or not exists (
    select 1 from public.barangays b where b.id = area and b.is_active
  ) then raise exception 'An active reporting area is required.' using errcode = '42501'; end if;
  return query select e.* from public.security_audit_events e
  where (e.new_area_id = area or (e.new_area_id is null and e.old_area_id = area))
    and (e.old_area_id is null or e.old_area_id = area)
    and (p_before_id is null or e.id < p_before_id)
  order by e.id desc limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$$;
revoke all on function public.read_security_audit(bigint, integer) from public, anon, authenticated, service_role;
grant execute on function public.read_security_audit(bigint, integer) to authenticated;

commit;
