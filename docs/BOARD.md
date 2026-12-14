# Staff board

A spreadsheet the site writes for the staff. It shows every booking from the site, the booking sheet and the second sheet in one place, drawn like your booking sheet: **dates down the side, rooms across the top, one tab per month**.

The whole board uses the website's colours: deep ocean teal headings, a sun-yellow line under them, sand and yellow for bookings, clear red for collisions, and the Plus Jakarta Sans font.

Besides the month grids it has three **table tabs** at the front:

- **TODAY**: rooms to clean (the ones with a new guest arriving today first, marked URGENT), guests arriving today and whether their room is ready, who is staying on, and which rooms are empty tonight.
- **ALL BOOKINGS**: one row per stay (room, guest, pax, check-in, check-out, nights, source, reference, status, collision), in date order, with filter arrows on every column. Rows use the Atelevi colours: blue for arriving today, yellow for staying, sand for finished, red for a collision.
- **COLLISIONS**: only the stays that collide, with what they collide with. It says "No collisions." when there are none.

The month tabs:

- A booked room is coloured yellow (the sun of the logo) and holds the guest details (name, pax, reference).
- The nights of one stay are **merged into one cell**. The last coloured night is the night before the guest leaves, so the check-out day is free for the next guest.
- A room with two different guests on the same night turns **red**, and the cell has a **note** saying what collides (point at the cell). The second guest gets an extra column next to that room, headed "(also booked)", so nothing is drawn over another booking.
- A stay that crosses a month is cut at the month and says "continues" / "from".
- Each tab says when it was last changed.
- It follows every change within about a minute (new inquiry marked Booked, a change in either sheet).
- Past months are never touched again, so they stay as the history of what was booked. Tabs for the next 12 months are kept up to date.
- Nobody types in it: whatever is typed in a month tab is replaced when that month changes. The site never reads it back.

The site only ever talks to this one script. It never sees your Google password.

## Set up (about 5 minutes, signed in with your own Gmail)

1. Create a **new, empty** Google Sheet in your own Google Drive. Name it, for example, "Atelevi staff board".
2. In it, open **Extensions → Apps Script**. Delete what is there and paste the whole of `docs/apps-script/board-sync.gs`.
3. At the top, change `SECRET` to a long random text of your own (20+ letters and numbers). Change nothing else. Save.
4. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy, then **Authorize access**.
   - Google may say "hasn't verified this app". That is normal for your own script: **Advanced → Go to (project) (unsafe) → Allow**. Use the Google account that owns the sheet.
5. Copy the **Web app URL** and add `?key=` and your SECRET at the end, for example  
   `https://script.google.com/macros/s/AKfy…/exec?key=YOUR-SECRET`
6. On the site: **Rooms → Availability sheet → Staff board** (super admin): paste the link and press **Save and update**.
7. Open the board spreadsheet. The first run draws 12 month tabs and can take a few minutes; the card says how many are still to come.
8. Share the spreadsheet with the staff as **Viewer** (not Editor).

Check the link first by opening it in a browser with `&debug=1` at the end: you should see `{"ok":true,"board":true,...}` and the tab names.

## If something looks wrong

| You see | It means |
|---|---|
| "The script refused the key" | the `?key=` in the link is not the SECRET in the script |
| "Google sent a web page" | the deployment is not set to **Anyone**, or the link is not the `/exec` one |
| A tab is missing | its month is more than 12 months ahead, or it is still being drawn (see the card) |
| A booking is missing | it is not on the Google Calendar either: check the matching in Rooms, Availability sheet |
| Red cells | two guests are in one room on the same night. Fix it in the sheet or on the site; the board follows |
| You changed the script | deploy a **new version** (Deploy → Manage deployments → pencil → Version: New version) and press **Update now** |

If you reuse the same SECRET after changing it in the script, update the link on the site too.

## Collisions: where to move a guest

Every collision note ends with a "To fix:" line. It lists the other rooms that are empty for the whole stay (same kind of room first, rooms too small for the guests left out). When no room is free for the whole stay, it lists rooms free for just the clashing nights, and says so when nothing is free. The COLLISIONS tab shows it in its own "Suggested fix" column, and the same line is in the cell note and the Google Calendar event.

