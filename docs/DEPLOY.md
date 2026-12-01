# Setting up the live copy

Do these once. Nothing here goes into the repository: keys live only in Supabase and Cloudflare.

## 1. Supabase (database and sign-in)
1. Create a free project at supabase.com. Region: Southeast Asia (Singapore). Save the database password in a password manager.
2. In the SQL Editor, paste and run `supabase/migrations/0001_init.sql`, then `0002_api_functions.sql`, then `supabase/seed.sql`.
3. Project Settings, API: copy the Project URL and the `service_role` key (secret, server only).
4. Authentication: turn on email sign-in and multi-factor. Turn off public sign-ups.
5. Create the two super admin accounts (Authentication, Users, Add user), then insert their rows in `profiles` with role `super`. Each person adds their own email and phone and 2FA when first signing in.
6. Turn on two-step verification on your own Supabase, GitHub and Cloudflare accounts.

## 2. Cloudflare (site and API, as one Worker)
1. Create a free Cloudflare account, then Compute, Workers & Pages, Create application, From Git repository, Connect GitHub. Allow only this repository.
2. Project name `atelevi-room-booking-system`. Build command `npm run build`. Leave the deploy command `npx wrangler deploy`. The site folder and the API entry are already set in `wrangler.toml`.
3. After the first deploy, open the Worker, Settings, Variables and Secrets, and add as secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `TURNSTILE_SECRET`.
4. Turnstile: create a widget for the site and copy the site key and secret.
5. Each pull request gets its own preview link. Merging to `main` publishes the live site.

## 3. Before the public link goes on Facebook
Restore drill, load test, device checks and the security review from the specification.
