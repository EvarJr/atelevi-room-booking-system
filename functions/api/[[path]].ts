// Cloudflare Pages Function: every /api/* request lands here. All the logic is in @atelevi/api.
import { createHandler, memoryLimiter, SupabaseRepository, supabaseAuth, turnstileVerifier } from '@atelevi/api'

interface Env { SUPABASE_URL: string; SUPABASE_SERVICE_KEY: string; TURNSTILE_SECRET?: string }

// One limiter per worker instance. Cloudflare's own rate-limiting rules are the stronger, shared layer.
const allow = memoryLimiter(60, 60_000)

export const onRequest = async ({ request, env }: { request: Request; env: Env }) => {
  const handle = createHandler({
    repo: new SupabaseRepository(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
    turnstile: turnstileVerifier(env.TURNSTILE_SECRET),
    auth: supabaseAuth(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY),
    allow,
  })
  return handle(request)
}
