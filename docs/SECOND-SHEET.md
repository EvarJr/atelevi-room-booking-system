# Second spreadsheet

For a spreadsheet laid out as a calendar: a page per month ("December 2026"), the days across the week, and each guest's name, pax and room written inside the day's box. The site **only reads** it and never writes to it. Its stays are merged with the site's bookings and the booking sheet, and the Google Calendar is where staff look at the result.

## One merged picture

Three places hold bookings: the **site** (Booked inquiries), the **booking sheet** and this **second sheet**. They are merged:

- **Google Calendar.** One event per booking in *Atelevi · All rooms*, the room calendars and the *Check-ins & check-outs* lists. A booking written in more than one place is shown once (the site's entry wins, then the booking sheet's). A guest only the second sheet has still gets an event and appears in the check-in and check-out lists.
- **Collisions.** Different guests in one room on the same night are marked on **both** events (title starts with ⚠ COLLISION, and the description says who else is in the room) and on the check-in and check-out list. The dashboard shows the same warning, so staff can open the room's calendar and see which rooms.
- **What guests can book.** The site closes nights for guests from its own Booked inquiries and the booking sheet. The second sheet closes dates too only when you set **Close these dates for guests on the site** to Yes on its card (off by default: switch it on once you have checked its stays look right). The Google Calendar is the display of this merged list. It is never read back, because the calendar is made from these same sources, so reading it back would only repeat them.

What it is used for:

- **Collisions.** If two different guests are in the same room on the same night, in any two of the three places (the site's Booked inquiries, the booking sheet, this second sheet), a red warning shows at the top of the staff dashboard and under Rooms > Availability sheet. It clears by itself a few minutes after the sheet or booking is fixed.
- **Differences.** A booking one place has and another does not, or with other dates. Only for months the other place has pages for. Not always a problem: a booking can simply not be written everywhere yet.

## How current it stays

Nobody has to press anything. Once a minute the site reads the booking sheet and this second sheet, merges them with its own bookings, looks for collisions, and updates the Google Calendar. Edits show up about one to two minutes after they are made. The one slower link is the **mirror**: Google refreshes `IMPORTRANGE` copies by itself, usually within a few minutes, and nothing on our side can speed that up. Reading the original sheet directly (no mirror) would make this part faster too.

## Connect it (super admin)

The sheet can stay private: the script runs as **your own Google account**.

1. Open the second spreadsheet signed in with the Google account that can open it. **Extensions > Apps Script**.
2. Delete the sample code and paste all of `docs/apps-script/month-grid-feed.gs`. Change `SECRET` on the first lines to a long random text of your own.
3. **Deploy > New deployment > Web app**. Execute as **Me**. Who has access **Anyone**. Deploy, allow the permissions (it asks to see your spreadsheets), copy the web app URL.
4. Add `?key=YOUR-SECRET` to the end of the URL (the same text as `SECRET`).
5. In the dashboard: **Rooms > Availability sheet > Second spreadsheet**. Paste the link, choose whether the last day written in the boxes is the **check-out day** or the guest's **last night**, press **Save and read**.
6. Check the link works by opening it in a browser with `&debug=1` at the end: it shows the script version, the months it found and a sample day.

Anyone with the link and key could read the sheet's text, so keep the link private, like the booking sheet link.

## How rooms are matched

The reader looks at each guest in a box: name line(s), a pax line (like `4 PAX`), and a room line (`ROOM 1`, `RM 2`, `ROOM 1 & 2`, `B2`). It matches the room text to your rooms by their name, the names written for them in the booking sheet link, or a short form that fits only one room (`B2` for "Standard Single B2(2-3pax) (2ND FLOOR)").

Anything it cannot match is listed on the card ("ways of writing a room not matched yet"). Pick the room for each, or **Not a room** for things like ALL IN. Until then those stays are left out of the comparison.

A guest written on following days in the same room is one stay.

## If something looks wrong

- *the script refused the key*: the key in the link is not the `SECRET` in the script.
- *This is not the month-grid script*: the link is the other (availability) script.
- *Read, but 0 days*: open the link with `&debug=1`. If `months` is empty the page titles were not found: each month needs a cell with just the month and year, like `December 2026`, above a row of day numbers.
- Every stay is a day too long or too short: change "The last day a guest is written in the boxes is".

## Keeping the mirror up to date by itself

If the second sheet is a **mirror** (a separate spreadsheet whose tabs hold `IMPORTRANGE` copies of the original), `docs/apps-script/mirror-setup.gs` builds and repairs those tabs on a timer, so nobody runs anything by hand.

1. In the mirror spreadsheet's Apps Script, paste `mirror-setup.gs` **below** the rest of `month-grid-feed.gs`. Check `SOURCE_ID` and `FIRST` at the top.
2. Pick `setupMirror` and press **Run** once. Allow the permissions. This also starts the hourly timer.
3. Deploy a **new version** of the web app (the feed script changed a little: its `?debug=1` page now shows what the timer did last).

Every hour it makes missing month tabs (up to 12 months ahead), fixes a formula that points at the wrong range, and **clears and rebuilds** any tab that holds a typed or pasted copy or shows an error. The original is never changed. Set `REPAIR` to `false` to only report such tabs instead. `removeMirrorTimer` stops it.
