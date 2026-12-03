begin;

-- Staff entries use the same report numbers and pending workflow as resident reports.
create function public.staff_create_incident(d jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  report_title text := btrim(d->>'title');
  report_description text := btrim(d->>'description');
  report_landmark text := nullif(btrim(d->>'landmark'), '');
  affected integer;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'ACTIVE' and p.role in ('ADMIN', 'OFFICIAL')
  ) then
    raise exception 'An active staff account is required.' using errcode = '42501';
  end if;

  if public.official_reporting_area() is null then
    raise exception 'Your staff profile needs a reporting area before you can create an incident.';
  end if;

  affected := coalesce((d->>'affected')::integer, 0);
  if nullif(report_title, '') is null or char_length(report_title) > 160
     or nullif(report_description, '') is null or char_length(report_description) > 2000
     or char_length(report_landmark) > 200 or affected < 0 or affected > 1000000
     or d->>'id' is null then
    raise exception 'Enter a valid title, description, and number of people affected.';
  end if;

  return public.submit_resident_report(jsonb_build_object(
    'id', d->>'id', 'category', d->>'category', 'title', report_title,
    'description', report_description, 'landmark', report_landmark,
    'lat', d->'lat', 'lng', d->'lng', 'source', 'MANUAL', 'affected', affected,
    'danger', coalesce((d->>'danger')::boolean, false), 'anonymous', false,
    'paths', '[]'::jsonb
  ));
end;
$$;

revoke all on function public.staff_create_incident(jsonb) from public, anon;
grant execute on function public.staff_create_incident(jsonb) to authenticated;

commit;
