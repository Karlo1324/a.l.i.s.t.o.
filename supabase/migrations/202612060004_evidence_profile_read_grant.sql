begin;

-- The evidence API's server-side account check only reads these two profile
-- columns. Keep this grant narrow; do not expose profile rows to browser roles.
grant select (id, account_status) on table public.profiles to service_role;

commit;
