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
