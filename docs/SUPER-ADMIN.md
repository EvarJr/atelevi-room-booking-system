# Super admin screens (live)

Super admins see these extra menu items after signing in. Everything saves to the database; admins never see them.

| Screen | What it does |
|---|---|
| Rooms | Room name, short line, bed, size, description, amenities, photos, shown or hidden |
| Pricing | Edit rates, seasons, promos, kids, minimum stay, charges as a **draft**. Guests see nothing until you press **Publish**. Every publish is a new version; Restore publishes an old version as a new one |
| Content | Hotel name, home page line, address, Messenger page, WhatsApp, logo, header picture, map, offer banner, which Explore sections show |
| People | Add and turn off admins and super admins |
| Change log | The latest 100 actions: who and what (the database keeps it and cannot edit it) |
| Maintenance | Guests see only a notice. Signed-in staff can still preview |

## One-time setup

Run `supabase/migrations/0005_site_images.sql` in the Supabase SQL Editor. It adds the table that holds uploaded pictures.
Nothing else to set up: pictures live in the database, are shrunk in the browser first (under about 650 KB each), and are served from `/api/img/<id>` with a one-year cache.

## How saving works

Content, room and maintenance changes save by themselves about a second after you stop typing. If a save fails you get a message saying which one; change it again to retry. Prices are different on purpose: your edits are kept as a draft and only go live when you publish.

## Adding a room

Rooms → **Add room**. Enter the name, how many it sleeps, extra persons (and their fee), one price per night, and how the room is written in your spreadsheet. The room starts **hidden**, so guests see nothing until you add photos and details and switch it to **Shown**. The nightly price goes live straight away; any other unpublished price edits stay in your draft. Refine prices per guest count in Pricing. To take a room off the site, switch it to Hidden (rooms are never deleted, so old inquiries stay readable).

## Deleting a room

Rooms → Edit → **Delete room** (at the bottom). It removes the room from the guest site, Pricing (live prices, the draft, seasonal prices and promos) and the spreadsheet link, and it is recorded in the change log. The room's row is kept, so old inquiries still show it. It cannot be undone, so to take a room off the site for a while, switch it to **Hidden** instead.
- It is refused while an open inquiry (New, Replied, Positive or Booked, with dates not yet past) includes the room. Move those to Lost or Cancelled, or change their room, then delete.
- The last room cannot be deleted.
- If the spreadsheet still lists the room, the Room check will flag it again as "no room in the system".

## Availability spreadsheet

Rooms → **Availability spreadsheet**. Your booking sheet decides which nights are taken:

1. Make a tab with the columns **Room**, **Check-in**, **Check-out** (one row per stay; other columns are ignored; keep guest names off this tab).
2. In Google Sheets: **File → Share → Publish to web**, choose that tab and **CSV**, copy the link.
3. Paste it into the card and press **Save and check now**.

The site re-reads the sheet every minute and replaces all sheet-based closed nights in one step, so guests never see a half-updated calendar. If Google can't be reached or the sheet is broken, the last good dates stay in use and the card shows the problem. Rows for a room the site doesn't know, or with a date it can't read, are skipped and listed on the card. Rooms are matched by name, id, or the name you set for that room. Overlapping rows for one room are merged. Past stays are ignored. Nights closed by a **Booked** inquiry stay closed too. The sheet is read-only for the site: the site never writes to it.

Needs migration `0007_sheet_sync.sql`, and the Worker's cron trigger (set in `wrangler.toml`, deployed with the build).

## Connect your booking calendar (dates down the side, rooms across, coloured cells)

The site can't read colours from a published link, so a small script inside your booking sheet turns the calendar into a plain list for the site. The script only reads; it never changes your sheet.

**If you do not own the calendar:** do not copy it (a copy goes stale). Make a new blank Google Sheet of your own, put the script there, and set `SOURCE_SHEET_ID` (below) to the calendar's id. The script then reads the original, live. You only need to be able to open the calendar.

