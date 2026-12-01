const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }
export const json = (body: unknown, status = 200, cache = 'no-store', extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, ...SECURITY, ...extra } })
export const err = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status)
