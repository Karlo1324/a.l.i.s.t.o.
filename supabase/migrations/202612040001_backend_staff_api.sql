begin;

-- Provision links only through trusted administration after verifying the Cognito
-- subject and the intended Supabase profile. Never accept profile_id from the client.
create table public.cognito_profile_links (
  subject text primary key check (length(trim(subject)) > 0),
  profile_id uuid not null unique references public.profiles(id) on delete cascade
);
alter table public.cognito_profile_links enable row level security;
revoke all on table public.cognito_profile_links from public, anon, authenticated, service_role;
grant select on table public.cognito_profile_links to service_role;

-- Only the definer function writes audit events; service_role may read them.
create table public.incident_activity (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.damage_reports(id),
  actor_id uuid not null references public.profiles(id),
  action text not null,
  "at" timestamptz not null default now(),
  from_status text not null,
  to_status text not null,
  from_acceptance_status text not null,
  to_acceptance_status text not null
);
create index incident_activity_report_at_idx on public.incident_activity (report_id, "at" desc);
create index incident_activity_actor_at_idx on public.incident_activity (actor_id, "at" desc);
create index damage_reports_staff_area_status_idx on public.damage_reports (barangay_id, workflow_status);
create index damage_reports_staff_assignee_status_idx on public.damage_reports (assignee_id, workflow_status)
  where assignee_id is not null;
alter table public.incident_activity enable row level security;
revoke all on table public.incident_activity from public, anon, authenticated, service_role;
grant select on table public.incident_activity to service_role;

