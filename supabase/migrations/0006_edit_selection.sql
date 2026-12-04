-- Staff can change what a guest picked (dates, rooms, guests) after talking with them.
-- The structured pick is kept in `selection`; older inquiries without it are rebuilt from the quote.
alter table inquiries add column selection jsonb;

create or replace function create_inquiry(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  insert into inquiries (ref_code, idempotency_key, check_in, check_out, adults, kids, promo_code,
                         request_text, price_version, total_pesos, quote, source, selection)
  values (p->>'ref_code', p->>'idempotency_key', (p->>'check_in')::date, (p->>'check_out')::date,
          (p->>'adults')::int, coalesce(p->'kids', '[]'::jsonb), nullif(p->>'promo_code', ''),
          nullif(p->>'request_text', ''), (p->>'price_version')::bigint, (p->>'total_pesos')::int,
          p->'quote', nullif(p->>'source', ''), p->'selection')
  returning id into new_id;

  insert into inquiry_rooms (inquiry_id, room_id, adults)
  select new_id, r->>'room_id', (r->>'adults')::int
  from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (new_id, null, null, 'new', 'Inquiry sent by guest');
  return new_id;
end $$;

-- One step, all or nothing: the inquiry, its rooms, the history line and the audit entry change together.
create function update_inquiry_selection(p_id uuid, p jsonb, p_actor uuid, p_note text)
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
  insert into inquiry_rooms (inquiry_id, room_id, adults)
  select p_id, r->>'room_id', (r->>'adults')::int from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (p_id, p_actor, cur.status, cur.status, left(p_note, 500));
  insert into audit_log (actor, action, target, detail)
  values (p_actor, 'inquiry.selection', p_id::text, jsonb_build_object('note', p_note, 'total', (p->>'total_pesos')::int));
  return true;
end $$;

revoke all on function update_inquiry_selection(uuid, jsonb, uuid, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function update_inquiry_selection(uuid, jsonb, uuid, text) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function update_inquiry_selection(uuid, jsonb, uuid, text) to service_role;
  end if;
end $$;
