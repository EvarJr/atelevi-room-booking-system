# Staff sign-in setup

Admins sign in with a username and a password. A 6-digit email code is added automatically once the mailer (step 2) is set up; until then it is off. Super admins sign in with Google, and only emails saved in the system get in.

## 1. Database
Run `supabase/migrations/0004_staff_auth.sql` in the Supabase SQL editor.

## 2. Email codes (Google Apps Script, free)
1. Go to script.google.com, create a project, paste `scripts/apps-script/mailer.gs`.
2. Project Settings > Script properties: add `MAIL_SECRET` with a long random value.
3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
4. In Cloudflare (Settings > Variables and Secrets, runtime, type Secret) add `MAIL_SCRIPT_URL` (that URL) and `MAIL_SCRIPT_SECRET` (the same value as `MAIL_SECRET`).

## 3. Google sign-in for super admins
1. Google Cloud Console > APIs & Services > Credentials > Create OAuth client ID (Web). Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
2. Supabase > Authentication > Providers > Google: paste the client ID and secret, enable.
3. Supabase > Authentication > URL Configuration: add `https://<your-site>/auth/callback` to Redirect URLs.
4. Supabase > Authentication > Sign In / Providers: turn off "Allow new users to sign up" (the system creates admin accounts itself; Google users are still checked against the saved emails).

## 4. First super admin
Run once in the SQL editor, with your own details:
```sql
insert into profiles (username, display_name, email, role, provider, active, must_change_password)
values ('owner', 'Your Name', 'you@gmail.com', 'super', 'google', true, false);
```
Then open `https://<your-site>/#/login` and choose Continue with Google.

## 5. Adding people
Super admin > People > Add admin (name, username, email, temporary password) or Add super admin (Google email). Copy the sign-in details and share them privately. Admins must choose their own password at first sign-in. Accounts are turned off, never deleted.

## Map (until the Content screen is saved to the database)
```sql
update hotel_settings set value = jsonb_set(coalesce(value,'{}'::jsonb), '{map}', '{"show": true, "lat": 11.9615, "lng": 121.9243}') where key = 'contact';
-- if no contact row exists yet:
insert into hotel_settings (key, value) select 'contact', '{"map": {"show": true, "lat": 11.9615, "lng": 121.9243}}' where not exists (select 1 from hotel_settings where key = 'contact');
```
Replace lat/lng with the guest house's coordinates (right-click the spot in Google Maps and copy the numbers).

## Changing what a guest picked

Open an inquiry and use **Edit selection** under *Guest selection*. Staff can change the dates, the adults, extra persons and kids in each room, remove a room, or add a room from the list. The new price shows as they edit and is recalculated by the server on save. Taken rooms and unpriceable selections are refused with a message. Every change is written to the inquiry's history and the change log. A **Booked** inquiry must be moved back to Replied first, so the closed nights are never changed silently. This needs migration `0006_edit_selection.sql`.
