begin;

-- Residents may request a move without losing their current reporting area.
-- The destination barangay takes ownership of reviewing that request.
create or replace function public.request_my_profile_area(
  selected_psgc_code text,
  selected_barangay_name text,
  selected_municipality text,
  selected_province text,
  selected_region text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  profile_area_id uuid;
  area_id uuid;
  request_id uuid;
begin
  select p.barangay_id into profile_area_id
  from public.profiles p
  where p.id = auth.uid()
    and p.account_status = 'ACTIVE'
    and p.role in ('RESIDENT', 'RESPONDER', 'OFFICIAL', 'ADMIN');
  if not found then
    raise exception 'An active resident or staff profile is required.';
  end if;

  area_id := public.resolve_active_psgc_barangay(
    selected_psgc_code,
    selected_barangay_name,
    selected_municipality,
    selected_province,
    selected_region
  );
  if profile_area_id = area_id then
    raise exception 'Your profile is already assigned to this barangay.';
  end if;

  insert into public.resident_barangay_requests (
    resident_id, barangay_id, psgc_code, barangay_name, municipality, province, region, requested_by
  ) values (
    auth.uid(), area_id, selected_psgc_code, trim(selected_barangay_name),
    trim(selected_municipality), trim(selected_province), trim(selected_region), auth.uid()
  )
  on conflict (resident_id) where status = 'PENDING'
  do update set
    barangay_id = excluded.barangay_id,
    psgc_code = excluded.psgc_code,
    barangay_name = excluded.barangay_name,
    municipality = excluded.municipality,
    province = excluded.province,
    region = excluded.region,
    requested_by = excluded.requested_by,
    created_at = now()
  returning id into request_id;

  return request_id;
end;
$$;

create or replace function public.staff_profile_area_requests()
returns table (
  id uuid,
  profile_id uuid,
  profile_name text,
  profile_email text,
  profile_role text,
  psgc_code text,
  barangay_name text,
  municipality text,
  province text,
  region text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  staff_area_id uuid;
begin
  select p.barangay_id into staff_area_id
  from public.profiles p
  where p.id = auth.uid()
    and p.account_status = 'ACTIVE'
    and p.role in ('ADMIN', 'OFFICIAL');
  if not found or staff_area_id is null then
    raise exception 'Assign your staff profile to a barangay before reviewing area requests.';
  end if;

  return query
    select r.id, r.resident_id, p.full_name::text, u.email::text, p.role::text,
      r.psgc_code, r.barangay_name, r.municipality, r.province, r.region, r.created_at
    from public.resident_barangay_requests r
    join public.profiles p on p.id = r.resident_id
    join auth.users u on u.id = p.id
    where r.status = 'PENDING' and r.barangay_id = staff_area_id
    order by r.created_at, r.id;
end;
$$;

create or replace function public.staff_review_resident_area_request(request_id uuid, approved boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  pending_request public.resident_barangay_requests%rowtype;
  staff_area_id uuid;
begin
  select p.barangay_id into staff_area_id
  from public.profiles p
  where p.id = auth.uid()
    and p.account_status = 'ACTIVE'
    and p.role in ('ADMIN', 'OFFICIAL');
  if not found or staff_area_id is null then
    raise exception 'Assign your staff profile to a barangay before reviewing area requests.';
  end if;

  select r.* into pending_request
  from public.resident_barangay_requests r
  where r.id = request_id and r.status = 'PENDING'
  for update;
  if not found then
    raise exception 'This barangay assignment request is no longer pending.';
  end if;
  if pending_request.barangay_id <> staff_area_id then
    raise exception 'Only staff from the requested barangay can review this request.';
  end if;
  if pending_request.resident_id = auth.uid() then
    raise exception 'You cannot review your own barangay assignment request.';
  end if;

  if approved then
    if not exists (
      select 1 from public.barangays b
      where b.id = pending_request.barangay_id and b.is_active
    ) then
      raise exception 'The requested barangay is no longer active.';
    end if;
    update public.profiles p set barangay_id = pending_request.barangay_id
    where p.id = pending_request.resident_id
      and p.account_status = 'ACTIVE'
      and p.role in ('RESIDENT', 'RESPONDER', 'OFFICIAL', 'ADMIN');
    if not found then
      raise exception 'The profile is no longer active.';
    end if;
    update public.resident_barangay_requests
    set status = 'APPROVED', reviewed_by = auth.uid(), reviewed_at = now()
    where id = request_id;
  else
    update public.resident_barangay_requests
    set status = 'REJECTED', reviewed_by = auth.uid(), reviewed_at = now()
    where id = request_id;
  end if;
end;
$$;

revoke all on function public.request_my_profile_area(text, text, text, text, text) from public, anon;
revoke all on function public.staff_profile_area_requests() from public, anon;
revoke all on function public.staff_review_resident_area_request(uuid, boolean) from public, anon;
grant execute on function public.request_my_profile_area(text, text, text, text, text) to authenticated;
grant execute on function public.staff_profile_area_requests() to authenticated;
grant execute on function public.staff_review_resident_area_request(uuid, boolean) to authenticated;

commit;