-- actor_id must come from a backend-verified Cognito JWT subject looked up in
-- cognito_profile_links. Only the service_role credential may call this RPC.
create function public.api_staff_action(
  actor_id uuid,
  report_id uuid,
  action text,
  assignee_id uuid default null,
  priority text default null,
  dispatch_notes text default null,
  checklist jsonb default null,
  rejection_reason text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor_role text;
  actor_area uuid;
  report_area uuid;
  old_status text;
  old_assignee uuid;
  old_acceptance text;
  new_status text;
  new_acceptance text;
begin
  -- Serialize with changes to the actor's role, account status or barangay.
  select p.role::text, p.barangay_id into actor_role, actor_area
  from public.profiles p
  where p.id = actor_id and p.account_status = 'ACTIVE'
    and p.role in ('ADMIN', 'OFFICIAL')
  for share;
  if not found then raise exception 'Active staff access is required.'; end if;

  -- Match official_reporting_area() without relying on auth.uid(). A missing
  -- area is only valid when precisely one active barangay exists.
  if actor_area is null then
    select b.id into actor_area from public.barangays b
    where b.is_active and (select count(*) from public.barangays where is_active) = 1;
  end if;
  if actor_area is null or not exists (
    select 1 from public.barangays b where b.id = actor_area and b.is_active
  ) then raise exception 'An active reporting area is required.'; end if;

  select r.barangay_id, r.workflow_status, r.assignee_id, r.acceptance_status
    into report_area, old_status, old_assignee, old_acceptance
  from public.damage_reports r
  where r.id = report_id and r.barangay_id = actor_area
  for update;
  if not found then raise exception 'Report was not found in your reporting area.'; end if;

  if action in ('review', 'start_review') then
    if old_status <> 'pending' then raise exception 'Only pending reports can start review.'; end if;
    update public.damage_reports set workflow_status = 'review', updated_at = now() where id = report_id;
  elsif action = 'verify' then
    if old_status not in ('pending', 'review') then raise exception 'Only pending reports can be verified.'; end if;
    update public.damage_reports set workflow_status = 'verified', rejection_reason = null, updated_at = now() where id = report_id;
  elsif action = 'reject' then
    if old_status not in ('pending', 'review', 'verified') then raise exception 'This report can no longer be rejected.'; end if;
    if nullif(trim(rejection_reason), '') is null then raise exception 'A rejection reason is required.'; end if;
    update public.damage_reports
    set workflow_status = 'rejected', rejection_reason = trim(rejection_reason), updated_at = now()
    where id = report_id;
  elsif action = 'assign' then
    if old_status not in ('verified', 'assigned', 'progress') then raise exception 'Verify the report before dispatching it.'; end if;
    if assignee_id is null then raise exception 'Choose a responder.'; end if;
    if priority is null or priority not in ('critical', 'high', 'medium', 'low') then raise exception 'Choose a valid priority.'; end if;
    if checklist is null or jsonb_typeof(checklist) <> 'array' then raise exception 'A task checklist is required.'; end if;
    -- Lock the selected responder so role, area and active status cannot change
    -- between validation and assignment.
    perform 1 from public.profiles p
    where p.id = assignee_id and p.role = 'OFFICIAL'
      and p.account_status = 'ACTIVE' and p.barangay_id = report_area
    for share;
    if not found then raise exception 'Choose an active responder assigned to this barangay.'; end if;
    update public.damage_reports
    set workflow_status = 'assigned', assignee_id = api_staff_action.assignee_id,
        assigned_at = now(), dispatch_priority = api_staff_action.priority,
        dispatch_notes = nullif(trim(api_staff_action.dispatch_notes), ''),
        acceptance_status = 'pending', accepted_at = null, task_progress = 0,
        task_checklist = api_staff_action.checklist, updated_at = now()
    where id = report_id;
  elsif action in ('accept', 'decline') then
    if actor_role <> 'OFFICIAL' or old_assignee is distinct from actor_id then
      raise exception 'Only the assigned responder can answer this dispatch.';
    end if;
    if old_status <> 'assigned' or old_acceptance <> 'pending' then raise exception 'This dispatch is no longer awaiting a response.'; end if;
    if action = 'accept' then
      update public.damage_reports set acceptance_status = 'accepted', accepted_at = now(), updated_at = now() where id = report_id;
    else
      update public.damage_reports set acceptance_status = 'declined', accepted_at = null, updated_at = now() where id = report_id;
    end if;
  elsif action = 'start_work' then
    if actor_role <> 'OFFICIAL' or old_assignee is distinct from actor_id then raise exception 'Only the assigned responder can start this task.'; end if;
    if old_status <> 'assigned' or old_acceptance <> 'accepted' then raise exception 'Accept the dispatch before starting work.'; end if;
    update public.damage_reports set workflow_status = 'progress', task_progress = greatest(task_progress, 10), updated_at = now() where id = report_id;
  elsif action = 'resolve' then
    if actor_role <> 'OFFICIAL' or old_assignee is distinct from actor_id then raise exception 'Only the assigned responder can resolve this task.'; end if;
    if old_status <> 'progress' or old_acceptance <> 'accepted' then raise exception 'Start an accepted task before resolving it.'; end if;
    update public.damage_reports
    set workflow_status = 'resolved', task_progress = 100,
        task_checklist = coalesce((
          select jsonb_agg(jsonb_set(item, '{done}', 'true'::jsonb, true))
          from jsonb_array_elements(task_checklist) as items(item)
        ), '[]'::jsonb), updated_at = now()
    where id = report_id;
  elsif action = 'update_checklist' then
    if actor_role <> 'ADMIN' and (actor_role <> 'OFFICIAL' or old_assignee is distinct from actor_id) then
      raise exception 'Only the assigned responder or an administrator can update this checklist.';
    end if;
    if old_status not in ('assigned', 'progress') then raise exception 'Only active tasks have an editable checklist.'; end if;
    if checklist is null or jsonb_typeof(checklist) <> 'array' then raise exception 'A valid checklist is required.'; end if;
    update public.damage_reports
    set task_checklist = api_staff_action.checklist,
        task_progress = case
          when jsonb_array_length(api_staff_action.checklist) = 0 then 0
          else round(100.0 * (
            select count(*) from jsonb_array_elements(api_staff_action.checklist) as items(item)
            where items.item->>'done' = 'true'
          ) / jsonb_array_length(api_staff_action.checklist))::integer
        end, updated_at = now()
    where id = report_id;
  elsif action = 'reopen' then
    if old_status not in ('resolved', 'rejected') then raise exception 'Only resolved or rejected reports can be reopened.'; end if;
    update public.damage_reports
    set workflow_status = 'review', rejection_reason = null, assignee_id = null,
        assigned_at = null, dispatch_priority = null, dispatch_notes = null,
        acceptance_status = 'pending', accepted_at = null, task_progress = 0,
        task_checklist = '[]'::jsonb, updated_at = now()
    where id = report_id;
  else
    raise exception 'Unsupported report action.';
  end if;

  select r.workflow_status, r.acceptance_status into new_status, new_acceptance
  from public.damage_reports r where r.id = report_id;
  insert into public.incident_activity
    (report_id, actor_id, action, from_status, to_status, from_acceptance_status, to_acceptance_status)
  values (report_id, actor_id, action, old_status, new_status, old_acceptance, new_acceptance);
end;
$$;

revoke all on function public.api_staff_action(uuid, uuid, text, uuid, text, text, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.api_staff_action(uuid, uuid, text, uuid, text, text, jsonb, text)
  to service_role;

commit;
