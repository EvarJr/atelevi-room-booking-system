import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, memoryLimiter, MemoryRepository } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = {
  version: 3,
  rooms: [
    { id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } },
    { id: 'family', capacity: 4, maxExtra: 2, extraFee: 400, rates: { 1: 2000, 2: 2400, 3: 2800, 4: 3200 } },
  ],
  seasons: [], kidRules: [], stayRules: [], promos: [], charges: [],
} as unknown as Settings
const rooms = [
  { id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 },
  { id: 'family', name: 'Family', floorNote: null, description: null, capacity: 4, maxExtra: 2 },
]
const NOW = Date.parse('2026-11-28T04:00:00Z') // Sat 28 Nov 2026, noon in Manila
const STAFF = { id: 'u1', role: 'admin' as const }

let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, botOk = true
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }))
const body = (over: Record<string, unknown> = {}) => ({ idempotencyKey: 'k-' + Math.random(), checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: 'twin', adults: 2 }], turnstileToken: 'ok', contact: { name: '', phone: '09171234567', email: '' }, ...over })

beforeEach(() => {
  botOk = true
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  handle = createHandler({
    repo, now: () => NOW, allow: () => true,
    turnstile: async () => botOk,
    auth: async (r) => (r.headers.get('authorization') === 'Bearer staff' ? STAFF : null),
  })
})

describe('database check', () => {
  it('says ok when the database answers', async () => expect(await (await call('GET', '/api/health/db')).json()).toEqual({ ok: true }))
  it('reports only a status and code when it does not, never the message', async () => {
    repo.rooms = async () => { throw Object.assign(new Error('Invalid API key sb_secret_xyz'), { status: 401, pgCode: 'PGRST301' }) }
    const r = await call('GET', '/api/health/db'); const t = await r.text()
    expect(r.status).toBe(503); expect(JSON.parse(t)).toEqual({ ok: false, status: 401, code: 'PGRST301', kind: 'Error' }); expect(t).not.toContain('sb_secret')
  })
})

describe('contact', () => {
  it('sends the map only when it is shown and the numbers are real', async () => {
    repo.settings['contact'] = { map: { show: true, lat: '11.96', lng: 121.92 } }
    expect((await (await call('GET', '/api/contact')).json() as any).map).toEqual({ lat: 11.96, lng: 121.92 })
    repo.settings['contact'] = { map: { show: false, lat: 11.96, lng: 121.92 } }
    expect((await (await call('GET', '/api/contact')).json() as any).map).toBeNull()
    repo.settings['contact'] = { map: { show: true, lat: 200, lng: 121.92 } }
    expect((await (await call('GET', '/api/contact')).json() as any).map).toBeNull()
  })
  it('returns nothing set by default', async () => expect(await (await call('GET', '/api/contact')).json()).toEqual({ messenger: null, whatsapp: null, map: null }))
  it('returns the page and a cleaned number', async () => {
    repo.settings['contact'] = { messenger: 'atelevi.guesthouse', whatsapp: '+63 917-123-4567' }
    expect(await (await call('GET', '/api/contact')).json()).toEqual({ messenger: 'atelevi.guesthouse', whatsapp: '639171234567', map: null })
  })
  it('drops values that are not a page name or a phone number', async () => {
    repo.settings['contact'] = { messenger: 'x y<script>', whatsapp: 'call me' }
    expect(await (await call('GET', '/api/contact')).json()).toEqual({ messenger: null, whatsapp: null, map: null })
  })
})

