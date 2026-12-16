begin;

create table public.report_image_fingerprints (
  image_id uuid primary key references public.web_report_photos(id) on delete cascade,
  sha256 text not null check (sha256 ~ '^[0-9a-fA-F]{64}$'),
  phash bit(64),
  algorithm_version text not null default 'v1',
  created_at timestamptz not null default now()
);

alter table public.report_image_fingerprints enable row level security;
revoke all on table public.report_image_fingerprints from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.report_image_fingerprints to service_role;

create function public.report_photo_matches(p_report_id uuid)
returns table (
  candidate_id uuid, source_image_id uuid, candidate_image_id uuid,
  exact_match boolean, distance integer
)
language sql stable security definer set search_path = '' as $$
  -- report_id is assigned on submission; intended_report_id also exists on drafts.
  with source as (
    select r.barangay_id, f.*
    from public.damage_reports r
    join public.web_report_photos w on w.report_id = r.id
    join public.report_image_fingerprints f on f.image_id = w.id
    where r.id = p_report_id and r.barangay_id = public.official_reporting_area()
      and r.submitted_at is not null
  ), pairs as (
    select r.id as candidate_id, s.image_id as source_image_id, f.image_id as candidate_image_id,
      lower(s.sha256) = lower(f.sha256) as exact_match,
      -- Count differing bits on PostgreSQL 13 as well as newer versions.
      case when s.algorithm_version = f.algorithm_version then
        length(replace((s.phash # f.phash)::text, '0', ''))
      end as distance
    from source s
    join public.damage_reports r on r.barangay_id = s.barangay_id
    join public.web_report_photos w on w.report_id = r.id
    join public.report_image_fingerprints f on f.image_id = w.id
    where r.id <> p_report_id and r.submitted_at is not null
  ), best as (
    select distinct on (candidate_id) * from pairs
    where exact_match or distance <= 10
    order by candidate_id, exact_match desc, distance nulls last, source_image_id, candidate_image_id
  )
  select * from best
  order by exact_match desc, distance nulls last, candidate_id
  limit 50;
$$;

create function public.report_photo_coverage(p_report_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  -- NULL: no submitted Cloudinary evidence. False: only a partial search is possible.
  select case when count(*) = 0 then null else
    count(f.phash) = count(*) and not exists (
      select 1 from public.damage_reports other
      join public.web_report_photos photo on photo.report_id = other.id
      left join public.report_image_fingerprints fp on fp.image_id = photo.id
      where other.barangay_id = public.official_reporting_area()
        and other.submitted_at is not null and fp.phash is null
    ) end
  from public.damage_reports r
  join public.web_report_photos w on w.report_id = r.id
  left join public.report_image_fingerprints f on f.image_id = w.id
  where r.id = p_report_id and r.barangay_id = public.official_reporting_area()
    and r.submitted_at is not null;
$$;

create function public.pending_photo_fingerprints(p_limit integer, p_after uuid default null)
returns table (image_id uuid, cloudinary_public_id text)
language sql stable security invoker set search_path = '' as $$
  select w.id, w.cloudinary_public_id
  from public.web_report_photos w
  where w.report_id is not null and (p_after is null or w.id > p_after)
    and not exists (select 1 from public.report_image_fingerprints f where f.image_id = w.id)
  order by w.id
  limit least(greatest(p_limit, 0), 500);
$$;

revoke all on function public.report_photo_matches(uuid) from public, anon, authenticated, service_role;
revoke all on function public.report_photo_coverage(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pending_photo_fingerprints(integer, uuid) from public, anon, authenticated, service_role;
grant execute on function public.report_photo_matches(uuid) to authenticated;
grant execute on function public.report_photo_coverage(uuid) to authenticated;
grant execute on function public.pending_photo_fingerprints(integer, uuid) to service_role;

commit;
