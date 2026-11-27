-- Functions the API calls with the service key. Each does its work in one transaction.
-- They are not callable by guests or by signed-in staff directly.

create function create_inquiry(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  insert into inquiries (ref_code, idempotency_key, check_in, check_out, adults, kids, promo_code,
                         request_text, price_version, total_pesos, quote, source)
  values (p->>'ref_code', p->>'idempotency_key', (p->>'check_in')::date, (p->>'check_out')::date,
          (p->>'adults')::int, coalesce(p->'kids', '[]'::jsonb), nullif(p->>'promo_code', ''),
          nullif(p->>'request_text', ''), (p->>'price_version')::bigint, (p->>'total_pesos')::int,
          p->'quote', nullif(p->>'source', ''))
  returning id into new_id;

  insert into inquiry_rooms (inquiry_id, room_id, adults)
  select new_id, r->>'room_id', (r->>'adults')::int
  from jsonb_array_elements(p->'rooms') r;

  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note)
  values (new_id, null, null, 'new', 'Inquiry sent by guest');
  return new_id;
end $$;

create function set_inquiry_status(p_id uuid, p_status inquiry_status, p_actor uuid, p_note text default null)
returns inquiries language plpgsql security definer set search_path = public as $$
declare old_status inquiry_status; result inquiries;
begin
  select status into old_status from inquiries where id = p_id for update;
  if not found then return null; end if;
  update inquiries set status = p_status where id = p_id returning * into result;  -- trigger handles the nights
  insert into inquiry_events (inquiry_id, actor, from_status, to_status, note) values (p_id, p_actor, old_status, p_status, p_note);
  insert into audit_log (actor, action, target, detail)
    values (p_actor, 'inquiry.status', p_id::text, jsonb_build_object('before', old_status, 'after', p_status, 'note', p_note));
  return result;
end $$;

create function count_visit(p_day date, p_path text) returns void
language sql security definer set search_path = public as $$
  insert into visit_daily (day, path, hits) values (p_day, left(p_path, 120), 1)
  on conflict (day, path, source) do update set hits = visit_daily.hits + 1 $$;

revoke all on function create_inquiry(jsonb) from public;
revoke all on function set_inquiry_status(uuid, inquiry_status, uuid, text) from public;
revoke all on function count_visit(date, text) from public;

-- On Supabase the anon and authenticated roles get execute rights by default; take them away.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function create_inquiry(jsonb) from anon, authenticated;
    revoke all on function set_inquiry_status(uuid, inquiry_status, uuid, text) from anon, authenticated;
    revoke all on function count_visit(date, text) from anon, authenticated;
  end if;
end $$;
