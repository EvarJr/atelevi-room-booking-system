// Cloudflare Worker entry. Only /api/* runs this code; every other request is served straight from the built site
// (see wrangler.toml). All the logic lives in @atelevi/api.
import { seoReply, backupIfDue, createHandler, memoryLimiter, scriptMailer, sessionAuth, SupabaseRepository, supabaseIdentity, syncSheet, sharedCollector, syncBoard, syncCalendar, syncSheetWrites, syncGrid, refreshConflicts, turnstileVerifier } from '@atelevi/api'
import { todayIso } from '@atelevi/domain/dates'

interface Env {
  SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string; TURNSTILE_SECRET?: string
  ASSETS: { fetch(req: Request): Promise<Response> } // the built site
  MAIL_SCRIPT_URL?: string; MAIL_SCRIPT_SECRET?: string // the Gmail sender for staff sign-in codes (see docs/STAFF-SIGN-IN.md)
  CALENDAR_SCRIPT_URL?: string; CALENDAR_SCRIPT_SECRET?: string // the Google Calendar sync (see docs/CALENDAR.md)
  BACKUP_SCRIPT_URL?: string; BACKUP_SCRIPT_SECRET?: string // the private backup spreadsheet (see docs/BACKUP.md)
}

// One limiter per worker instance. Cloudflare's own rate-limiting rules are the stronger, shared layer.
const allow = memoryLimiter(60, 60_000)
const calendarTarget = (env: Env) => (env.CALENDAR_SCRIPT_URL && env.CALENDAR_SCRIPT_SECRET ? { url: env.CALENDAR_SCRIPT_URL, secret: env.CALENDAR_SCRIPT_SECRET } : undefined)
const backupTarget = (env: Env) => (env.BACKUP_SCRIPT_URL && env.BACKUP_SCRIPT_SECRET ? { url: env.BACKUP_SCRIPT_URL, secret: env.BACKUP_SCRIPT_SECRET } : undefined)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const repo = new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY)
    // the guest pages, robots.txt, sitemap.xml and llms.txt: the same app, with the hotel's facts in it for search engines and AI assistants
    const url = new URL(request.url)
    if (request.method === 'GET' && !url.pathname.startsWith('/api/')) {
      const seo = await seoReply(repo, url, todayIso(), () => env.ASSETS.fetch(new Request(new URL('/', url), { headers: request.headers })))
      if (seo) return seo
      return env.ASSETS.fetch(request)
    }
    const handle = createHandler({
      repo,
      turnstile: turnstileVerifier(env.TURNSTILE_SECRET),
      auth: sessionAuth(repo),
      identity: supabaseIdentity(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
      mailer: env.MAIL_SCRIPT_URL && env.MAIL_SCRIPT_SECRET ? scriptMailer(env.MAIL_SCRIPT_URL, env.MAIL_SCRIPT_SECRET) : undefined, // no mailer, no email code
      allow,
      calendar: calendarTarget(env), // no calendar script connected, no calendar sync
      backup: backupTarget(env), // no backup sheet connected, no backups
      // "Continue with Google": send the person to Supabase, which sends them back to /auth/callback with a token
      googleStart: (origin) => `${env.SUPABASE_URL.trim().replace(/\/+$/, '')}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(origin + '/auth/callback')}`,
    })
    return handle(request)
  },

  // Every minute: copy the staff spreadsheet's booked dates into the site. If the sheet cannot be read, the last good dates stay.
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    const repo = new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY)
    const collect = sharedCollector(repo) // the calendar and the staff board need the same merged picture: read once
    ctx.waitUntil(syncSheet(repo, fetch, Date.now(), todayIso()).catch((e) => console.error('sheet sync', e instanceof Error ? e.message : e)))
    // every minute: booked rooms into Google Calendar (does nothing when nothing changed)
    ctx.waitUntil(syncCalendar(repo, calendarTarget(env), Date.now(), todayIso(), fetch, false, collect).catch((e) => console.error('calendar sync', e instanceof Error ? e.message : e)))
    // every minute: the staff board spreadsheet (all bookings, merged, with collisions noted); does nothing when nothing changed
    ctx.waitUntil(syncBoard(repo, fetch, Date.now(), todayIso(), false, collect).catch((e) => console.error('board sync', e instanceof Error ? e.message : e)))
    // every minute: bookings staff marked Booked, written into the spreadsheet (only when a super admin switched it on)
    ctx.waitUntil(syncSheetWrites(repo, fetch, Date.now(), todayIso()).catch((e) => console.error('sheet write', e instanceof Error ? e.message : e)))
    // every minute: the second spreadsheet is read, then collisions between the site and both sheets are looked for (one after the other: the second reads what the first kept)
    ctx.waitUntil(syncGrid(repo, fetch, Date.now(), todayIso()).then(() => refreshConflicts(repo, Date.now(), todayIso())).catch((e) => console.error('conflicts', e instanceof Error ? e.message : e)))
    // once a night (03:00 Philippine time): a readable copy of the data into the private backup sheet
    ctx.waitUntil(backupIfDue(repo, backupTarget(env), Date.now()).catch((e) => console.error('backup', e instanceof Error ? e.message : e)))
  },
}
