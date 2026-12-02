begin;

create or replace function public.resolve_active_psgc_barangay(
  selected_psgc_code text,
  selected_barangay_name text,
  selected_municipality text,
  selected_province text,
  selected_region text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  matched_ids uuid[];
  matched_codes text[];
  area_id uuid;
  existing_code text;
  normalized_city text;
  normalized_province text;
  normalized_barangay text;
begin
  if selected_psgc_code is null or selected_psgc_code !~ '^[0-9]{10}$'
    or nullif(trim(selected_barangay_name), '') is null
    or nullif(trim(selected_municipality), '') is null
    or nullif(trim(selected_province), '') is null
    or nullif(trim(selected_region), '') is null then
    raise exception 'Select a complete PSGC barangay.';
  end if;

  normalized_barangay := lower(regexp_replace(trim(selected_barangay_name), '^(barangay|brgy[.]?)[[:space:]]+', '', 'i'));
  normalized_city := lower(regexp_replace(regexp_replace(trim(selected_municipality), '^(city|municipality) of ', '', 'i'), ' (city|municipality)$', '', 'i'));
  normalized_province := case
    when lower(trim(selected_region)) in ('national capital region', 'ncr')
      and lower(trim(selected_province)) in ('metro manila', 'national capital region', 'ncr') then 'ncr'
    else lower(trim(selected_province))
  end;

  select array_agg(b.id order by b.id), array_agg(b.psgc_code order by b.id)
  into matched_ids, matched_codes
  from public.barangays b
  where b.is_active and (
    b.psgc_code = selected_psgc_code
    or (
      lower(regexp_replace(trim(b.name), '^(barangay|brgy[.]?)[[:space:]]+', '', 'i')) = normalized_barangay
      and (case
        when lower(trim(selected_region)) in ('national capital region', 'ncr')
          and lower(trim(b.province)) in ('metro manila', 'national capital region', 'ncr') then 'ncr'
        else lower(trim(b.province))
      end) = normalized_province
      and lower(regexp_replace(regexp_replace(trim(b.municipality), '^(city|municipality) of ', '', 'i'), ' (city|municipality)$', '', 'i')) = normalized_city
    )
  );

  if coalesce(cardinality(matched_ids), 0) = 0 then
    raise exception 'This PSGC barangay is not configured as an active barangay in Supabase.';
  end if;
  if cardinality(matched_ids) <> 1 then
    raise exception 'More than one active Supabase barangay matches this PSGC selection. Ask an administrator to resolve the duplicate.';
  end if;
  area_id := matched_ids[1];
  existing_code := matched_codes[1];

  if existing_code is not null and existing_code <> selected_psgc_code then
    raise exception 'This Supabase barangay is already linked to a different PSGC code.';
  end if;
  if exists (
    select 1 from public.barangays b
    where b.psgc_code = selected_psgc_code and b.id <> area_id
  ) then
    raise exception 'This PSGC code is already linked to a different Supabase barangay.';
  end if;

  update public.barangays set psgc_code = selected_psgc_code
  where id = area_id and psgc_code is null;
  return area_id;
end;
$$;

revoke all on function public.resolve_active_psgc_barangay(text, text, text, text, text) from public, anon, authenticated;

commit;
