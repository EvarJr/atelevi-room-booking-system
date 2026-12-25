-- How full the database is, for the staff "Free space" card. Read-only numbers, only the server's service key may call it.
create or replace function db_usage() returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'bytes', pg_database_size(current_database()),
    'tables', coalesce((
      select jsonb_agg(t order by (t->>'bytes')::bigint desc) from (
        select jsonb_build_object('name', c.relname, 'bytes', pg_total_relation_size(c.oid), 'rows', greatest(c.reltuples, 0)::bigint) as t
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by pg_total_relation_size(c.oid) desc limit 12
      ) x), '[]'::jsonb)
  );
$$;
revoke all on function db_usage() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function db_usage() from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function db_usage() to service_role;
  end if;
end $$;
