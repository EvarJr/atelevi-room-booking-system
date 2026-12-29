-- Guest activity also records when a guest pressed Send and it did not go through, and why. Run this after 0020.
alter table guest_activity add column if not exists reason text check (reason in ('form', 'check-failed', 'check-slow', 'bot-check', 'network', 'price-changed', 'extras-changed', 'room-unavailable', 'slow-down', 'maintenance', 'invalid'));
alter table guest_activity drop constraint if exists guest_activity_kind_check;
alter table guest_activity add constraint guest_activity_kind_check check (kind in ('page', 'search', 'no_rooms', 'price', 'send_try', 'send_fail', 'room_view', 'room_pick', 'sent'));
