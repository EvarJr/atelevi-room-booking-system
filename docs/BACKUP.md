# Backup sheet

Every night at 3 AM (Philippine time) the system copies your data into a private Google Sheet, so the owners always have a readable copy outside the database. Super admins can also press **Back up now** (Maintenance page).

It is a copy to **read**, not something the site restores from. Nothing is ever read back out of the sheet.

## What is copied
| Tab | Holds |
| --- | --- |
| Backup info | when it ran and how many inquiries and rooms |
| Inquiries | every inquiry (up to the latest 5,000): reference, dates, rooms, guests, total, request, Messenger name |
| Rooms | every room in the order guests see them: name, label, category, badge, sleeps, extra person fee, identical rooms, spreadsheet name, details |
| Rates | price per night for each room and guest count |
| Prices v… | the live prices as text, split into parts, so they can be put back exactly |
| Settings | hotel details, contact, maintenance, closed dates, room labels |
| People | names, usernames, roles, active or not (no emails, no passwords) |
| Change log | the latest 500 actions |

Never copied: passwords, sign-in codes, the staff sheet link (it holds a key), guest page visit counts.

## Setup (about 10 minutes, free)
1. Create a new Google Sheet, for example **Atelevi backup**. Keep it private: it holds guest requests and Messenger names, so share it with the owners only.
2. In that sheet: **Extensions > Apps Script**. Delete the sample code and paste all of `scripts/apps-script/backup.gs`.
3. **Project Settings > Script properties > Add script property**: name `BACKUP_SECRET`, value a long random text (20 or more characters). Keep a copy.
4. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Press Deploy, allow the permissions Google asks for, and copy the web app URL.
5. In Cloudflare (Worker > Settings > Variables and Secrets, type **Secret**) add `BACKUP_SCRIPT_URL` (that URL) and `BACKUP_SCRIPT_SECRET` (the same value as `BACKUP_SECRET`).
6. Open the dashboard > **Maintenance** > **Backup sheet** > **Back up now**. The tabs appear in your sheet.

If you change the script later, use **Deploy > Manage deployments > Edit > New version** so the web app link stays the same.

## If something goes wrong
- The card shows the reason under "did not finish". "wrong secret" means the two secrets differ. "script error" means the script failed: open **Executions** in Apps Script to see why.
- A failed night retries every minute until 3:10 AM. A failed tab never erases the old copy of that tab.
- The copy of each tab is replaced as a whole, so rows you add by hand to a backup tab are lost at the next run. Keep your own notes in a different tab or sheet.

## Restoring
The sheet is for reading and for rebuilding by hand. To bring back prices, join the **Prices v…** parts in order into one text and ask for it to be loaded. For a real database restore, use Supabase's own backups (paid plans) or ask for a database export, which is a separate step.
