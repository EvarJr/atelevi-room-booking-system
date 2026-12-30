// Cloudflare Worker entry. Only /api/* runs this code; every other request is served straight from the built site
// (see wrangler.toml). All the logic lives in @atelevi/api.
import { ACTIVITY_DAYS } from '@atelevi/domain/activity'
import { SECURITY_DAYS } from '@atelevi/domain/security'
import { jobsAt, seoReply, backupIfDue, calendarNeedsRetry, recordDbUsage, createHandler, memoryLimiter, scriptMailer, sessionAuth, SupabaseRepository, supabaseIdentity, syncSheet, syncRoomChecks, sharedCollector, syncBoard, syncCalendar, syncSheetWrites, syncGrid, refreshConflicts, turnstileVerifier } from '@atelevi/api'
import { todayIso } from '@atelevi/domain/dates'

interface Env {
  SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string; TURNSTILE_SECRET?: string
  ASSETS?: { fetch(req: Request): Promise<Response> } // the built site; present only when wrangler.toml asks for the binding (the Worker then also serves the guest pages with the hotel's facts in them)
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
    if (env.ASSETS && request.method === 'GET' && !url.pathname.startsWith('/api/')) {
      const assets = env.ASSETS
      const seo = await seoReply(repo, url, todayIso(), () => assets.fetch(new Request(new URL('/', url), { headers: request.headers })))
      if (seo) return seo
      return assets.fetch(request)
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

  // Every minute: copy the staff spreadsheet's booked dates into the site (if the sheet cannot be read, the last good dates stay),
  // plus one other job in turn (see schedule.ts), so a single run never uses more CPU than the plan allows.
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    const repo = new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY)
    const now = Date.now(), today = todayIso()
    let due = jobsAt(now)
    // a calendar update that failed or is only partly done is tried again every minute (it takes the place of the other job that minute)
    if (!due.includes('calendar') && calendarTarget(env) && (await calendarNeedsRetry(repo).catch(() => false))) due = ['sheet', 'calendar']
    const run = (name: string, work: () => Promise<unknown>) => ctx.waitUntil(work().catch((e) => console.error(name, e instanceof Error ? e.message : e)))
    const collect = sharedCollector(repo) // the calendar and the staff board need the same merged picture: read once
    if (due.includes('sheet')) {
      run('sheet sync', () => syncSheet(repo, fetch, now, today))
      // other hotels that keep their own availability sheet: each reads its own link (a hotel with no link does nothing). Only while several hotels is on.
      run('hotel sheets', async () => {
        if ((await repo.setting<{ on?: boolean }>('multi_hotel', { on: false })).on !== true) return
        for (const h of await repo.hotels()) if (h.active && h.mode === 'live' && h.id !== repo.hotelId) await syncSheet(repo.forHotel(h.id), fetch, now, today).catch((e) => console.error('sheet sync', h.id, e instanceof Error ? e.message : e))
      })
    }
    // booked rooms into Google Calendar (does nothing when nothing changed)
    if (due.includes('calendar')) run('calendar sync', () => syncCalendar(repo, calendarTarget(env), now, today, fetch, false, collect))
    // the staff board spreadsheet (all bookings, merged, with collisions noted); does nothing when nothing changed
    if (due.includes('board')) run('board sync', () => syncBoard(repo, fetch, now, today, false, collect))
    // bookings staff marked Booked, written into the spreadsheet (only when a super admin switched it on)
    if (due.includes('writes')) run('sheet write', () => syncSheetWrites(repo, fetch, now, today))
    // the room check sheet: what the front desk checked, the system's record and the final record (does nothing when nothing changed)
    if (due.includes('writes')) run('room check', () => syncRoomChecks(repo, fetch, now, today, false, collect))
    // the second spreadsheet is read, then collisions between the site and both sheets are looked for (one after the other: the second reads what the first kept)
    if (due.includes('grid')) run('conflicts', () => syncGrid(repo, fetch, now, today).then(() => refreshConflicts(repo, now, today)))
    // once a night (03:00 Philippine time): a readable copy of the data into the private backup sheet
    if (due.includes('backup')) run('backup', () => backupIfDue(repo, backupTarget(env), now).then(() => recordDbUsage(repo, today)).then(() => repo.pruneActivity(now - ACTIVITY_DAYS * 86_400_000)).then(() => repo.pruneSecurity(now - SECURITY_DAYS * 86_400_000)))
  },
}
