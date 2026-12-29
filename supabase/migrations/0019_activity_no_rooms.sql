-- Guest activity can now also record a search that showed no free room (the dates guests wanted but could not book).
alter table guest_activity drop constraint if exists guest_activity_kind_check;
alter table guest_activity add constraint guest_activity_kind_check check (kind in ('page', 'search', 'no_rooms', 'room_view', 'room_pick', 'sent'));
