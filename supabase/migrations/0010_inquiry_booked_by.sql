-- "Booked by": the admin who handles an inquiry. Only that admin (and super admins) can edit it; other admins can still view it.
alter table inquiries add column booked_by uuid references profiles(id) on delete set null;
create index if not exists inquiries_booked_by_idx on inquiries (booked_by) where booked_by is not null;
