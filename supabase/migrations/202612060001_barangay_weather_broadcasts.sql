begin;

alter table public.official_broadcasts
  add column if not exists barangay_id uuid references public.barangays(id);

update public.official_broadcasts b
set barangay_id = p.barangay_id
from public.profiles p
where p.id = b.author_id and b.barangay_id is null and p.barangay_id is not null;

create index if not exists official_broadcasts_barangay_published_idx
  on public.official_broadcasts (barangay_id, published_at desc);

create or replace function public.active_profile_barangay_id()
returns uuid
language sql stable security definer set search_path = '' as $$
  select p.barangay_id
  from public.profiles p
  join public.barangays b on b.id = p.barangay_id and b.is_active
  where p.id = auth.uid()
    and p.account_status = 'ACTIVE'
    and p.role in ('RESIDENT', 'RESPONDER', 'OFFICIAL', 'ADMIN');
$$;

revoke all on function public.active_profile_barangay_id() from public, anon;
grant execute on function public.active_profile_barangay_id() to authenticated;

drop policy if exists signed_in_broadcast_feed on public.official_broadcasts;
create policy barangay_broadcast_feed on public.official_broadcasts
  for select to authenticated
  using (barangay_id is not null and barangay_id = public.active_profile_barangay_id());

create or replace function public.publish_official_broadcast(headline text, message text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  area_id uuid;
begin
  select p.barangay_id into area_id
  from public.profiles p
  join public.barangays b on b.id = p.barangay_id and b.is_active
  where p.id = auth.uid() and p.role = 'OFFICIAL' and p.account_status = 'ACTIVE';
  if area_id is null then
    raise exception 'An active official account assigned to a barangay is required.';
  end if;
  if nullif(trim(headline), '') is null or char_length(trim(headline)) > 120 then
    raise exception 'Headline must be between 1 and 120 characters.';
  end if;
  if nullif(trim(message), '') is null or char_length(trim(message)) > 3000 then
    raise exception 'Message must be between 1 and 3000 characters.';
  end if;
  insert into public.official_broadcasts(title, body, author_id, barangay_id)
  values (trim(headline), trim(message), auth.uid(), area_id);
end;
$$;

revoke all on function public.publish_official_broadcast(text, text) from public, anon;
grant execute on function public.publish_official_broadcast(text, text) to authenticated;

create or replace function public.my_profile_area()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  profile_row public.profiles%rowtype;
  area_row public.barangays%rowtype;
  pending_request public.resident_barangay_requests%rowtype;
  pending_data jsonb;
begin
  select p.* into profile_row
  from public.profiles p
  where p.id = auth.uid() and p.account_status = 'ACTIVE';
  if not found then
    raise exception 'An active profile is required.';
  end if;

  if profile_row.barangay_id is not null then
    select b.* into area_row from public.barangays b where b.id = profile_row.barangay_id;
  end if;

  select r.* into pending_request
  from public.resident_barangay_requests r
  where r.resident_id = profile_row.id and r.status = 'PENDING'
  order by r.created_at desc limit 1;
  if found then
    pending_data := jsonb_build_object(
      'id', pending_request.id,
      'psgc_code', pending_request.psgc_code,
      'barangay_name', pending_request.barangay_name,
      'municipality', pending_request.municipality,
      'province', pending_request.province,
      'region', pending_request.region
    );
  end if;

  return jsonb_build_object(
    'role', profile_row.role,
    'barangay_id', profile_row.barangay_id,
    'barangay_name', area_row.name,
    'municipality', area_row.municipality,
    'province', area_row.province,
    'pending', pending_data
  );
end;
$$;

revoke all on function public.my_profile_area() from public, anon;
grant execute on function public.my_profile_area() to authenticated;

commit;
