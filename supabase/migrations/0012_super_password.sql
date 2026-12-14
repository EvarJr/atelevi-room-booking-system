-- A super admin may sign in with a username and password (no email needed), like an admin, instead of with Google.
-- Run this once in the Supabase SQL editor. It only loosens a rule: nothing already saved changes.
alter table profiles drop constraint if exists profiles_role_provider;
alter table profiles add constraint profiles_role_provider check (role in ('admin', 'super') and provider in ('password', 'google'));
