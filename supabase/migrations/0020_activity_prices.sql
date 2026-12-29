-- Guest activity also records the price a guest saw (the cheapest room on the results page, their total on the review page),
-- so the team can see whether guests who did not send an inquiry were put off by the price. Run this after 0019.
alter table guest_activity add column if not exists total integer check (total between 0 and 100000000);
alter table guest_activity drop constraint if exists guest_activity_kind_check;
alter table guest_activity add constraint guest_activity_kind_check check (kind in ('page', 'search', 'no_rooms', 'price', 'room_view', 'room_pick', 'sent'));
