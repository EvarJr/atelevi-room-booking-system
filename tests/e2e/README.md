Browser checks (Playwright). Build and preview the app on port 4173 first:

    npm run build && npx vite preview --port 4173 --root apps/web
    node tests/e2e/guest-admin-flow.cjs
    node tests/e2e/charges.cjs

They write screenshots to `shots/after/` (create it first). Not yet part of CI.
