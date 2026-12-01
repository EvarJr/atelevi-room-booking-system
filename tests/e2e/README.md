Browser checks (Playwright). Build and preview the app on port 4173 first:

    npm run build && npx vite preview --port 4173 --root apps/web
    node tests/e2e/guest-admin-flow.cjs
    node tests/e2e/charges.cjs

They write screenshots to `shots/after/` (create it first). Not yet part of CI.

## Two builds

- Demo (sample data, staff screens): `VITE_DEMO=1 npm run build`, then `npm run preview -w apps/web` (port 4173) and run the `.cjs` tests.
- Live guest flow (real API handler, in-memory database): `npm run build`, `npx tsx tests/e2e/live-server.ts`, then `python3 tests/e2e/live-flow.py` (port 4180).

Staff sign-in (same live server, restart it first because it keeps accounts in memory): `python3 tests/e2e/staff-flow.py`.
