# Boracay booking prototype: what is real and what is not

Run it: `npm install`, then `npm run dev` (or `npm run build` and upload the `dist` folder).
Before every demo: sign in as Super admin, open System, press Reset demo data.

## Connected and real (same numbers everywhere)
- One pricing engine (`src/domain/pricing.ts`) and one availability engine (`src/domain/availability.ts`).
  Both pass the original test suite (39 pricing checks, 27,625 random stays cross-checked, ~150,000 availability checks).
- Guest rooms list, tray, review page, Messenger message, admin inbox and "Test a price" all call the same engine.
- Money is whole pesos. Percentages are rounded once, half up.
- Staff edits in Pricing become a draft. "Publish prices" makes a new version. Guests see it at once.
  Each inquiry keeps the price version the guest saw.
- Marking an inquiry Booked closes those rooms and nights on the guest page. Positive inquiry keeps them open.
- Overlap warning: same room and at least one shared night, ignoring Lost inquiries.
- Maintenance mode: guests see only a notice. Signed-in staff can preview the guest site.
- Every status change, price publish, room edit, content change and account change is written to the audit log.

## Simulated in this prototype (needs the real build)
- Data lives in this browser (localStorage). Open the guest page and the admin in two tabs of the same browser to see them stay in sync.
- Sign-in is a demo (password "demo"). No real security yet.
- The staff Google Sheet sync is simulated (the sheet colours are sample data).
- Messenger opens only after you paste your Facebook page link in Content.
- Photos added in Rooms stay in this browser only. The room photos shown are sample stock photos.
- Visit counters and the 14-day charts are sample data.
- Alerts, Facebook login, and "Add a room" are not built yet.
- Privacy policy and sample copy are placeholders and need review.
