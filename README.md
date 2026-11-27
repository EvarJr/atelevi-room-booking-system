# Atelevi Room Booking System

Guest booking page, admin and super admin dashboards for Atelevi Guest House.

- `apps/web`: the React app (guest site and staff dashboards). Currently a working prototype on sample data.
- `packages/domain`: pricing, availability and overlap rules. Plain TypeScript with no screen or database code, shared by the browser and the API.
- `supabase/migrations`: the database schema. `npm run test:db` runs it in a throwaway Postgres and checks the rules.
- `docs/`: the specification and runbooks.

## Commands

    npm install
    npm run dev        # start the app
    npm test           # domain tests
    npm run test:db    # database rules
    npm run typecheck
    npm run build

Every change goes on a branch and passes CI before merging to `main`. Never commit `.env` files or keys; copy `.env.example` instead.
