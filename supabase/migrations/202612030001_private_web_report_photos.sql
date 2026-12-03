begin;

-- Base schema DDL is not in this repository. Existing migrations establish
-- profiles(id uuid, account_status, role, barangay_id), damage_reports(id uuid,
-- reporter_id, barangay_id, report_no), and barangays(id uuid, is_active).
-- Assumes standard Supabase roles (service_role BYPASSRLS), PostgreSQL 13+
-- gen_random_uuid(), and migration ownership able to bypass table RLS.
-- Cloudinary private/authenticated delivery and upload validation are backend
-- responsibilities: this migration stores identifiers, never delivery URLs.
create table public.web_report_photos (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid not null references public.profiles(id),
  intended_report_id uuid not null,
  report_id uuid references public.damage_reports(id),
  cloudinary_public_id text not null unique,
  cloudinary_asset_id text not null unique,
  version bigint not null,
  format text not null check (format in ('jpg', 'jpeg', 'png', 'webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 4000000),
  created_at timestamptz not null default now(),
  constraint web_report_photos_intended_link check (
    report_id is null or report_id = intended_report_id
  )
);
create index web_report_photos_report_id_idx on public.web_report_photos(report_id);
create index web_report_photos_uploader_draft_idx
  on public.web_report_photos(uploader_id, intended_report_id);

alter table public.web_report_photos enable row level security;
-- Deliberately no client RLS policies, including for the uploader.
revoke all on table public.web_report_photos from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.web_report_photos to service_role;

create function public.submit_web_resident_report(d jsonb, photo_ids uuid[])
returns text
-- Function-local configuration restores the caller's lock_timeout on exit.
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
declare
  uid uuid := auth.uid();
  rid uuid;
  requested uuid[];
  linked uuid[];
  report_owner uuid;
  ref text;
  verified_count integer;
begin
  if uid is null or not exists (
    select 1 from public.profiles p where p.id = uid and p.account_status = 'ACTIVE'
  ) then
    raise exception 'An active authenticated profile is required.';
  end if;
  if jsonb_typeof(d) is distinct from 'object' or nullif(d->>'id', '') is null then
    raise exception 'A report object with a draft UUID is required.';
  end if;
  rid := (d->>'id')::uuid;

  -- NULL is not an empty set; callers must explicitly submit [] / '{}'::uuid[].
  if photo_ids is null or cardinality(photo_ids) > 6 then
    raise exception 'Provide an explicit photo set with at most six photos.';
  end if;
  select coalesce(array_agg(distinct x.id order by x.id), '{}'::uuid[])
  into requested from unnest(photo_ids) as x(id) where x.id is not null;
  if cardinality(requested) <> cardinality(photo_ids) then
    raise exception 'Photo IDs must be unique and non-null.';
  end if;

  -- Serialize web retries even for a draft with zero photos. Hash collisions
  -- merely serialize unrelated drafts; they cannot grant access.
  perform pg_advisory_xact_lock(hashtextextended('web-report:' || rid::text, 0));
  -- The unchanged legacy RPC does not take this advisory lock. A table write
  -- lock closes its check/insert race: it cannot create this ID between our
  -- existence check and its own idempotent early return. Held until commit;
  -- this temporary compatibility measure serializes report writes, including
    -- mobile submissions, reducing mobile concurrency while the lock is held.
    -- Replace with coordinated locking when both submission paths can change.
  lock table public.damage_reports in share row exclusive mode;

  -- Lock in deterministic order BEFORE validation/linking. Include already
  -- linked rows so retries compare a stable set, not only supplied IDs.
  perform w.id from public.web_report_photos w
  where w.id = any(requested) or w.report_id = rid
  order by w.id for update;

  select count(*) into verified_count from public.web_report_photos w
  where w.id = any(requested) and w.uploader_id = uid
    and w.intended_report_id = rid
    and (w.report_id is null or w.report_id = rid);
  if verified_count <> cardinality(requested) then
    raise exception 'One or more photos cannot be attached to this report.';
  end if;

  select r.reporter_id, r.report_no into report_owner, ref
  from public.damage_reports r where r.id = rid for update;
  if found then
    if report_owner is distinct from uid then
      raise exception 'This report ID is unavailable.';
    end if;
    select coalesce(array_agg(w.id order by w.id), '{}'::uuid[])
    into linked from public.web_report_photos w where w.report_id = rid;
    if linked is distinct from requested then
      raise exception 'A submitted report must retain exactly the same photo set.';
    end if;
    return ref;
  end if;

  -- Never pass Cloudinary identifiers or caller-provided storage paths to the
  -- legacy implementation. Its category/location validation remains intact.
  ref := public.submit_resident_report(jsonb_set(d, '{paths}', '[]'::jsonb, true));
  if not exists (
    select 1 from public.damage_reports r where r.id = rid and r.reporter_id = uid
  ) then
    raise exception 'Report ownership could not be verified.';
  end if;
  update public.web_report_photos w set report_id = rid
  where w.id = any(requested);
  return ref;
end;
$$;
revoke all on function public.submit_web_resident_report(jsonb, uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.submit_web_resident_report(jsonb, uuid[]) to authenticated;

create function public.web_photo_access(
  actor_id uuid,
  report_ids uuid[] default null,
  photo_id uuid default null
) returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if report_ids is not null and cardinality(report_ids) > 100 then
    raise exception 'At most 100 report IDs may be requested.';
  end if;
  -- Fail closed rather than allow an unbounded metadata listing. When both
  -- filters are present they intersect; an empty report array returns no rows.
  if actor_id is null or (report_ids is null and photo_id is null) then
    return;
  end if;
  return query
  select to_jsonb(w)
  from public.web_report_photos w
  join public.damage_reports r on r.id = w.report_id
  join public.profiles actor on actor.id = actor_id and actor.account_status = 'ACTIVE'
  where (report_ids is null or r.id = any(report_ids))
    and (photo_id is null or w.id = photo_id)
    and (
      r.reporter_id = actor.id
      or (
        actor.role::text in ('ADMIN', 'OFFICIAL')
        -- Mirror current official_reporting_area() for the verified actor,
        -- not auth.uid() (which belongs to the service request). Migration 011
        -- normalized RESPONDER into OFFICIAL; only current staff roles apply.
        and r.barangay_id = coalesce(actor.barangay_id, (
          select b.id from public.barangays b where b.is_active
            and (select count(*) from public.barangays where is_active) = 1
        ))
      )
    )
  order by w.created_at, w.id;
end;
$$;
-- actor_id must come from a backend-verified session, never a client claim.
-- ACLs, not a spoofable actor argument, establish the service trust boundary.
revoke all on function public.web_photo_access(uuid, uuid[], uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.web_photo_access(uuid, uuid[], uuid) to service_role;

commit;
