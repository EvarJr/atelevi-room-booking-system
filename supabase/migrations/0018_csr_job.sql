-- A new job: Customer representative (answers guests and quotes; sees inquiries and the calendar).
alter table profiles drop constraint if exists profiles_job_check;
alter table profiles add constraint profiles_job_check check (job is null or job in ('manager', 'front', 'csr', 'cashier', 'housekeeping', 'auditor'));
