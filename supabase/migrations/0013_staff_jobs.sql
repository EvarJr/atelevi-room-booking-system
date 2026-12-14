-- Each admin gets a job (manager, front desk, cashier, housekeeping, auditor) that decides which parts of the site they may use.
-- Run this once in the Supabase SQL editor. Nothing already saved changes: admins with no job are treated as Front desk.
alter table profiles add column if not exists job text;
alter table profiles drop constraint if exists profiles_job_check;
alter table profiles add constraint profiles_job_check check (job is null or job in ('manager', 'front', 'cashier', 'housekeeping', 'auditor'));