1. Open the booking sheet (or your own blank sheet). **Extensions → Apps Script**. Delete the sample code and paste the whole of `docs/apps-script/availability-feed.gs`.
2. Near the top, replace `CHANGE-THIS-TO-A-LONG-RANDOM-TEXT` with a long random text of your own (this is the key; letters and numbers only, 30+ characters). Save. If the calendar is not yours, also paste the calendar's id between the quotes of `SOURCE_SHEET_ID` (the text between `/d/` and `/edit` in its address). These two are the only things you ever change in the script.
3. **Deploy → New deployment → type: Web app**. *Execute as:* **Me**. *Who has access:* **Anyone**. Deploy, approve the permissions, and copy the **Web app URL** (it ends in `/exec`).
4. Add the key to the end of it: `…/exec?key=YOUR-KEY`.
5. Check it first in a browser tab with `&debug=1` added at the end: it lists every block, date range and room name the script found, and how many stays. Fix anything odd before connecting.
6. Paste the full link (with `?key=…`) in Rooms → Availability spreadsheet, and press **Save and check now**.

How it reads the calendar (all of this is chosen on the site, in the card, with no code):
- A column of labels like `DEC. 1 … DEC. 31` is a month block. By default every tab with a year in its name (`2026`, `Jan-Apr 2027`) is read; **Tabs to read** picks tabs by name.
- The row above the first date holds the room names. The floor label above that (`2ND FLOOR`) is added, so two rooms called ROOM 5 on different floors stay separate. On the site they are written like `ROOM 5 (4TH FLOOR)`.
- **Colours that mean booked:** empty counts any colour (merged blocks too). List colour codes like `ff9900, ffff00` to count only those.
- **The last coloured row of a stay is:** the last night (default) or the day the guest leaves.
- **Writing in a cell with no colour also means booked:** off by default.
- After you change the script itself, deploy a **new version** (Deploy → Manage deployments → edit → New version) so the link keeps working.

## When a new month is filled in

Nothing to do. The script reads the calendar fresh every minute, so a month that staff add later (a new block of dates, or a new tab whose name has a year, like `May-Aug 2027`) starts closing dates within a minute. The card shows which months the calendar covers and warns about gaps (months nobody has filled in yet show as open to guests). If the new month has a room the system doesn't know, a notice appears at the top of Rooms, and **Create the missing rooms** adds it. A tab without a year in its name is only read if you list it under **Tabs to read**.

## Room names that change from month to month

Staff often write the same room a little differently each month (`ROOM 1`, `ROOM 1 (2nd floor)`, `B1(2-3pax) (2ND FLOOR(building 2))`). The site treats these as one room: a building note never matters, and a missing floor note is fine when only one room has that name. Two rooms that share a name (ROOM 5 on the 2nd and 4th floors) are kept apart, and a bare `room 5` is then flagged so you can say which one it is: type it in that room's box under "How each room is written in the sheet" (several spellings can be separated by a semicolon). Months that are already over are ignored and never ask for rooms. A day label that does not exist (like `SEP. 31`) is skipped.

## Linking a room to a room in the sheet

You do not have to create new rooms if rooms already exist on the site (for example the sample ones). Choose which sheet room each one is:
- **In the room's editor** (Rooms → Edit): *Room in your spreadsheet* lists the rooms found in the sheet. Pick one. It saves at once and re-checks the sheet. A sheet room already used by another room is greyed out.
- **In the Room check list**: each sheet room with no room in the system has an *It is one of my rooms…* list. Pick the room.
- **Spare rooms (parking spots)**: in the sheet card, *Spare rooms* lists names such as `Spare` (several allowed, separated by commas). A booking written under one of these names in the sheet is only parked: it is never shown to guests, never blocks any room and is never flagged as an unknown room. When you know its real room, change the name in the sheet. The card shows how many stays are parked.
- **In the card**: *Which room in the sheet each room is*. "Type a different name…" is there for a spelling the list does not show.

Pressing **Create the missing rooms** is only for sheet rooms that really are new.

## Room check

After every check, the card lists each room the sheet has, even rooms with no bookings, and shows which system room it matches:
- A sheet room with **no room in the system** is flagged. **Create the missing rooms** makes them all in one form: the name on the site, how many it sleeps, and a price per night (or one price for all). Each stays hidden until you switch it to Shown, and its sheet name is kept, so its dates connect straight away.
- A system room the **sheet never mentions** is flagged too, because its dates would never close. Set its sheet name in the boxes, or hide the room.

## Unsaved edits are kept

What you type in a form (the room editor, Add room, Create the missing rooms, hotel details, the map pin, the spreadsheet card, and the guest-selection editor on an inquiry) is kept in your browser tab until you save or press Cancel. If you click outside a pop-up, open another menu item, press the browser's back button or refresh, your edits come back, with a short "Restored your unsaved changes" note, and an editor that was open reopens. Cancel throws the draft away. Signing out wipes all drafts. They are stored only in that browser tab, never on the server, so closing the tab loses them (the browser warns you first if edits are unsaved).

