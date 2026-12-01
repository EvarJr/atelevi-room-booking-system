-- Explicit access, for projects that turn OFF "Grant API access to new tables automatically".
-- Guests (anon) get nothing. The server key (service_role) is the only one that reads and writes through the API.
-- Signed-in staff (authenticated) may only read what their row-level policies allow; reads in the dashboards use these.

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant all on all tables in schema public to service_role;
    grant all on all sequences in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant usage on schema public to authenticated;
    grant select on all tables in schema public to authenticated;
    grant execute on function is_staff(), is_super() to authenticated;
    -- the only writes staff make directly are covered by policies (inquiry status, events, audit)
    grant update on inquiries to authenticated;
    grant insert on inquiry_events, audit_log to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
    revoke all on all functions in schema public from anon;
  end if;
end $$;
