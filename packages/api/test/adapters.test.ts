import { describe, expect, it } from 'vitest'
import { RefCodeTaken, RoomAlreadyBooked, SupabaseRepository, supabaseAuth, turnstileVerifier } from '../src'

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const fake = (handler: (url: string, init?: RequestInit) => Response) => {
  const calls: { url: string; init?: RequestInit }[] = []
  const f = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return handler(url, init) }) as unknown as typeof fetch
  return { f, calls }
}

describe('default fetch', () => {
  it('is never called as a method of the repository (Workers throw "Illegal invocation")', async () => {
    const real = globalThis.fetch
    globalThis.fetch = function (this: unknown) {
      if (this instanceof SupabaseRepository) throw new TypeError('Illegal invocation')
      return Promise.resolve(reply([]))
    } as typeof fetch
    try { expect(await new SupabaseRepository('https://db', 'k').rooms()).toEqual([]) } finally { globalThis.fetch = real }
  })
})

describe('SupabaseRepository keys and address', () => {
  const rooms = () => reply([])
  it('sends a new-style secret key only as apikey, never as a bearer token', async () => {
    const { f, calls } = fake(rooms)
    await new SupabaseRepository('https://db', 'sb_secret_abc', f).rooms()
    const h = calls[0].init!.headers as Record<string, string>
    expect(h.apikey).toBe('sb_secret_abc'); expect(h.authorization).toBeUndefined()
  })
  it('keeps the bearer header for an old-style token key', async () => {
    const { f, calls } = fake(rooms)
    await new SupabaseRepository('https://db', 'eyJhbGciOi.x.y', f).rooms()
    expect((calls[0].init!.headers as Record<string, string>).authorization).toBe('Bearer eyJhbGciOi.x.y')
  })
  it('cleans spaces, newlines and a pasted /rest/v1 path from the settings', async () => {
    const { f, calls } = fake(rooms)
    await new SupabaseRepository('  https://abc.supabase.co/rest/v1/\n', ' sb_secret_abc\n', f).rooms()
    expect(calls[0].url.startsWith('https://abc.supabase.co/rest/v1/')).toBe(true)
    expect((calls[0].init!.headers as Record<string, string>).apikey).toBe('sb_secret_abc')
  })
})

describe('SupabaseRepository', () => {
  it('reads live prices and stamps the version into the settings', async () => {
    const { f } = fake(() => reply([{ version_id: 9, price_versions: { body: { version: 1, rooms: [] } } }]))
    const p = await new SupabaseRepository('https://db', 'key', f).livePrices()
    expect(p.version).toBe(9); expect(p.settings.version).toBe(9)
  })
  it('sends the service key and asks only for public views for guests', async () => {
    const { f, calls } = fake(() => reply([{ room_id: 'twin', check_in: '2026-12-10', check_out: '2026-12-12' }]))
    const out = await new SupabaseRepository('https://db', 'key', f).closedNights('2026-12-01', '2026-12-31')
    expect(out).toEqual([{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-12' }])
    expect(calls[0].url).toContain('/rest/v1/public_closed_nights?'); expect((calls[0].init!.headers as any).apikey).toBe('key')
  })
  it('maps a repeated reference code to RefCodeTaken', async () => {
    const { f } = fake(() => reply({ code: '23505', message: 'duplicate key value violates unique constraint "inquiries_ref_code_key"' }, 409))
    await expect(new SupabaseRepository('https://db', 'k', f).createInquiry({ refCode: 'BQ-AAAA', idempotencyKey: 'k', checkIn: '2026-12-10', checkOut: '2026-12-12', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote: { total: 1 } as any, priceVersion: 1 })).rejects.toBeInstanceOf(RefCodeTaken)
  })
  it('maps an exclusion error to RoomAlreadyBooked and sends the database status name', async () => {
    const { f, calls } = fake(() => reply({ code: '23P01', message: 'room already booked for these nights' }, 409))
    await expect(new SupabaseRepository('https://db', 'k', f).setStatus('id', 'Positive inquiry', 'u')).rejects.toBeInstanceOf(RoomAlreadyBooked)
    expect(JSON.parse(calls[0].init!.body as string).p_status).toBe('positive')
  })
  it('returns null for a missing inquiry', async () => {
    const { f } = fake(() => reply({ id: null, status: null }))
    expect(await new SupabaseRepository('https://db', 'k', f).setStatus('id', 'Lost', 'u')).toBeNull()
  })
  it('a failing visit counter never throws', async () => {
    const { f } = fake(() => reply({ message: 'down' }, 500)); await expect(new SupabaseRepository('https://db', 'k', f).count('2026-12-01', '/')).resolves.toBeUndefined()
  })
})

describe('turnstileVerifier', () => {
  it('passes when Cloudflare says success', async () => { const { f } = fake(() => reply({ success: true })); expect(await turnstileVerifier('s', f)('tok', '1.1.1.1')).toBe(true) })
  it('fails when Cloudflare says no', async () => { const { f } = fake(() => reply({ success: false })); expect(await turnstileVerifier('s', f)('tok', '1.1.1.1')).toBe(false) })
  it('fails closed with no secret or no token', async () => {
    const { f, calls } = fake(() => reply({ success: true }))
    expect(await turnstileVerifier(undefined, f)('tok', 'x')).toBe(false); expect(await turnstileVerifier('s', f)(undefined, 'x')).toBe(false); expect(calls).toHaveLength(0)
  })
})

describe('supabaseAuth', () => {
  const req = (t?: string) => new Request('http://x', { headers: t ? { authorization: `Bearer ${t}` } : {} })
  const setup = (profile: object | null) => fake((url) => url.includes('/auth/v1/user') ? reply({ id: 'u1' }) : reply(profile ? [profile] : []))
  it('accepts an active, set-up account and returns its role', async () => {
    expect(await supabaseAuth('https://db', 'k', setup({ id: 'u1', role: 'super', active: true, setup_done: true }).f)(req('t'))).toEqual({ id: 'u1', role: 'super' })
  })
  it('refuses a disabled account', async () => expect(await supabaseAuth('https://db', 'k', setup({ id: 'u1', role: 'admin', active: false, setup_done: true }).f)(req('t'))).toBeNull())
  it('refuses an account that has not finished 2FA setup', async () => expect(await supabaseAuth('https://db', 'k', setup({ id: 'u1', role: 'admin', active: true, setup_done: false }).f)(req('t'))).toBeNull())
  it('refuses a person with no profile', async () => expect(await supabaseAuth('https://db', 'k', setup(null).f)(req('t'))).toBeNull())
  it('refuses a missing token without calling Supabase', async () => { const s = setup(null); expect(await supabaseAuth('https://db', 'k', s.f)(req())).toBeNull(); expect(s.calls).toHaveLength(0) })
  it('refuses a token Supabase rejects', async () => expect(await supabaseAuth('https://db', 'k', fake(() => reply({}, 401)).f)(req('bad'))).toBeNull())
})