## Copying a room

In **Rooms**, press **Copy** on a room (or **Copy room** inside its editor) and choose what you are making:

- **Identical rooms** adds real rooms set up exactly like this one (B2, B3...). Type their spreadsheet names, separated by commas or on separate lines, and they are all created, linked to those sheet names and joined to the group in one step. Guests still see one room, and the new rooms have no prices of their own. Only the main room can be copied. The identical rooms themselves have no Copy button, and a separate copy never takes the group along.
- **A separate room** is the one described below.

A separate copy has the same details, photos and prices, is **Hidden** from guests, and opens in the editor so you can change its name and whatever is different. It has no spreadsheet name yet: link it in the editor's Spreadsheet section (or Room check) before you switch it to Shown.

## Rooms that are set up the same way (B1, B2, B3...)

You do not need a separate listing for each identical room. Open the room guests should see, find **Identical rooms** and press **Add identical rooms**: type the other rooms' names as they are in the spreadsheet (for example B2, B3, B4) and press Add. Rooms you already made can still be ticked and saved as a group instead.

- Guests see one room, with its photos and prices.
- It shows as free while any of the identical rooms is free, and as booked only when all of them are.
- A booking goes to the first one that is free for the whole stay. Staff see which one (for example B3) in the inquiry.
- The identical rooms have no price of their own and stay hidden. Their sheet dates still close each one separately.
- To split them again, untick them. They become normal rooms with the same prices, still hidden until you show them.

## Home page highlights

The four short points under the search box (for example "7-minute walk to White Beach") are edited in **Content**, in the card **Home page highlights**. Each one has an icon (pick from the list), a bold line and a small line. You can move them up or down, remove one, add up to four, or press **Use the standard four** to go back to the originals. Press **Save highlights** and guests see the change straight away. With none left, the strip is hidden.

## Editing the Explore the hotel page

In **Content**, the card **Explore the hotel: the words** holds everything written on that guest page: the top title and button, Our story, the room features, the distances under the map, Eat nearby, Things to do, Good to know and House rules. Change any text, add, remove or move rows (up to 20 lines, 8 short lines), pick an icon for the short lines, then press **Save the page**. Guests see it at once. **Use the standard text** puts the original wording back. To hide a whole section, use the switches in the card above it. The map and address are in the Map and Hotel details cards.

## Facebook page link (the Messenger button)

In **Content**, **Hotel details**, paste your Facebook page address into **Facebook page link**: open your page in a browser and copy the address. A link like `https://www.facebook.com/yourpage`, an `m.me` link or just the page name all work. The site keeps the page name and shows the exact address guests will be sent to (`https://m.me/yourpage`); tap it to check it opens your page's chat. Every Open Messenger button on the guest site, including the one after an inquiry with the reference code, uses it.

## Admins without an email

When you add an admin, the email is optional. With an email, sign-in asks for the password and then a 6-digit code sent there. With no email, the username and password are enough, so use a strong password and share it privately. You can add or remove an admin's email later from People, then Edit. Super admins always need the Google email they sign in with.

## Language: Tagalog first, English second

The guest site opens in **Tagalog**. A small **TL | EN** switch in the top bar (and in the phone menu) changes it to English, and the site remembers each guest's choice on their phone. The pages, buttons, calendar, prices text and the Messenger message the guest sends all follow the language. Staff screens are always in English.

Texts you write in Content (room names, descriptions, highlights, Explore words, banner) stay exactly as you typed them. The standard texts that came with the site have a Tagalog version, so they show in Tagalog until you edit them. If you change one, your words show to everyone, in both languages. To have both Tagalog and English for your own text, write it as you want guests to read it, for example in Tagalog.

## Room booking form and quotation

On the review page the guest sees an optional **Room booking form**: lead guest name, CP# (mobile number) and email. The number of guests, the number of rooms and the arrival and return dates are filled in for them. Only staff see what the guest typed. If a guest leaves it empty, the inquiry works as before.

