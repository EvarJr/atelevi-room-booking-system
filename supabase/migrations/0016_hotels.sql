-- More than one hotel. Atelevi Guest House becomes hotel 'atelevi' and everything that exists now stays with it.
-- Room ids stay unique across hotels (another hotel's rooms start with its own id), so photos, blocks and inquiry rows that point at a room need no change.

create table hotels (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,38}$'),
  name         text not null,
  area         text not null default '',
  address      text not null default '',
  description  text not null default '',
  stars        int check (stars between 1 and 5),
  photo        text not null default '',
  mode         text not null default 'live' check (mode in ('live', 'request')),   -- live: availability tracked here. request: "subject to confirmation"
  markup_pct   numeric(6,2) not null default 0 check (markup_pct between 0 and 300),
  markup_fixed int not null default 0 check (markup_fixed >= 0),
  contact      jsonb not null default '{}',                                         -- staff only
  notes        text not null default '',                                            -- staff only
  active       boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);
insert into hotels (id, name) values ('atelevi', 'Atelevi Guest House') on conflict do nothing;
alter table hotels enable row level security;
create policy staff_read_hotels on hotels for select using (is_staff());
create policy super_all_hotels  on hotels for all using (is_super()) with check (is_super());

alter table rooms          add column hotel_id text not null default 'atelevi' references hotels(id);
alter table inquiries      add column hotel_id text not null default 'atelevi' references hotels(id);
alter table price_versions add column hotel_id text not null default 'atelevi' references hotels(id);
create index rooms_hotel_idx     on rooms (hotel_id, sort_order);
create index inquiries_hotel_idx on inquiries (hotel_id, created_at desc);
create index price_versions_hotel_idx on price_versions (hotel_id, id desc);

-- one draft and one live price list per hotel (was: exactly one row)
alter table price_draft add column hotel_id text not null default 'atelevi' references hotels(id);
alter table price_draft drop constraint price_draft_pkey, drop constraint price_draft_id_check;
alter table price_draft add primary key (hotel_id);
alter table price_live add column hotel_id text not null default 'atelevi' references hotels(id);
alter table price_live drop constraint price_live_pkey, drop constraint price_live_id_check;
alter table price_live add primary key (hotel_id);

-- what guests may read, now with the hotel (columns added at the end)
create or replace view public_rooms as
  select id, name, floor_note, description, capacity, max_extra, sort_order, hotel_id
  from rooms where visible and deleted_at is null;
create or replace view public_closed_nights as
  select b.room_id, b.check_in, b.check_out, r.hotel_id
  from availability_blocks b join rooms r on r.id = b.room_id;

-- an inquiry belongs to the hotel of its rooms (an inquiry with no rooms stays with the agency's own hotel)
create function inquiry_hotel_from_rooms() returns trigger
language plpgsql security definer set search_path = public as $$
declare h text;
begin
  select hotel_id into h from rooms where id = new.room_id;
  update inquiries set hotel_id = h where id = new.inquiry_id and hotel_id is distinct from h;
  return new;
end $$;
create trigger inquiry_rooms_hotel after insert on inquiry_rooms for each row execute function inquiry_hotel_from_rooms();

-- the sheet sync of one hotel replaces only that hotel's sheet blocks
create function replace_sheet_blocks(p jsonb, p_hotel text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from availability_blocks where source = 'sheet' and room_id in (select id from rooms where hotel_id = p_hotel);
  insert into availability_blocks (room_id, check_in, check_out, source)
    select b->>'room_id', (b->>'check_in')::date, (b->>'check_out')::date, 'sheet'
    from jsonb_array_elements(p) b
    where exists (select 1 from rooms r where r.id = b->>'room_id' and r.hotel_id = p_hotel);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function replace_sheet_blocks(jsonb, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function replace_sheet_blocks(jsonb, text) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function replace_sheet_blocks(jsonb, text) to service_role;
    grant all on hotels to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant select on hotels to authenticated;
  end if;
end $$;
