begin;

create or replace function public.admin_rename_responder(responder_id uuid, new_name text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor_area uuid;
  clean_name text := trim(new_name);
begin
  select p.barangay_id into actor_area
  from public.profiles p
  where p.id = auth.uid() and p.role = 'ADMIN' and p.account_status = 'ACTIVE';
  if not found then raise exception 'Administrator access is required.'; end if;
  if actor_area is null then raise exception 'Assign your administrator account to a barangay first.'; end if;
  if clean_name is null or length(clean_name) < 2 or length(clean_name) > 80 then
    raise exception 'Responder name must be 2–80 characters.';
  end if;

  update public.profiles p
  set full_name = clean_name
  where p.id = responder_id
    and p.role = 'OFFICIAL'
    and p.account_status = 'ACTIVE'
    and p.barangay_id = actor_area;
  if not found then raise exception 'Choose an active responder from your barangay.'; end if;

  update auth.users u
  set raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', clean_name),
      updated_at = now()
  where u.id = responder_id;
end;
$$;

revoke all on function public.admin_rename_responder(uuid, text) from public, anon;
grant execute on function public.admin_rename_responder(uuid, text) to authenticated;

commit;
