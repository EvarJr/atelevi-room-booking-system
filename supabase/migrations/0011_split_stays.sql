-- Split stays: a guest can move from room to room during one stay (rooms for different nights).
-- Run this once in the Supabase SQL editor. Normal bookings are not changed: a room row with no dates uses the whole stay.

alter table inquiry_rooms add column if not exists stay_from date;
alter table inquiry_rooms add column if not exists stay_to   date;
alter table inquiry_rooms add constraint inquiry_rooms_nights_ck check ((stay_from is null) = (stay_to is null) and (stay_from is null or stay_from < stay_to));

-- the same room may appear twice in one inquiry when the nights differ
alter table inquiry_rooms drop constraint inquiry_rooms_pkey;
create unique index inquiry_rooms_uq on inquiry_rooms (inquiry_id, room_id, coalesce(stay_from, '-infinity'::date));

-- Booked: close each room only for its own nights
create or replace function inquiry_status_changed() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.updated_at := now();
    if new.status = 'booked' then
      perform pg_advisory_xact_lock(hashtext(r.room_id))
        from (select distinct room_id from inquiry_rooms where inquiry_id = new.id order by room_id) r;
      if exists (
        select 1 from inquiry_rooms ir
        join availability_blocks b on b.room_id = ir.room_id
          and b.source = 'inquiry' and b.inquiry_id <> new.id
          and daterange(b.check_in, b.check_out) && daterange(coalesce(ir.stay_from, new.check_in), coalesce(ir.stay_to, new.check_out))
        where ir.inquiry_id = new.id) then
        raise exception 'room already booked for these nights' using errcode = '23P01';
      end if;
      insert into availability_blocks (room_id, check_in, check_out, source, inquiry_id)
        select room_id, coalesce(stay_from, new.check_in), coalesce(stay_to, new.check_out), 'inquiry', new.id
        from inquiry_rooms where inquiry_id = new.id;
    elsif old.status = 'booked' then
      delete from availability_blocks where inquiry_id = new.id;
    end if;
  end if;
  return new;
end $$;

-- the guest's inquiry and a staff change of the selection both keep each room's own nights
create or replace function create_inquiry(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  insert into inquiries (ref_code, idempotency_key, check_in, check_out, adults, kids, promo_code,
                         request_text, price_version, total_pesos, quote, source, selection, contact)
  values (p->>'ref_code', p->>'idempotency_key', (p->>'check_in')::date, (p->>'check_out')::date,
          (p->>'adults')::int, coalesce(p->'kids', '[]'::jsonb), nullif(p->>'promo_code', ''),
          nullif(p->>'request_text', ''), (p->>'price_version')::bigint, (p->>'total_pesos')::int,
          p->'quote', nullif(p->>'source', ''), p->'selection', p->'contact')
  returning id into new_id;

  insert into inquiry_rooms (inquiry_id, room_id, adults, stay_from, stay_to)
  select new_id, r->>'room_id', (r->>'adults')::int, nullif(r->>'from', '')::date, nullif(r->>'to', '')::date
  from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (new_id, null, null, 'new', 'Inquiry sent by guest');
  return new_id;
end $$;

create or replace function update_inquiry_selection(p_id uuid, p jsonb, p_actor uuid, p_note text)
returns boolean language plpgsql security definer set search_path = public as $$
declare cur inquiries;
begin
  select * into cur from inquiries where id = p_id for update;
  if not found then return null; end if;
  if cur.status = 'booked' then raise exception 'booked' using errcode = 'P0001'; end if;

  update inquiries set
    check_in = (p->>'check_in')::date, check_out = (p->>'check_out')::date,
    adults = (p->>'adults')::int, kids = coalesce(p->'kids', '[]'::jsonb),
    price_version = (p->>'price_version')::bigint, total_pesos = (p->>'total_pesos')::int,
    quote = p->'quote', selection = p->'selection', updated_at = now()
  where id = p_id;

  delete from inquiry_rooms where inquiry_id = p_id;
  insert into inquiry_rooms (inquiry_id, room_id, adults, stay_from, stay_to)
  select p_id, r->>'room_id', (r->>'adults')::int, nullif(r->>'from', '')::date, nullif(r->>'to', '')::date
  from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (p_id, p_actor, cur.status, cur.status, left(p_note, 500));
  insert into audit_log (actor, action, target, detail)
  values (p_actor, 'inquiry.selection', p_id::text, jsonb_build_object('note', p_note, 'total', (p->>'total_pesos')::int));
  return true;
end $$;
