# Room check

The front desk looks at each room and writes what is really there. The site puts that **manual record** beside the **system record** (what the site and the sheets say). When they agree, it becomes the **final record**. When they do not, the site tells the staff, and one of the two must be corrected.

## On the site (phone or computer)

Open **Room check** in the menu (people with the Room check area: managers and front desk edit, auditors view; the super admin changes this in Roles).

- Pick the day (arrows; today and earlier days only).
- For each room press **It is the same as the system** (one tap), or **It is different** and say what is there: occupied (guest name, number of guests, check-in, check-out), vacant, or closed.
- When the two differ, the card turns red and says what differs (status, guest, guests, check-in, check-out). Press **Correct the manual record**, or correct the system record in the Planner. When they then agree, the final record is saved by itself ("after a correction").
- A red number on the menu item and a notice on the Dashboard show how many rooms do not match (last 14 days) and how many rooms nobody has checked today.
- Names are staff-only; guests never see them.

## The sheet (super admin, about 5 minutes)

A **new, separate** Google Sheet (not the booking sheets, not the staff board). The site only writes it; nobody types in it.

1. Create a **new, empty** Google Sheet in your own Drive, for example "Atelevi room check".
2. **Extensions → Apps Script**. Delete what is there and paste the whole of `docs/apps-script/room-check.gs`.
3. At the top change `SECRET` to a long random text of your own (20+ letters and numbers). Change nothing else. Save.
4. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**. Deploy, **Authorize access** (Advanced → Go to (project) (unsafe) → Allow).
5. Copy the Web app URL and add `?key=` and your SECRET at the end.
6. On the site: **Rooms → Availability sheet → Room check sheet**: paste the link, press **Save and update**.
7. Share the spreadsheet with staff as **Viewer**.

Keep the `?key=` part private; do not paste it in chat. Check the link by opening it with `&debug=1` at the end.

One tab per month ("ROOM CHECK DECEMBER 2026"). One row per room and day, with three groups of columns: **SYSTEM VERIFIED**, **MANUAL VERIFIED** (the basis) and **FINAL RECORD**. The look follows your transient check-in/check-out sheet: navy title bar, teal column headings with filter arrows, white centred rows. Only the Result cell is coloured: green when they match, red when they do not, yellow when the system changed after it was proofed, grey when not checked. The site sends changes every few minutes.

## If something looks wrong

| You see | It means |
|---|---|
| "The script refused the key" | the `?key=` in the link is not the SECRET in the script |
| "Google sent a web page" | the deployment is not set to **Anyone**, or the link is not the `/exec` one |
| The sheet is behind | it updates a few minutes after a check; press **Update now** on the card |
| You changed the script | Deploy → Manage deployments → pencil → Version: New version, then **Update now** |
