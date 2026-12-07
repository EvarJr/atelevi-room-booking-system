-- The optional Room booking form the guest can fill on the review page: lead guest name, phone and email.
-- Staff only. Never shown to other guests.
alter table inquiries add column contact jsonb;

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

  insert into inquiry_rooms (inquiry_id, room_id, adults)
  select new_id, r->>'room_id', (r->>'adults')::int
  from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (new_id, null, null, 'new', 'Inquiry sent by guest');
  return new_id;
end $$;
