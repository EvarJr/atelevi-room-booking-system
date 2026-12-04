-- Pictures uploaded by a super admin (logo, header, room photos). Small after the browser shrinks them,
-- stored here so the pilot needs no extra storage service, and served from /api/img/<id> with a long cache.
create table site_images (
  id         uuid primary key default gen_random_uuid(),
  mime       text not null check (mime in ('image/jpeg','image/png','image/webp')),
  data       text not null check (char_length(data) <= 900000),   -- base64, about 650 KB at most
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
alter table site_images enable row level security;

-- Only the server key reads and writes pictures; guests get them through /api/img/<id>.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on site_images from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on site_images from authenticated; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant all on site_images to service_role; end if;
end $$;
