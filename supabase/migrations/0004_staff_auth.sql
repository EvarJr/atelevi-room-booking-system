-- Staff sign-in, v2.
--   Admins:       username + password (Supabase checks the password), then a 6-digit code sent to their email.
--   Super admins: Google sign-in; only emails saved here can get in.
-- After sign-in the server issues its own session (a random token, stored here as a hash), so the browser never holds a database key.

alter table profiles drop constraint if exists profiles_id_fkey;
alter table profiles alter column id set default gen_random_uuid();

alter table profiles
  add column auth_user_id         uuid unique,                          -- Supabase's user id, linked at creation (admins) or first Google sign-in (super admins)
  add column provider             text not null default 'password' check (provider in ('password', 'google')),
  add column must_change_password boolean not null default false,       -- true after a super admin sets or resets the password
  add column failed_attempts      int not null default 0,
  add column locked_until         timestamptz,
  add column last_sign_in         timestamptz;

alter table profiles drop constraint if exists profiles_two_factor_check;
alter table profiles drop column two_factor;
alter table profiles drop column phone;
alter table profiles add constraint profiles_email_required check (email is not null and email = lower(email) and position('@' in email) > 1);
alter table profiles add constraint profiles_role_provider check ((role = 'super' and provider = 'google') or (role = 'admin' and provider = 'password'));
create unique index profiles_email_lower on profiles (lower(email));

-- the row-level-security helpers now match on the Supabase user id
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where auth_user_id = auth.uid() and active) $$;
create or replace function is_super() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where auth_user_id = auth.uid() and active and role = 'super') $$;

create table staff_sessions (
  token_hash text primary key,                                          -- SHA-256 of the cookie value; the cookie itself is never stored
  profile_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,                                      -- hard stop, even if the person stays active
  last_seen  timestamptz not null default now(),                        -- idle timeout is checked against this
  ip         text,
  user_agent text
);
create index on staff_sessions (profile_id);

create table staff_challenges (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  code_hash  text not null,                                             -- never the code itself
  attempts   int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on staff_challenges (profile_id);

-- Only the server key touches these. No policies means no one else can read them.
alter table staff_sessions   enable row level security;
alter table staff_challenges enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on staff_sessions, staff_challenges to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on staff_sessions, staff_challenges from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on staff_sessions, staff_challenges from authenticated;
  end if;
end $$;
