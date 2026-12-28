# Google Calendar for booked rooms

Every room that is **Booked** in the system appears in Google Calendar, and the calendars update by themselves (within a minute) when a booking is made, moved, given another room, or cancelled.

- One calendar per room, named like staff call the room: **name in the sheet · admin label · room name · floor** (for example *Atelevi · ROOM 1 (2ND FLOOR) · Rm 1 · Twin Room*). The admin label is set in Rooms, the floor is the room's Floor note, and the sheet name is the one the room is linked to in the spreadsheet tab. Anything that repeats is said once, and empty parts are left out. Change them in Rooms and the calendars rename on the next update; the same name is used in the event titles.
- One calendar with everything: **Atelevi · All rooms**.
- One calendar for the daily work: **Atelevi · Check-ins & check-outs**. Each day has up to two events: **Check-out (3) · Room 1, Room 3, Room 5** (rooms for housekeeping to clean) and **Check-in (2) · Room 2, Room 4** (guests the front office prepares for). Open an event for the list with guest, pax and reference. It shows only the day a guest arrives or leaves, not the days in between. A room left and filled again the same day is marked "clean first". Check-outs are marked 🔴 and check-ins 🔵 in the title, so everyone sees the difference. (Google shows an event's own colour only to the account that owns the calendar, not to people it is shared with, so the colour is also written in the title.) Share this one with housekeeping and the front office.
- Each stay is an all-day event titled **Room · reference** (for example *Twin Room · BQ-AB12*), from check-in to the morning of check-out. The check-out day stays free, like on the guest calendar.
- **Events read like the booking sheet:** `ERIKA MAE CABANDA · 10 PAX · Twin & Family`. The details of the event also list the pax split, the rooms, the dates and the reference code. The lead guest is the name from the Room booking form, or the Messenger name staff wrote on the inquiry; with neither, the title has the room, pax and reference code. Phone, email and notes are never sent. Share the calendars only with staff.
- It is one way: the system writes to the calendars, it never reads them. Events you add yourself are never touched or removed. To block a room, keep using the staff sheet or Closed dates.

## Setup (about 10 minutes, free)
1. Sign in to the Google account that should **own** the calendars (a shared hotel account is best, not a personal one).
2. Go to script.google.com, **New project**. Name it **Atelevi calendar**. Delete the sample code and paste all of `docs/apps-script/calendar-sync.gs`.
3. **Project Settings**: set the time zone to **(GMT+08:00) Asia/Manila**.
4. **Project Settings > Script properties > Add script property**: name `CALENDAR_SECRET`, value a long random text (20 or more characters). Keep a copy.
5. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Press Deploy, allow the permissions Google asks for (it asks to manage your calendars), and copy the web app URL.
6. In Cloudflare (Worker > Settings > Variables and Secrets, type **Secret**) add `CALENDAR_SCRIPT_URL` (that URL) and `CALENDAR_SCRIPT_SECRET` (the same value as `CALENDAR_SECRET`).
7. In the dashboard open **Maintenance > Google Calendar > Update now**. The calendars are created in your Google account (look under "My calendars" in Google Calendar) and your booked rooms appear.
8. **Share the calendars with your staff:** in Google Calendar, next to each Atelevi calendar choose **Settings and sharing > Share with specific people**. Sharing only **Atelevi · All rooms** is enough for most staff.

If you change the script later, use **Deploy > Manage deployments > Edit > New version** so the web app link stays the same.

## Good to know
- A first run with many bookings finishes over a few minutes. The card says so.
- If someone deletes a system event by hand, it does not come back by itself (the site only sends what changed, to save Google's daily limit). To bring it back, open the Calendar card, press **Update now** while the booking is changed once, or ask a developer for a full compare (`/api/admin/calendar/run?full=1`; it uses many calendar calls, so do it rarely). Deleting it does not cancel the booking: change the booking status in Inquiries.
- Renaming a room renames its calendar. A deleted room's calendar is left in your Google account for you to delete.
- Google limits how many events a script can create each day (thousands), far more than a guest house needs.

## If something goes wrong
The card shows the reason under "did not finish":
- *wrong secret*: the two secrets differ. Make `CALENDAR_SECRET` and `CALENDAR_SCRIPT_SECRET` the same.
- *script error*: open **Executions** in Apps Script to see why.
- *the calendar script did not accept it (302 / 401 / 403)*: the web app is not set to **Anyone**, or the URL is the old one after a new deployment.
The calendars keep their last good state. The site sends only what changed, and nothing at all when nothing changed, so Google's daily limit on calendar calls lasts. An update that does not finish is tried again with more time each try (30 s, 1 min, 2 min, up to 4 min) until it succeeds, and what it already did is kept. If Google's daily limit ("Service invoked too many times for one day") is reached, the site waits an hour and tries again, instead of every minute. Use the new `calendar-sync.gs` (version 2) for this; the old script still works but sends everything each time.


## What goes on the calendars

- Every inquiry marked **Booked**, titled with the room and the reference code.
- Every stay kept in the **booking sheet** (the one the site reads), one event per family and room, titled with what is written in the sheet cells, like `ERIKA MAE CABANDA 10 PAX RM 1& 2 · Twin Room`. This needs the newest `docs/apps-script/availability-feed.gs` (it reads the cell text). Two families back to back in one room stay two events. A stay with nothing written in its cells is titled "Room · Sheet". It follows the sheet: a stay you take out of the sheet leaves the calendar on the next update.
- Past stays are left out. Phone, email and notes are never sent.

## Merged with the booking sheet and the second spreadsheet

The calendars show the site's bookings, the stays from the booking sheet and the stays from the second spreadsheet (docs/SECOND-SHEET.md) together. A booking written in more than one place is one event. If two different guests are in one room on the same night, both events start with **⚠ COLLISION** and say who else is there, and the check-in or check-out list marks the room too.
