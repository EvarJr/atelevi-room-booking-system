-- Security watch: what the site refused (too many requests, failed human checks, wrong staff passwords, oddly big or unknown requests),
-- counted once a minute. Counts, addresses and places only; nothing a guest typed. Rows are deleted after 30 days. Only the owners see it.

create table if not exists security_event (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  hotel_id  text not null default 'atelevi',
  kind      text not null check (kind in ('rate-limited', 'bot-check', 'sign-in-failed', 'denied', 'too-large', 'probe')),
  n         integer not null check (n between 1 and 100000000),
  ips       jsonb not null default '[]'::jsonb,
  paths     jsonb not null default '[]'::jsonb
);
create index if not exists security_event_hotel_at on security_event (hotel_id, at desc);
alter table security_event enable row level security;
-- no policy for signed-in users: only the site's server key (service role) reads or writes this table

notify pgrst, 'reload schema';

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, delete on security_event to service_role;
    grant usage, select on sequence security_event_id_seq to service_role;
  end if;
end $$;
