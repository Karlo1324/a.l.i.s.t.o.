begin;

create or replace function public.publish_official_broadcast(headline text, message text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  area_id uuid;
begin
  select p.barangay_id
  into area_id
  from public.profiles p
  where p.id = auth.uid()
    and p.account_status = 'ACTIVE'
    and p.role in ('ADMIN', 'OFFICIAL', 'RESPONDER');

  if not found then
    raise exception 'An active official or administrator account is required to publish a broadcast.';
  end if;
  if area_id is null or not exists (
    select 1 from public.barangays b where b.id = area_id and b.is_active
  ) then
    raise exception 'Assign this staff account to an active barangay before publishing a broadcast.';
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

notify pgrst, 'reload schema';
commit;
