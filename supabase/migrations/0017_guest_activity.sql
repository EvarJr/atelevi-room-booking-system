-- What guests do on the site, kept anonymously: searched dates and number of guests, rooms opened and chosen, pages reached.
-- A visitor is a random code kept in the browser. No name, phone, email or message is stored here. Rows are deleted after 90 days.

create table if not exists guest_activity (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  hotel_id  text not null default 'atelevi',   -- no link to the hotels table, so this runs with or without migration 0016
  visitor   text not null check (visitor ~ '^[a-z0-9]{8,32}$'),
  staff     boolean not null default false,        -- a search made by signed-in staff, kept apart and labelled
  kind      text not null check (kind in ('page', 'search', 'room_view', 'room_pick', 'sent')),
  page      text check (page in ('home', 'explore', 'rooms', 'services', 'packages', 'results', 'review', 'sent')),
  room_id   text check (length(room_id) <= 80),
  check_in  date,
  check_out date,
  adults    smallint check (adults between 0 and 99),
  kids      smallint check (kids between 0 and 99),
  rooms     smallint check (rooms between 0 and 99)
);
create index if not exists guest_activity_hotel_at on guest_activity (hotel_id, at desc);
create index if not exists guest_activity_visitor  on guest_activity (visitor, at);
alter table guest_activity enable row level security;
drop policy if exists staff_read_activity on guest_activity;
create policy staff_read_activity on guest_activity for select using (is_staff());

-- make the new table visible to the API right away
notify pgrst, 'reload schema';

-- the site's server key and signed-in staff must be allowed to use the table (a table made in the SQL editor may not get this by itself)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, delete on guest_activity to service_role;
    grant usage, select on sequence guest_activity_id_seq to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant select on guest_activity to authenticated;
  end if;
end $$;
