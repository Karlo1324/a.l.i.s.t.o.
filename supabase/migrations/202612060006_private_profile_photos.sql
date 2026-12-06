begin;

create table public.profile_photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  cloudinary_public_id text not null unique,
  cloudinary_asset_id text not null unique,
  format text not null check (format in ('jpg', 'jpeg', 'png', 'webp')),
  version bigint not null,
  byte_size integer not null check (byte_size > 0 and byte_size < 4000000),
  updated_at timestamptz not null default now()
);

alter table public.profile_photos enable row level security;
revoke all on table public.profile_photos from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.profile_photos to service_role;

commit;
