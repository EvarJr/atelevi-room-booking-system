-- Staff can note the guest's Messenger name on an inquiry, to remember who it is. Never shown to guests.
alter table inquiries add column messenger_name text check (messenger_name is null or char_length(messenger_name) <= 80);
