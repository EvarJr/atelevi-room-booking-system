# Second spreadsheet (compare only)

For a spreadsheet laid out as a calendar: a page per month ("December 2026"), the days across the week, and each guest's name, pax and room written inside the day's box. The site **only reads** it. It never writes to it, never closes dates because of it, and the Google Calendar stays the place staff look at.

What it is used for:

- **Collisions.** If two different guests are in the same room on the same night, in any two of the three places (the site's Booked inquiries, the booking sheet, this second sheet), a red warning shows at the top of the staff dashboard and under Rooms > Availability sheet. It clears by itself a few minutes after the sheet or booking is fixed.
- **Differences.** A booking one place has and another does not, or with other dates. Only for months the other place has pages for. Not always a problem: a booking can simply not be written everywhere yet.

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
