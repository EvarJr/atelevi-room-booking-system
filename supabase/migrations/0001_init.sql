-- Boracay booking system: database schema (PostgreSQL 15+, Supabase)
-- Money: whole pesos (integer). Percentages: basis points (10% = 1000).
-- Dates: calendar dates in Asia/Manila (no same-day cutoff); a stay is [check_in, check_out) so the
-- check-out day is never a taken night.

create extension if not exists btree_gist;

-- ---------- people ----------
create type staff_role   as enum ('admin','super');
create type inquiry_status as enum ('new','replied','positive','booked','lost','cancelled');
create type block_source as enum ('sheet','inquiry','manual');

create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name text not null,
  email       text unique,                 -- set by the person when first opening the account
  phone       text,                        -- same; either one receives the sign-in code
  two_factor  text check (two_factor in ('email','phone')),
  setup_done  boolean not null default false,  -- false until email/phone and 2FA are set
  role        staff_role not null default 'admin',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------- rooms ----------
create table rooms (
  id          text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name        text not null,
  floor_note  text,
  description text,
  capacity    int  not null check (capacity between 1 and 20),
  max_extra   int  not null default 0 check (max_extra >= 0),
  sort_order  int  not null default 0,
  visible     boolean not null default true,
  deleted_at  timestamptz,                 -- soft delete: history keeps pointing here
  sheet_key   text unique                  -- name used in the staff sheet
);

create table room_photos (
  id         uuid primary key default gen_random_uuid(),
  room_id    text not null references rooms(id),
  object_key text not null,                -- key in R2
  alt        text,
  sort_order int not null default 0
);
create index on room_photos(room_id, sort_order);

