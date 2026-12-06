begin;

-- The evidence API only checks whether a draft ID already exists as a report.
-- Do not grant browser roles access through this backend-only permission.
grant select (id) on table public.damage_reports to service_role;

commit;