describe('guest reads', () => {
  it('health', async () => expect((await call('GET', '/api/health')).status).toBe(200))
  it('rooms are cached for a minute', async () => {
    const r = await call('GET', '/api/rooms'); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toContain('max-age=60')
  })
  it('availability shows only room and dates, never names or inquiry data', async () => {
    repo.blocks.push({ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-12' })
    repo.inquiries.push({ id: 'x', refCode: 'BQ-AAAA', status: 'Booked' } as any)
    const j = await (await call('GET', '/api/availability?from=2026-12-01&to=2026-12-31')).json()
    expect(j.closed).toEqual([{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-12' }])
    expect(JSON.stringify(j)).not.toMatch(/BQ-|name|request|status/i)
  })
  it('serves booked nights as far ahead as the calendar goes (560 days)', async () => { const r = await call('GET', '/api/availability?from=2026-12-01&to=2028-06-13'); expect(r.status).toBe(200) })
  it('refuses a bad date range', async () => expect((await call('GET', '/api/availability?from=2026-12-31&to=2026-12-01')).status).toBe(400))
})

describe('maintenance mode', () => {
  beforeEach(() => { repo.settings.maintenance = { on: true, message: 'Back soon' } })
  it('guests get a notice and no room data', async () => {
    const r = await call('GET', '/api/rooms'); expect(r.status).toBe(503)
    const j = await r.json(); expect(j.error).toBe('maintenance'); expect(j.rooms).toBeUndefined()
  })
  it('signed-in staff can still preview', async () => expect((await call('GET', '/api/rooms', undefined, { authorization: 'Bearer staff' })).status).toBe(200))
  it('guests cannot send inquiries', async () => expect((await call('POST', '/api/inquiries', body())).status).toBe(503))
})

describe('quote', () => {
  it('prices a stay with the live settings', async () => {
    const j = await (await call('POST', '/api/quote', { checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: 'twin', adults: 2 }] })).json()
    expect(j.quote.total).toBe(3600)
  })
  it('rejects past check-in dates but allows today', async () => {
    const q = (d: string) => call('POST', '/api/quote', { checkIn: d, checkOut: '2026-12-02', rooms: [{ roomId: 'twin', adults: 1 }] })
    expect((await q('2026-11-27')).status).toBe(400)
    expect((await q('2026-11-28')).status).toBe(200)
  })
  it('rejects unknown fields and bad types', async () => {
    expect((await call('POST', '/api/quote', { checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: 'twin', adults: 2 }], admin: true })).status).toBe(400)
    expect((await call('POST', '/api/quote', { checkIn: 'soon', checkOut: '2026-12-12', rooms: [] })).status).toBe(400)
  })
})

describe('sending an inquiry', () => {
  it('stores it with a code, the quote and the price version', async () => {
    const r = await call('POST', '/api/inquiries', body({ shownTotal: 3600, request: 'Lower floor please' }))
    expect(r.status).toBe(201)
    const j = await r.json(); expect(j.refCode).toMatch(/^BQ-[A-Z2-9]{4}$/); expect(j.total).toBe(3600)
    expect(repo.inquiries).toHaveLength(1)
    expect(repo.inquiries[0]).toMatchObject({ priceVersion: 3, status: 'New', request: 'Lower floor please', adults: 2 })
  })
  it('tells other guests only how many asked for a room on overlapping dates this week, never who', async () => {
    await call('POST', '/api/inquiries', body({ request: 'secret name Juan' }))
    const r = await call('GET', '/api/interest?from=2026-12-11&to=2026-12-13')
    expect(r.status).toBe(200)
    const text = await r.text()
    expect(JSON.parse(text)).toEqual({ rooms: { twin: 1 } })
    expect(text).not.toMatch(/Juan|BQ-/)
    expect(await (await call('GET', '/api/interest?from=2026-12-12&to=2026-12-14')).json()).toEqual({ rooms: {} })   // the stay ends the morning of the 12th
    expect((await call('GET', '/api/interest?from=2026-12-11&to=2027-06-13')).status).toBe(400)
  })
  it('a double tap returns the same inquiry', async () => {
    const b = body(); const a = await (await call('POST', '/api/inquiries', b)).json(); const c = await (await call('POST', '/api/inquiries', b)).json()
    expect(c.refCode).toBe(a.refCode); expect(c.replayed).toBe(true); expect(repo.inquiries).toHaveLength(1)
  })
  it('catches a price that changed since the guest saw it', async () => {
    const r = await call('POST', '/api/inquiries', body({ shownTotal: 3000 }))
    expect(r.status).toBe(409); const j = await r.json(); expect(j.error).toBe('price-changed'); expect(j.quote.total).toBe(3600); expect(repo.inquiries).toHaveLength(0)
  })
  it('refuses rooms that closed in the meantime', async () => {
    repo.blocks.push({ roomId: 'twin', checkIn: '2026-12-11', checkOut: '2026-12-13' })
    const r = await call('POST', '/api/inquiries', body()); expect(r.status).toBe(409); expect((await r.json()).rooms).toEqual(['twin'])
  })
  it('a failed bot check stores nothing', async () => {
    botOk = false; expect((await call('POST', '/api/inquiries', body())).status).toBe(403); expect(repo.inquiries).toHaveLength(0)
  })
  it('the hidden trap field looks like success but stores nothing', async () => {
    const r = await call('POST', '/api/inquiries', body({ website: 'http://spam' })); expect(r.status).toBe(200); expect(repo.inquiries).toHaveLength(0)
  })
  it('keeps the booking form for staff, tidied, and asks for a number or a Messenger name', async () => {
    const ok = await call('POST', '/api/inquiries', body({ contact: { name: '  Maria   Santos ', phone: '0917 123 4567', email: ' Maria@Example.com ' } }))
    expect(ok.status).toBe(201)
    expect(repo.inquiries[0].contact).toEqual({ name: 'Maria Santos', phone: '0917 123 4567', email: 'maria@example.com' })
    // a Messenger name is enough on its own, and is tidied
    const m = await call('POST', '/api/inquiries', body({ idempotencyKey: 'k-msgr', contact: { name: '', phone: '', email: '', messenger: '  Juan   on Messenger ' } }))
    expect(m.status).toBe(201); expect(repo.inquiries[1].contact).toEqual({ name: '', phone: '', email: '', messenger: 'Juan on Messenger' })
    // neither: refused, nothing stored, and the answer says what is missing
    const before = repo.inquiries.length
    for (const contact of [undefined, { name: 'Ana', phone: '', email: 'ana@example.com' }, { name: ' ', phone: ' ', email: '', messenger: ' ' }]) {
      const none = await call('POST', '/api/inquiries', body({ contact })); expect(none.status).toBe(400)
      expect(JSON.stringify(await none.json())).toContain('contact')
    }
    expect(repo.inquiries).toHaveLength(before)
    // a super admin can switch the rule off
    repo.settings['reach'] = { required: false }
    expect((await call('POST', '/api/inquiries', body({ contact: undefined }))).status).toBe(201)
    expect(repo.inquiries[before].contact).toBeUndefined()
  })
  it('tells the guest page whether a number or a Messenger name is needed', async () => {
    expect((await (await call('GET', '/api/booking')).json()).reach).toEqual({ required: true })
    repo.settings['reach'] = { required: false }
    expect((await (await call('GET', '/api/booking')).json()).reach).toEqual({ required: false })
  })
  it('refuses a bad email, a bad phone number and unknown booking form fields', async () => {
    expect((await call('POST', '/api/inquiries', body({ contact: { email: 'not-an-email' } }))).status).toBe(400)
    expect((await call('POST', '/api/inquiries', body({ contact: { phone: 'call me!' } }))).status).toBe(400)
    expect((await call('POST', '/api/inquiries', body({ contact: { name: 'x'.repeat(81) } }))).status).toBe(400)
    expect((await call('POST', '/api/inquiries', body({ contact: { name: 'A', passport: '1' } }))).status).toBe(400)
    expect(repo.inquiries).toHaveLength(0)
  })
  it('limits the request text to 200 characters', async () => expect((await call('POST', '/api/inquiries', body({ request: 'x'.repeat(201) }))).status).toBe(400))
  it('refuses a group that does not fit', async () => {
    const r = await call('POST', '/api/inquiries', body({ rooms: [{ roomId: 'twin', adults: 2, extra: 5 }] })); expect([400, 422]).toContain(r.status)
  })
  it('server errors never leak details', async () => {
    repo.livePrices = async () => { throw new Error('secret connection string') }
    const r = await call('GET', '/api/prices'); expect(r.status).toBe(500); expect(await r.text()).not.toMatch(/secret/)
  })
})

describe('rate limiting', () => {
  it('answers 429 after too many requests', async () => {
    const h = createHandler({ repo, now: () => NOW, allow: memoryLimiter(3, 60_000, () => NOW), turnstile: async () => true, auth: async () => null })
    const codes: number[] = []
    for (let i = 0; i < 5; i++) codes.push((await h(new Request('http://x/api/rooms'))).status)
    expect(codes).toEqual([200, 200, 200, 429, 429])
  })
})

describe('security watch', () => {
  it('counts what it refuses and hands it over once a minute, with the busiest address', async () => {
    let t = NOW
    const h = createHandler({ repo, now: () => t, allow: memoryLimiter(3, 60_000, () => t), turnstile: async () => true, auth: async () => null })
    const from = (ip: string, path = '/api/rooms') => h(new Request('http://x' + path, { headers: { 'cf-connecting-ip': ip } }))
    for (let i = 0; i < 6; i++) await from('203.0.113.9')            // 3 allowed, 3 refused
    await from('198.51.100.4', '/api/wp-login.php')                  // a place that is not part of the site
    expect(repo.security).toEqual([])                                // nothing is written while the minute runs
    t += 61_000; await from('198.51.100.5')                          // the next request after a minute hands the counts over
    const limited = repo.security.find((e) => e.kind === 'rate-limited')!
    expect(limited.n).toBe(3); expect(limited.ips).toEqual([{ ip: '203.0.113.9', n: 3 }]); expect(limited.paths).toEqual([{ path: '/api/rooms', n: 3 }])
    expect(repo.security.find((e) => e.kind === 'probe')).toMatchObject({ n: 1, ips: [{ ip: '198.51.100.4', n: 1 }] })
    const written = repo.security.length; t += 1000; await from('198.51.100.6'); expect(repo.security.length).toBe(written)   // within the same minute: nothing more
  })
  it('counts a failed human check', async () => {
    let t = NOW
    const h2 = createHandler({ repo, now: () => t, allow: () => true, turnstile: async () => false, auth: async () => null })
    await h2(new Request('http://x/api/inquiries', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.7' }, body: JSON.stringify(body({})) }))
    t += 61_000; await h2(new Request('http://x/api/health'))
    expect(repo.security.find((e) => e.kind === 'bot-check')).toMatchObject({ n: 1, ips: [{ ip: '192.0.2.7', n: 1 }] })
  })
})

describe('staff status changes', () => {
  const send = async () => (await (await call('POST', '/api/inquiries', body({ checkIn: '2026-12-20', checkOut: '2026-12-22' }))).json()).refCode
  const idOf = (code: string) => repo.inquiries.find((i) => i.refCode === code)!.id
  const patch = (id: string, status: string, auth = true) => call('PATCH', `/api/inquiries/${id}/status`, { status, checked: true }, auth ? { authorization: 'Bearer staff' } : {})

  it('needs a sign-in', async () => { await send(); expect((await patch(repo.inquiries[0].id, 'Replied', false)).status).toBe(401) })
  it('records the change and who made it', async () => {
    const id = idOf(await send()); expect((await patch(id, 'Replied')).status).toBe(200)
    expect(repo.inquiries[0].status).toBe('Replied'); expect(repo.auditLog.at(-1)).toMatchObject({ actorId: 'u1', action: 'inquiry.status' })
  })
  it('Booked closes the nights and Cancelled reopens them', async () => {
    const id = idOf(await send()); await patch(id, 'Booked')
    const closed = await (await call('GET', '/api/availability?from=2026-12-01&to=2026-12-31')).json(); expect(closed.closed).toHaveLength(1)
    await patch(id, 'Cancelled')
    expect((await (await call('GET', '/api/availability?from=2026-12-01&to=2026-12-31')).json()).closed).toHaveLength(0)
  })
  it('a second Booked on the same nights is refused', async () => {
    const a = idOf(await send()), b = idOf(await send()); await patch(a, 'Booked')
    const r = await patch(b, 'Booked'); expect(r.status).toBe(409); expect((await r.json()).error).toBe('not-ready')
  })
  it('rejects unknown statuses', async () => { const id = idOf(await send()); expect((await patch(id, 'Done')).status).toBe(400) })
  it('unknown inquiry is 404', async () => expect((await patch('00000000-0000-0000-0000-000000000000', 'Lost')).status).toBe(404))
})