-- ---------- prices ----------
-- One working draft; publishing copies it into an immutable version.
create table price_draft (
  id         int primary key default 1 check (id = 1),
  body       jsonb not null,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table price_versions (
  id           bigint generated always as identity primary key,
  body         jsonb not null,             -- complete snapshot: rooms, seasons, kids, stay rules, promos,
                                           -- and charges (tax, service charge, fees: percent or fixed,
                                           -- per night / stay / person, included or added on top)
  note         text,
  published_by uuid references profiles(id),
  published_at timestamptz not null default now()
);

-- exactly one version is live
create table price_live (
  id         int primary key default 1 check (id = 1),
  version_id bigint not null references price_versions(id)
);

-- ---------- availability ----------
create table availability_blocks (
  id         bigint generated always as identity primary key,
  room_id    text not null references rooms(id),
  check_in   date not null,
  check_out  date not null,
  source     block_source not null,
  inquiry_id uuid,                         -- set when source = 'inquiry'
  created_at timestamptz not null default now(),
  check (check_out > check_in),
  check ((source = 'inquiry') = (inquiry_id is not null)),
  -- the same source may not double-cover a room; sheet and inquiry may overlap
  -- each other (staff sometimes colour a cell and also mark Booked)
  constraint no_self_overlap exclude using gist (
    room_id with =, source with =, daterange(check_in, check_out) with &&
  ) where (source <> 'inquiry')
);
create index on availability_blocks (room_id, check_in, check_out);

-- ---------- inquiries ----------
create table inquiries (
  id            uuid primary key default gen_random_uuid(),
  ref_code      text not null unique check (ref_code ~ '^BQ-[A-Z0-9]{4,6}$'),
  idempotency_key text not null unique,    -- a double-tapped Send returns the same inquiry
  check_in      date not null,
  check_out     date not null,
  adults        int  not null check (adults >= 1),
  kids          jsonb not null default '[]',   -- list of ages
  promo_code    text,
  request_text  text check (char_length(request_text) <= 200),
  price_version bigint not null references price_versions(id),
  total_pesos   int  not null check (total_pesos >= 0),
  quote         jsonb not null,            -- full line-by-line quote at send time
  status        inquiry_status not null default 'new',
  source        text,                      -- utm / referrer, no third-party cookies
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (check_out > check_in)
);
create index on inquiries (status, created_at desc);

create table inquiry_rooms (
  inquiry_id uuid not null references inquiries(id) on delete cascade,
  room_id    text not null references rooms(id),
  adults     int  not null check (adults >= 0),
  primary key (inquiry_id, room_id)
);

alter table availability_blocks
  add constraint blocks_inquiry_fk foreign key (inquiry_id) references inquiries(id) on delete cascade;

create table inquiry_events (
  id         bigint generated always as identity primary key,
  inquiry_id uuid not null references inquiries(id) on delete cascade,
  actor      uuid references profiles(id),
  from_status inquiry_status,
  to_status   inquiry_status not null,
  note       text,
  at         timestamptz not null default now()
);
create index on inquiry_events (inquiry_id, at);

-- ---------- content, settings, logs ----------
create table hotel_settings (
  key        text primary key,
  value      jsonb not null,               -- maintenance flag, same-day cutoff, Messenger page id, ...
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table site_content (
  key        text primary key,             -- e.g. 'home.hero', 'privacy.body'
  body       jsonb not null,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table audit_log (
  id       bigint generated always as identity primary key,
  actor    uuid references profiles(id),
  action   text not null,
  target   text,
  detail   jsonb,                          -- {before, after} so one change can be reverted
  at       timestamptz not null default now()
);

-- photos for the hotel page that are not tied to a room (gallery, experiences)
create table site_photos (
  id         uuid primary key default gen_random_uuid(),
  section    text not null check (section in ('gallery','experience')),
  object_key text not null,
  caption    text,
  alt        text,
  link       text,
  sort_order int not null default 0,
  visible    boolean not null default true
);

-- counts only, no personal data: what guests searched and what they picked
create table search_daily (
  day       date not null,
  check_in  date not null,
  nights    int  not null,
  outcome   text not null check (outcome in ('found','none')),   -- 'none' = lost demand
  hits      int  not null default 0,
  primary key (day, check_in, nights, outcome)
);
create table room_pick_daily (
  day     date not null,
  room_id text not null references rooms(id),
  picks   int  not null default 0,
  primary key (day, room_id)
);

create table visit_daily (
  day    date not null,
  path   text not null,
  source text not null default '',
  hits   int  not null default 0,
  primary key (day, path, source)
);

create table notifications (
  id         bigint generated always as identity primary key,
  inquiry_id uuid references inquiries(id) on delete cascade,
  kind       text not null,
  sent_at    timestamptz,
  created_at timestamptz not null default now()
);

create table sheet_sync_runs (
  id         bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  ok         boolean not null,
  blocks_seen int,
  error      text
);

create table archive_runs (
  id         bigint generated always as identity primary key,
  kind       text not null,                -- 'archive' or 'backup' (nightly copy to the Google Sheet)
  up_to      date not null,
  rows_moved int  not null,
  ran_at     timestamptz not null default now()
);

-- ---------- rules enforced in the database ----------
-- audit_log and inquiry_events are insert-only
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% is insert-only', tg_table_name; end $$;
create trigger audit_no_update before update or delete on audit_log
  for each row execute function forbid_change();
create trigger events_no_update before update or delete on inquiry_events
  for each row execute function forbid_change();

-- status change: log it, keep updated_at, and keep blocks in step
create function inquiry_status_changed() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.updated_at := now();
    if new.status = 'booked' then
      -- one advisory lock per room closes the race between two staff clicking Booked
      perform pg_advisory_xact_lock(hashtext(r.room_id))
        from (select room_id from inquiry_rooms where inquiry_id = new.id order by room_id) r;
      if exists (
        select 1 from inquiry_rooms ir
        join availability_blocks b on b.room_id = ir.room_id
          and b.source = 'inquiry' and b.inquiry_id <> new.id
          and daterange(b.check_in, b.check_out) && daterange(new.check_in, new.check_out)
        where ir.inquiry_id = new.id) then
        raise exception 'room already booked for these nights' using errcode = '23P01';
      end if;
      insert into availability_blocks (room_id, check_in, check_out, source, inquiry_id)
        select room_id, new.check_in, new.check_out, 'inquiry', new.id
        from inquiry_rooms where inquiry_id = new.id;
    elsif old.status = 'booked' then
      delete from availability_blocks where inquiry_id = new.id;
    end if;
  end if;
  return new;
end $$;
create trigger inquiry_status_trg before update on inquiries
  for each row execute function inquiry_status_changed();

-- ---------- what guests may read ----------
-- Never names, never inquiry data: only closed nights per room.
create view public_closed_nights as
  select room_id, check_in, check_out from availability_blocks;

create view public_rooms as
  select id, name, floor_note, description, capacity, max_extra, sort_order
  from rooms where visible and deleted_at is null;

-- ---------- row-level security ----------
alter table profiles            enable row level security;
alter table rooms               enable row level security;
alter table room_photos         enable row level security;
alter table price_draft         enable row level security;
alter table price_versions      enable row level security;
alter table price_live          enable row level security;
alter table availability_blocks enable row level security;
alter table inquiries           enable row level security;
alter table inquiry_rooms       enable row level security;
alter table inquiry_events      enable row level security;
alter table hotel_settings      enable row level security;
alter table site_content        enable row level security;
alter table audit_log           enable row level security;
alter table visit_daily         enable row level security;
alter table site_photos         enable row level security;
alter table search_daily        enable row level security;
alter table room_pick_daily     enable row level security;
alter table notifications       enable row level security;
alter table sheet_sync_runs     enable row level security;
alter table archive_runs        enable row level security;

-- security definer: the check reads profiles, which itself has row-level security;
-- without it the policy would call itself forever.
create function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active) $$;
create function is_super() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role = 'super') $$;

-- staff read
create policy staff_read_rooms     on rooms               for select using (is_staff());
create policy staff_read_photos    on room_photos         for select using (is_staff());
create policy staff_read_blocks    on availability_blocks for select using (is_staff());
create policy staff_read_inq       on inquiries           for select using (is_staff());
create policy staff_read_inqrooms  on inquiry_rooms       for select using (is_staff());
create policy staff_read_events    on inquiry_events      for select using (is_staff());
create policy staff_read_versions  on price_versions      for select using (is_staff());
create policy staff_read_live      on price_live          for select using (is_staff());
create policy staff_read_notes     on notifications       for select using (is_staff());
create policy self_profile         on profiles            for select using (id = auth.uid() or is_super());
-- staff may change an inquiry's status (the trigger logs and syncs blocks)
create policy staff_update_inq     on inquiries           for update using (is_staff()) with check (is_staff());
create policy staff_add_events     on inquiry_events      for insert with check (is_staff() and actor = auth.uid());
-- super admin only
create policy super_all_rooms      on rooms               for all using (is_super()) with check (is_super());
create policy super_all_photos     on room_photos         for all using (is_super()) with check (is_super());
create policy super_all_draft      on price_draft         for all using (is_super()) with check (is_super());
create policy super_pub_versions   on price_versions      for insert with check (is_super());
create policy super_all_live       on price_live          for all using (is_super()) with check (is_super());
create policy super_all_settings   on hotel_settings      for all using (is_super()) with check (is_super());
create policy super_all_content    on site_content        for all using (is_super()) with check (is_super());
create policy super_read_audit     on audit_log           for select using (is_super());
create policy staff_add_audit      on audit_log           for insert with check (is_staff() and actor = auth.uid());
create policy super_read_visits    on visit_daily         for select using (is_super());
create policy super_read_sync      on sheet_sync_runs     for select using (is_super());
create policy super_read_archive   on archive_runs        for select using (is_super());
create policy super_manage_profiles on profiles           for all using (is_super()) with check (is_super());
-- guests (anon) have NO policy on any table. They read only through the API,
-- which uses the two public views above. Inquiry creation also goes through the API.

create policy staff_read_sitephotos on site_photos     for select using (is_staff());
create policy super_all_sitephotos  on site_photos     for all using (is_super()) with check (is_super());
create policy super_read_search     on search_daily    for select using (is_super());
create policy super_read_picks      on room_pick_daily for select using (is_super());
