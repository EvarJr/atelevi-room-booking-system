-- Guest activity also records where the guest came from (facebook, google, a link name...). Run this after 0022.
alter table guest_activity add column if not exists src text check (src is null or src ~ '^[a-z0-9][a-z0-9_-]{0,23}$');