## After a new script version

Each tab remembers a fingerprint of what it last drew, and the script's version is part of it. Pasting a new version and pressing **Update now** therefore redraws every tab with the new colors or layout (a year of tabs can take a few minutes; the card says how many are left).

## Moving a stay to another room

On the staff website (Rooms → Availability sheet) every collision has a **Move** choice for each of the two stays, listing the rooms empty for all of that stay's nights. The site keeps the move and lays it over the sheets (the sheets are never edited by the site): the board, the Google Calendar and the collision check show the stay in the new room, marked "↪ moved from ...". The **Room moves** card lists moves waiting and a history. A move finishes by itself when the sheet shows the stay in the new room, and is dropped when the stay is no longer listed. **Move back** undoes it.

## Moving a stay from the board sheet (MOVE A STAY tab)

1. On the site: Rooms, Availability sheet, Staff board, **Editing in the sheet**, **Switch on editing in the sheet**. Copy the key it shows.
2. In the board sheet's Apps Script, replace the code with the newest `board-sync.gs` (keep your `SECRET`), and set `EDIT_KEY` to the copied key (`SITE_URL` is already `https://atelevi.com`).
3. Choose the function `setupEditing` in the toolbar and press **Run** once. Google asks you to allow the script to connect to an external service: allow it. This installs the "when someone edits" trigger.
4. Deploy, Manage deployments, pencil, **New version**, Deploy. Press **Update now** on the site. The new tab **MOVE A STAY** appears next to COLLISIONS.
5. Share the board sheet with staff as **Editor**. On that tab only the yellow "Move to" column can be typed in; the other tabs are redrawn by the site anyway.

A staff member picks a room in the yellow cell of a stay. The site checks the room is free for every night, moves the stay on the board, calendar and collision check, and the answer appears in the Result column (green check or the reason it was refused). Stays in a collision are listed first. The move is recorded in Room moves on the site with the staff member's email. The sheets themselves are not edited by the site, so change the room there too; the move finishes by itself when the sheet shows the new room.

If editing stops working: the Result column says why (wrong key, editing switched off on the site, or the room was taken). A new key on the site needs the same new key in `EDIT_KEY`.

## Editing in the month tabs

With editing switched on (see above), staff can type straight into the month tabs. One cell at a time:

| In the sheet | What the site does |
| --- | --- |
| Type in an **empty cell** | Adds a stay in that room from that day. One night unless you write `> 3` after the details for three nights (or paste a block of cells: the number of rows is the number of nights). Refused if the room has a guest in those nights. |
| Change the words of a **booked cell** | The stay shows the new words. Add `> 2` to change the check-out to two nights after check-in. |
| **Clear** a booked cell | The stay is removed from the board, the calendar and the collision check. A booking from the site or a sheet is not cancelled there. |
| **Cut** a stay and paste it in another room's column | Read as a room move (either order of cut and paste works). |

Every change is saved in **Room moves and board edits** on the site with who and when, can be undone there, and is laid over the sheets without editing them. If the site refuses an edit, the cell goes back to what it was and a message says why. A change retires itself when the sheet it was laid over stops listing that stay. After a script update, redeploy a new version and press Update now; editing needs the same `EDIT_KEY` and `setupEditing` steps as the MOVE A STAY tab.

## The board decides what guests can book

Changes staff make on the board (a stay moved to another room, added, shortened or removed, from the MOVE A STAY tab, the month tabs or the Move buttons on the site) are laid over the database before the site works out which rooms are free. So a room the board shows empty is open to guests, and a room it shows taken is closed, for the guest search, the guest's inquiry, and the staff checks when marking Booked or choosing a room. The change is live the moment staff make it. A night stays closed if any other stay on the board still holds it. Stays nobody has changed behave as before (site Booked inquiries and the booking sheet close dates; the second sheet only when "Close these dates for guests" is on). Undo or "Move back" on the site gives the original picture back.
