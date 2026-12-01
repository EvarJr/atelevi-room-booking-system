// Cloudflare Worker entry. Only /api/* runs this code; every other request is served straight from the built site
// (see wrangler.toml). All the logic lives in @atelevi/api.
import { createHandler, memoryLimiter, SupabaseRepository, supabaseAuth, turnstileVerifier } from '@atelevi/api'

interface Env { SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string; TURNSTILE_SECRET?: string }

// One limiter per worker instance. Cloudflare's own rate-limiting rules are the stronger, shared layer.
const allow = memoryLimiter(60, 60_000)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const handle = createHandler({
      repo: new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
      turnstile: turnstileVerifier(env.TURNSTILE_SECRET),
      auth: supabaseAuth(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
      allow,
    })
    return handle(request)
  },
}