In an inquiry, staff see the guest's details at the top and a **Quotation to send**: a ready message with the reference, dates, each room with who sleeps in it and its price, offers, charges and the total, and the **ROOM BOOKING FORM** (LEAD GUEST NAME, CP#, EMAIL, NO OF PAX, ARRIVAL DATE, RETURN DATE, NO OF ROOMS) already filled in. Press **Copy quotation** and paste it in the guest's Messenger chat. You can edit the text first, untick **Include the booking form** to leave the form out, or press **Copy booking form only**.

This needs one new database step: run `supabase/migrations/0009_booking_form_contact.sql` in the Supabase SQL editor. Until then everything works, but the guest's form details are not saved (the quotation still has the blanks to complete).

## Closing dates (for example February to March)

In **Rooms**, under the spreadsheet card, the **Closed dates** card closes stretches of the calendar to new bookings, for all rooms.

1. Press **Close dates**, then set the **first night** and the **last night** (for February to March: 1 February to 31 March) and press **Save changes**.
2. Switch it to **Closed to guests**. Switch it off to open the dates again; it stays in the list for next time.

Guests see every room as unavailable on those nights and cannot choose them, and they can still check out the morning after the last night. Bookings that are already confirmed stay as they are, and staff can still add a stay by hand. Guests may see a change within a minute. Only super admins can change closed dates.

## Labels and categories (staff only)

Open a room and fill in **For staff only**: an **Admin label** (for example "Ground floor, left side") and a **Category** (for example Dorm, Private, Family). Guests never see either. In **Rooms**, rooms are then grouped by category with a count of how many are shown, you can filter by category, and a search box finds a room by name, label, category or spreadsheet name. Identical rooms sit in their own category if you give them one, otherwise in their main room's.

The admin label is also how rooms are named in **Pricing**: the room pickers, the extra persons table and the price test show the label first and the guest name beside it, grouped by category. In the Rooms list the label is the highlighted tag in front of the room's name.

## Photo placement

In a room's **Photos**, press the crop button on a photo to choose which part stays in view in the room cards. Click or drag on the picture to set the point, optionally zoom in, and check the card and thumbnail previews. **Save placement**, then **Save changes** on the room. The first photo (the cover) is the one the cards use. The full photo is always shown whole when a guest opens the room.

## What guests see when they book

After **Search rooms** a short loading screen with three dots in the logo colours shows while the rooms are checked. In **Book room**, guests can add more rooms, set how many adults and extra persons sleep in each, and **Continue** goes straight to Review and send.

### Identical rooms on the guest side
Guests see one card for a room and its identical rooms. When more than one of them is free for the guest's dates, the card says how many are free, and once the room is picked a **Rooms** counter lets the guest add one more of the same room (up to the number free). Each room gets its own guests, and the booking is saved against different real rooms, never the same one twice.

### Room order and badges
In **Rooms**, drag the handle at the left of a room (or focus it and press the up and down arrow keys) to change the order. Guests see the rooms in that order on the Rooms page, in search results and on the home page, and the first 3 shown rooms are the **favourites on the home page** (marked "On home page"). Dragging works inside a category when rooms are grouped.

To tag a room, open **Edit** and fill **Badge** (for example Popular choice, Best value, Family favourite, or your own words up to 24 characters). Guests see it on the room photo and in the room pop-up. Leave it empty for no badge. The home page no longer adds "Popular choice" by itself.

### Changing a guest's room (staff)
In an inquiry, **Edit selection** now has a room list on each room. It shows only the real rooms that are free for the dates in the editor (names only, with how many they sleep), including the identical rooms by their own name. Picking one swaps the room and keeps the guests, trimmed to what the new room takes. **Add a room** lists the same free rooms. If a room is taken on the new dates, it is flagged so it can be changed before saving.

### Phones and small screens
Every dashboard page and pop-up fits a phone (checked from 320 px wide): rooms, people, change log and the price tables show as cards with a label on each field, pop-up windows never run wider than the screen, and the bottom menu no longer covers the end of a page.

