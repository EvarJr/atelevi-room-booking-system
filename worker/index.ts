// Cloudflare Worker entry. Only /api/* runs this code; every other request is served straight from the built site
// (see wrangler.toml). All the logic lives in @atelevi/api.
import { createHandler, memoryLimiter, scriptMailer, sessionAuth, SupabaseRepository, supabaseIdentity, syncSheet, turnstileVerifier } from '@atelevi/api'
import { todayIso } from '@atelevi/domain/dates'

interface Env {
  SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string; TURNSTILE_SECRET?: string
  MAIL_SCRIPT_URL?: string; MAIL_SCRIPT_SECRET?: string // the Gmail sender for staff sign-in codes (see docs/STAFF-SIGN-IN.md)
}

// One limiter per worker instance. Cloudflare's own rate-limiting rules are the stronger, shared layer.
const allow = memoryLimiter(60, 60_000)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const repo = new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY)
    const handle = createHandler({
      repo,
      turnstile: turnstileVerifier(env.TURNSTILE_SECRET),
      auth: sessionAuth(repo),
      identity: supabaseIdentity(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
      mailer: env.MAIL_SCRIPT_URL && env.MAIL_SCRIPT_SECRET ? scriptMailer(env.MAIL_SCRIPT_URL, env.MAIL_SCRIPT_SECRET) : undefined, // no mailer, no email code
      allow,
      // "Continue with Google": send the person to Supabase, which sends them back to /auth/callback with a token
      googleStart: (origin) => `${env.SUPABASE_URL.trim().replace(/\/+$/, '')}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(origin + '/auth/callback')}`,
    })
    return handle(request)
  },

  // Every minute: copy the staff spreadsheet's booked dates into the site. If the sheet cannot be read, the last good dates stay.
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    const repo = new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY)
    ctx.waitUntil(syncSheet(repo, fetch, Date.now(), todayIso()).catch((e) => console.error('sheet sync', e instanceof Error ? e.message : e)))
  },
}
