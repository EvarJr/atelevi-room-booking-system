import { describe, expect, it } from 'vitest'
import { RefCodeTaken, RoomAlreadyBooked, SupabaseRepository, turnstileVerifier } from '../src'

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

describe('SupabaseRepository empty replies', () => {
  it('accepts the empty 201 a return=minimal write gets, for sessions and the audit log', async () => {
    const { f, calls } = fake(() => new Response(null, { status: 201 }))
    const repo = new SupabaseRepository('https://db', 'k', f)
    await repo.createSession({ tokenHash: 'a'.repeat(64), profileId: 'p', createdAt: 1, expiresAt: 2, lastSeen: 1 }, '1.2.3.4', 'ua')
    await repo.audit(null, 'x', 'y')
    expect(calls).toHaveLength(2)
  })
})

describe('inquiries before the booking-form column exists', () => {
  const row = { id: 'i1', ref_code: 'BQ-AAAA', status: 'new', check_in: '2027-01-01', check_out: '2027-01-02', adults: 1, kids: [], total_pesos: 1, quote: {}, request_text: null, promo_code: null, created_at: '2027-01-01T00:00:00Z', selection: [{ roomId: 'a', adults: 1 }], messenger_name: 'Maria', inquiry_rooms: [] }
  it('still loads, keeps the Messenger name and has no contact', async () => {
    const { f, calls } = fake((url) => (/contact/.test(url) ? reply({ code: '42703', message: 'column inquiries.contact does not exist' }, 400) : reply([row])))
    const list = await new SupabaseRepository('https://x.supabase.co', 'key', f).listInquiries({ limit: 10 })
    expect(list[0].messengerName).toBe('Maria'); expect(list[0].contact).toBeNull(); expect(calls.length).toBe(2)
  })
})

describe('inquiries before the Messenger-name column exists', () => {
  const row = { id: 'i1', ref_code: 'BQ-AAAA', status: 'new', check_in: '2027-01-01', check_out: '2027-01-02', adults: 1, kids: [], total_pesos: 1, quote: {}, request_text: null, promo_code: null, created_at: '2027-01-01T00:00:00Z', selection: [{ roomId: 'a', adults: 1 }], inquiry_rooms: [] }
  it('still loads the list and the detail, without the name', async () => {
    const { f, calls } = fake((url) => (url.includes('messenger_name') ? reply({ code: '42703', message: 'column inquiries.messenger_name does not exist' }, 400) : reply([row])))
    const repo = new SupabaseRepository('https://x.supabase.co', 'key', f)
    const list = await repo.listInquiries({ limit: 10, search: 'maria' })
    expect(list).toHaveLength(1); expect(list[0].messengerName).toBeNull()
    expect(calls.length).toBe(2)                         // one try with the column, then without
    await repo.inquiryView('i1'); expect(calls.at(-1)!.url).not.toContain('messenger_name') // remembered: no more failing calls
  })
})
