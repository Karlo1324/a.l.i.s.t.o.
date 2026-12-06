begin;

alter table public.profiles add column if not exists nickname text;
do $$ begin
  alter table public.profiles add constraint profiles_nickname_length
    check (nickname is null or char_length(nickname) <= 40);
exception when duplicate_object then null;
end $$;

create or replace function public.official_profile()
returns table(full_name text, nickname text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
  select p.full_name::text, coalesce(p.nickname, '')::text
  from public.profiles p
  where p.id = auth.uid()
    and p.role in ('OFFICIAL', 'RESPONDER')
    and p.account_status = 'ACTIVE';
  if not found then
    raise exception 'Active official access is required.';
  end if;
end;
$$;

create or replace function public.update_official_profile(full_name text, nickname text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  clean_name text := trim(full_name);
  clean_nickname text := trim(coalesce(nickname, ''));
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('OFFICIAL', 'RESPONDER')
      and p.account_status = 'ACTIVE'
  ) then
    raise exception 'Active official access is required.';
  end if;
  if clean_name is null or char_length(clean_name) < 2 or char_length(clean_name) > 80 then
    raise exception 'Full name must be 2–80 characters.';
  end if;
  if char_length(clean_nickname) > 40 then
    raise exception 'Nickname must be 40 characters or fewer.';
  end if;

  update public.profiles
  set full_name = clean_name, nickname = nullif(clean_nickname, '')
  where id = auth.uid();
  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
      || jsonb_build_object('full_name', clean_name, 'nickname', nullif(clean_nickname, '')),
      updated_at = now()
  where id = auth.uid();
end;
$$;

revoke all on function public.official_profile() from public, anon;
revoke all on function public.update_official_profile(text, text) from public, anon;
grant execute on function public.official_profile() to authenticated;
grant execute on function public.update_official_profile(text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