### Guest Messenger name
Open an inquiry and fill **Guest Messenger name** (the name on the guest's Messenger profile), then press **Save name**. Admins and super admins can do this. It shows under the reference in the Inquiries list, and you can search by it. Guests never see it, and it is not part of the Messenger message.

This needs the new database step once: run `supabase/migrations/0008_messenger_name.sql` in the Supabase SQL editor.

### Backup sheet
Every night at 3 AM a readable copy of your inquiries, rooms, prices and change log is written to a private Google Sheet. Super admins can press **Back up now** on the Maintenance page. Setup and what is copied: `docs/BACKUP.md`.

## Booked by tag (who handles an inquiry)

Every inquiry has a **Booked by** tag.

- An admin opens an inquiry and presses **Tag me**. From then on only that admin and the super admins can change it (status, notes, guest name, room selection). Every other admin can still open and read it and copy the quotation, but the controls are greyed out with a "View only" note.
- Marking an untagged inquiry **Booked** tags the person who did it automatically.
- An admin can remove their own tag. Admins cannot tag someone else.
- Super admins are never locked out. They can edit any inquiry and can tag or re-tag it to any active admin (or clear it) from the dropdown. Their own access is not affected by tags.
- The list shows the tagged admin's name under the reference.
- The server enforces all of this, not just the screen.

**One-time setup:** run `supabase/migrations/0010_inquiry_booked_by.sql` in the Supabase SQL editor. Until then the tag is simply not saved and nothing else changes.

## Home page "Good to know" questions

Content → the Explore card, last group **Home page: Good to know**. Edit the small line, the heading, and every question and answer; add, remove and reorder them (up to 12). The first question opens by default. The switch **Home page: Good to know** in the section switches hides the whole block. Press **Save the page** and guests see it at once. If you leave the standard questions untouched they are shown in Tagalog too; text you write yourself is shown exactly as typed.

## Choosing the real room (floor) and the check before Booked

Guests pick a room **type**. When that type has identical rooms (for example three twin rooms on different floors, set up under Rooms → identical rooms), the guest cannot know which one they get. Staff choose it:

- Open the inquiry. The **Which room is the guest getting?** card lists the real rooms of that type by name and floor. Rooms already taken for those dates are greyed out. Press **Confirm the room**. That exact room is the one blocked when the inquiry is Booked.
- It is **required**: an amber number on the Inquiries menu, a banner at the top of the inbox ("Show only these" filters to them), and a "Choose room" tag on each row show what is waiting. The system refuses Booked until the room is chosen, even if the screen is bypassed.
- Changing the dates or the room selection clears the choice, so it must be confirmed again.

**Before you book.** When you set the status to Booked, the system rechecks the inquiry and shows a checklist:

- Red (blocks Booked): room not chosen, check-in already passed, a chosen room already taken for those nights, the selection can no longer be priced.
- Amber (tick each one to confirm you checked it): the rate changed since the quote, headcount and kids, the guest's request, a promo code that gave no discount, the guest's Messenger name not noted, no phone or email from the booking form.

Save status unlocks once every red item is fixed and every amber item is ticked. No database step is needed for this.

## Quotation format

The **Quotation to send** box in an inquiry now writes the short style the team uses, ready to paste in Messenger:

```
2,800 x 2 nights for 4 pax + 2yo
500 x 2 nights  extra 1

6,600 Total

Dp 3,300 (50%)
```

Rate x nights for the pax in the room (adults plus extra persons, kids' ages after the +), a line for the extra-person fee, a line for any kid who pays, the total, and the down payment (50% of the total). With several rooms each room name heads its lines. Promo discounts and added charges appear above the total. You can still edit the text before copying, and "Include the booking form" adds the form under it. The down payment percentage is a single setting in the code (`DOWNPAYMENT_PERCENT`).

## Change log filters (AND, OR, XOR)

Change log → **Add a filter**. Each filter picks a field (Who, What, Target, Any text, When), "is" or "is not", and a value. Between two filters choose how they combine:

- **AND**: the row must meet both.
- **OR**: either one is enough.
- **XOR**: exactly one of the two, not both.

Filters are read from left to right, so "A OR B AND C" means "(A or B) and C". A plain-English line under the filters shows how it is being read, and the heading tells how many rows match. A filter with nothing picked yet is ignored. The log now loads the latest 500 actions so the filters have more to work with.

## The owners' screens on every device

The staff area now adapts to the screen:

- **Phone:** a bottom bar with the four main pages and **More** (the other pages, Preview as guest and Sign out). Windows such as an inquiry open as a full-width sheet with a fixed title. The inbox shows each inquiry as a small card. Filters and tabs scroll sideways instead of wrapping.
- **Tablet:** a slim icon rail on the left (hover or long-press an icon for its name).
- **Laptop and wide screens:** the full side menu, grouped as Work, The hotel and Team, with the page centred at a readable width.

Text in this area is a steady 16px base (the guest site keeps its own size). The styles live in `apps/web/src/staff-ui.css`, scoped to the staff area, so changing them never affects guests.

## The inbox and the inquiry window

**Inbox.** The top strip shows what needs you: new inquiries waiting for a reply (red when any have waited over 2 hours), inquiries that need a room chosen, and booked guests arriving in the next 3 days. Press a tile to filter the list to those. The status chips show how many are in each. Each row says when the guest arrives and how long a new inquiry has been waiting. The counts cover the latest 500 inquiries.

**Inquiry window.**
- A coloured line at the top says what to do next for this inquiry (reply, choose the room, wait for the guest, or it is booked and when they arrive).
- On a wide screen the left side is for acting (who handles it, which room, the status, history) and the right side is the booking itself (selection, price, quotation, guest form, notes). On a phone the actions come first.
- Status is a row of choices. Pick one, then press the button, which names what it will do ("Mark Replied"). Marking Booked shows the check first.
- **Previous / Next** arrows (or the left and right arrow keys, when you are not typing) move through the inquiries in the list, so you can clear the inbox without closing the window.

## Content and Rooms are now split into tabs

- **Content** has three tabs: *Hotel & contact* (name, address, Facebook/WhatsApp links with the Messenger preview, map), *Home page* (logo and header picture, offer banner, highlights, the "Good to know" questions with its show/hide switch) and *Explore page* (which sections show, and the words).
- **Rooms** has three tabs: *Rooms*, *Availability sheet* and *Closed dates*.
- The **room editor** has four tabs: *Details*, *Photos*, *Rooms & sheet* (capacity, spreadsheet link, identical rooms) and *Copy & delete*. The tab bar stays in view while you scroll.
- The last tab you used on Content and Rooms is remembered in this browser. Unsaved edits are kept when you switch tabs.

## Extra services (Transfer, Activities and more)

Guests can add services on the review page, under **Add to your stay**. You manage them in **Content → Services** (super admins only).

- Each **service** has a name, a short line, an optional picture, and what the guest fills in: a date (limited to their stay), a time, and one extra question such as "Flight or boat number". A service stays **Hidden** until you switch it to **Shown**.
- Each service has **options**, each with a fixed price: **per person**, **per trip, van or boat** (the guest chooses how many, up to the most you allow) or **one price for the whole group**.
- An option with **Package contents** (one per line) shows to guests as a package, so you can sell several activities for one price next to the single prices.
- Prices are always worked out on the server. Changing a price later never changes inquiries that were already sent.
- Nothing is checked for availability: staff confirm in the chat. The 50% down payment in the quotation covers the extra services too.
- Staff see the extras in each inquiry (price breakdown, the inbox total, and the quotation text). If staff change the guests of an inquiry, per-person extras follow the new head count.
- No database change is needed: the catalog is saved as a setting and the guest's extras are saved inside the inquiry.

### Transfer and Activity forms

- A **Transfer** option has a trip: Arrival, Departure or Round trip. Guests give the airport (picked from the list you type under the service), flight number, date and time of each trip, and who is travelling: adults, kids 4 to 5, kids below 3 and foreign ID holders.
- An **Activity** asks for the date, time and how many people join. A per-person price uses that number.
- The guest's name, phone and email come from the Room booking form on the same page. The hotel name is filled in for you.
- In each inquiry, staff see **Forms to send**: your Transfer form (Arrival, Departure and the ACTIVITY DETAILS by day) and your Activity form, already filled in. Edit them if needed, then press Copy form.

## Prices for every age (Transfer and Activities)

On any option, set **Price is** to **By age**. A table of age groups appears (Adults, Kids 4-5, Kids below 3 to start). For each group you can **edit** its name, from/to age and price (0 = free), **add** a group, or **delete** one. Groups cannot overlap; the Save button stays off until that is fixed.

Guests see one counter per group on the review page, starting from the people in their booking (a group can't have more people than the booking). The price, the chat message, the quotation and the staff forms list each group as sold, so later price changes never alter old inquiries.

### Transfer variants

A new Transfer service starts with nine variants, each priced per person for every age group: Caticlan, Port and Kalibo, each as Roundtrip, One way (Arrival) and One way (Departure), plus the three upgrades. The prices are samples, so set your own in Pricing before turning the service on. Press **Add option** (in Services) for any other variant (new transfer options start as "By age"), or **Add the standard variants and upgrades** on an existing Transfer to add them all.

### Group-size prices, charges and upgrades (Transfer)

- **Price per head by group size.** On an option priced "By age", press **Add a group size** under the age prices. Each row says "from N to M people" and gives a price for each age group. The guest's number of travellers picks the row; a size with no row uses the normal age prices. Rows cannot overlap.
- **Charges.** In the Transfer service, set the time a late arrival starts (7:00 PM), its charge (₱300) and the foreign ID charge per head (₱150). They are added automatically: the late charge when the arrival time is at or after that time, the foreign ID charge for each foreign ID holder the guest lists. A drop-off only has no late charge. Set a charge to 0 to turn it off. Each charge is shown to the guest, in the message and on the quotation.
- **Upgrade service.** Turn on **List under "Upgrade service"** on an option and guests see it under that heading, apart from the shared transfers. The standard upgrades are Private AC van (₱750 per way, per van, 1 to 10 people), Private boat (₱2,500, 1 to 50) and Speed boat (₱4,000, 1 to 25). **Fits how many people** sets how many vehicles are suggested. The prices are per way and per vehicle; the guest can add the same upgrade again for the return day. **Add the standard variants and upgrades** adds all twelve ready-made options to an existing Transfer.

## Where things are edited (menu layout)

- **Services** (side menu): the words, picture and options of Transfer and Activities. Names, notes, what the guest fills in, package contents, the "Upgrade service" switch, adding and removing options. No prices here.
- **Packages** (side menu): hotel packages (coming). No prices here.
- **Pricing** (side menu), three tabs: **Room rates** (as before), **Transfers & activities** (every price: per person, per age group, by group size, per unit, capacity, and the late arrival and foreign ID charges) and **Hotel packages** (price by length of stay, coming).
- **Content**: Hotel & contact, Home page and Explore page only.

Services and the Transfers & activities tab edit the same saved list, so a change made on one page shows on the other. Either page's Save button saves everything on it. A new option starts at ₱0: set its price in Pricing before showing the service.

## Google Calendar (Maintenance)

Booked rooms are copied to Google Calendar: one calendar per room plus **Atelevi · All rooms**, titled "Room · reference", with no guest names. It updates about every minute when a booking is made, changed or cancelled. Press **Update now** on the Maintenance page to refresh at once. Set it up with `docs/CALENDAR.md`.

## Room by room booking (stay in more than one room)

Off by default. Turn it on under **Rooms → Room by room**.

When it is on and **no room is free for a guest's whole stay**, the booking page offers a stay in more than one room: the guest picks a room for the first nights, the page then shows what is free from that day, and so on until check-out. A guest asking for several rooms picks each room's nights on its own. When any room is free for the whole stay, nothing changes for the guest.

- **Shortest stay in one room** (default 2 nights) is set on the same tab. The last room of a stay may be shorter.
- Staff see each room with its own nights in the inquiry. Marking it **Booked** closes each room only for its own nights, so the other nights stay open for other guests.
- The rooms of a room by room inquiry cannot be edited by staff. Ask the guest to send a new inquiry and cancel the old one.
- The Google Calendar shows one event per room, with that room's own dates.
- **One-time database step:** run `supabase/migrations/0011_split_stays.sql` in the Supabase SQL editor before turning this on. The switch tells you if it is missing.

## Write bookings into the spreadsheet

Off by default. Turn it on under **Rooms → the spreadsheet tab → Write bookings into the sheet**.

When staff mark an inquiry **Booked**, the site fills the room's cells in your booking sheet for those nights: the guest's name, pax and the reference code (for example `ERIKA MAE CABANDA 10 PAX · BQ-AB12`), in the booked colour, merged like your other bookings. If the inquiry is moved back out of Booked, the entry is taken out again.

- A cell that already has writing or a booked colour is **never changed**. The booking is listed on the card instead ("The sheet already has … on …").
- Only entries that carry a `BQ-` reference are ever removed. Your own writing is never touched.
- A month that is not set up in the sheet yet (no date rows) cannot be written. Add the month first.
- The Google Calendar shows such a booking once, not twice.
- It needs the newest `docs/apps-script/availability-feed.gs`, **published as a new version** (Deploy → Manage deployments → pencil → New version). The same link and secret are used.
- Phone, email and notes are never written to the sheet.
