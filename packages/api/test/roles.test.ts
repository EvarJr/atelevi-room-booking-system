import { DEFAULT_SHEET } from '../src/sheet'
import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'
import type { Settings } from '@atelevi/domain/types'
import { settingsBody } from '../src/validate'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }, { id: 'family', capacity: 4, maxExtra: 0, extraFee: 0, rates: { 1: 2500, 2: 2800, 3: 3100, 4: 3400 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'family', name: 'Family', floorNote: null, description: null, capacity: 4, maxExtra: 0 }]
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async (email, password) => email === 'joy@gmail.com' && password === 'pw', createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t) => google.get(t) ?? null }

let sheetReply = ''
let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
const png = () => { const bytes = new Uint8Array(200); bytes.set([0x89, 0x50, 0x4e, 0x47]); return btoa(String.fromCharCode(...bytes)) }

async function signIn(email: string) {
  google.set('g-' + email, { id: 'gid-' + email, email, verified: true, provider: 'google' })
  const r = await call('POST', '/api/staff/google', { accessToken: 'g-' + email }, '')
  return (r.headers.get('set-cookie') ?? '').split(';')[0]
}

async function adminCookie() {
  const r = await call('POST', '/api/staff/login', { username: 'joy', password: 'pw', turnstileToken: 't' }, '')
  return (r.headers.get('set-cookie') ?? '').split(';')[0]
}

beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms.map((r) => ({ ...r })))
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity, fetcher: (async () => new Response(sheetReply)) as unknown as typeof fetch })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  await repo.createProfile({ username: 'joy', displayName: 'Joy', email: 'joy@gmail.com', role: 'admin', authUserId: null, mustChangePassword: false })
  cookie = await signIn('mara@gmail.com')
})

const site = { hotel: { name: 'Atelevi Guest House', tagline: 'Hi', address: 'Station 2', bannerOn: true, bannerText: '10% off', logo: '', heroImage: '', blocks: { story: false } }, contact: { messenger: 'atelevi.gh', whatsapp: '+63 917 123 4567', map: { show: true, lat: 11.96, lng: 121.92 } } }

const joyId = () => repo.profiles.find((p) => p.username === 'joy')!.id
const as = async (job: string | null) => { await repo.updateProfile(joyId(), { job: job as never }); return adminCookie() }
const inquiry = () => repo.createInquiry({ idempotencyKey: 'r' + Math.random(), refCode: 'BQ-' + Math.random().toString(36).slice(2, 7).toUpperCase(), checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote: { nights: 2, total: 5000 } as never, priceVersion: 3 } as never)
const code = async (m: string, p: string, c: string, b?: unknown) => (await call(m, p, m === 'GET' ? undefined : b, c)).status

describe('calendar marks', () => {
  it('lets front desk mark a guest, refuses a future arrival, and keeps cashiers out', async () => {
    const m = await call('POST', '/api/admin/bookings/manual', { guest: 'Ana Cruz', roomId: 'twin', from: '2026-12-02', to: '2026-12-04' })
    expect(m.status).toBeLessThan(300)
    const cal = (await (await call('GET', '/api/staff/calendar')).json()) as { stays: { key: string; mark: string | null }[] }
    const key = cal.stays.find((x) => x.key.startsWith('manual:'))!.key
    const front = await as('front'), mark = (c: string, status: string | null, k = key) => call('PUT', '/api/staff/calendar/mark', { key: k, status }, c)
    expect((await mark(front, 'in')).status).toBe(200)
    expect(((await (await call('GET', '/api/staff/calendar', undefined, front)).json()) as { stays: { key: string; mark: string }[] }).stays.find((x) => x.key === key)!.mark).toBe('in')
    expect((await mark(front, 'noshow')).status).toBe(200); expect((await mark(front, null)).status).toBe(200)
    const fut = await call('POST', '/api/admin/bookings/manual', { guest: 'Later Guest', roomId: 'family', from: '2026-12-20', to: '2026-12-22' }); expect(fut.status).toBeLessThan(300)
    const fkey = ((await (await call('GET', '/api/staff/calendar')).json()) as { stays: { key: string; who: string }[] }).stays.find((x) => x.who.startsWith('Later'))!.key
    expect((await mark(front, 'in', fkey)).status).toBe(409)
    expect((await mark(front, 'bogus')).status).toBe(400); expect((await mark(front, 'in', 'nope')).status).toBe(404)
    expect((await mark(await as('cashier'), 'in')).status).toBe(403)
  })
})

describe('housekeeping days', () => {
  const put = (c: string, date: string) => call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date, cleaner: 'Maria', status: 'ready' }, c).then((r) => r.status)
  it('lets a cleaner work yesterday, today and tomorrow only; others the owner allows may see every day', async () => {
    const c = await as('housekeeping')
    expect(await put(c, '2026-12-01')).toBe(200); expect(await put(c, '2026-12-02')).toBe(200); expect(await put(c, '2026-12-03')).toBe(200)
    expect(await put(c, '2026-12-10')).toBe(403); expect(await put(c, '2026-11-20')).toBe(403)
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'family', date: '2026-12-03', cleaner: 'Maria', status: 'cleaning' }, c)).status).toBe(409)   // cleaning starts on the day only
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'family', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' }, c)).status).toBe(200)
    expect((await call('GET', '/api/staff/housekeeping?from=2026-12-02&to=2026-12-30', undefined, c)).status).toBe(200)
    expect(await put(await as('manager'), '2026-12-10')).toBe(200)   // managers see all days by default
    expect(await put(cookie, '2026-12-10')).toBe(200)                  // owners always
    await call('PUT', '/api/admin/roles', { housekeeping: { hkahead: 'view' } })
    expect(await put(await as('housekeeping'), '2026-12-10')).toBe(200) // given to the job by the owner
  })
})

describe('jobs and what each may reach', () => {
  it('treats an admin with no job as Front desk: inquiries, calendar, payments; no money books', async () => {
    const c = await as(null), row = await inquiry()
    expect(await code('GET', '/api/staff/inquiries', c)).toBe(200)
    expect(await code('GET', '/api/staff/calendar', c)).toBe(200)
    expect(await code('GET', '/api/staff/housekeeping', c)).toBe(200)
    expect(await code('POST', `/api/staff/inquiries/${row.id}/payments`, c, { date: '2026-12-14', amount: 500, method: 'Cash' })).toBe(201)
    for (const p of ['/api/admin/finance', '/api/admin/bookings', '/api/admin/payments', '/api/admin/expenses', '/api/admin/reports', '/api/admin/log', '/api/staff/stock', '/api/admin/people', '/api/admin/roles']) expect(await code('GET', p, c)).toBe(403)
    expect(await code('PUT', '/api/housekeeping', c)).not.toBe(200)
    expect(repo.auditLog.some((a) => a.action === 'access.denied' && a.target === 'GET /api/admin/finance')).toBe(true)
  })
  it('lets a Manager run the business but not the owners’ settings', async () => {
    const c = await as('manager')
    for (const p of ['/api/admin/finance', '/api/admin/bookings', '/api/admin/payments', '/api/admin/expenses', '/api/admin/reports', '/api/staff/stock', '/api/staff/calendar']) expect(await code('GET', p, c)).toBe(200)
    expect(await code('POST', '/api/admin/expenses', c, { date: '2026-12-10', scope: '', category: 'Supplies', description: 'Soap', amount: 100, method: 'Cash', receipt: '' })).toBe(201)
    for (const [m, p] of [['PUT', '/api/admin/capital'], ['GET', '/api/admin/people'], ['PUT', '/api/admin/roles'], ['PUT', '/api/admin/rooms'], ['PUT', '/api/admin/site'], ['GET', '/api/admin/log'], ['DELETE', '/api/admin/bookings/payments/pay-abcdef12']]) expect(await code(m, p, c, {})).toBe(403)
  })
  it('lets a Cashier handle money but not verify it or change bookings', async () => {
    const c = await as('cashier')
    expect(await code('POST', '/api/admin/zreadings', c, { date: '2026-12-14', float: 100, counted: 100, note: '' })).toBe(201)
    expect(await code('GET', '/api/admin/bookings', c)).toBe(200)
    expect(await code('PUT', '/api/admin/payments/verify', c, { inquiryId: 'stay-aaaaaaaaaaaa', on: true })).toBe(403)
    expect(await code('PUT', '/api/admin/bookings/price', c, { key: 'stay-aaaaaaaaaaaa', amount: 100 })).toBe(403)
    expect(await code('GET', '/api/admin/log', c)).toBe(403)
    expect(await code('GET', '/api/admin/finance', c)).toBe(200) // Excel download needs it
  })
  it('keeps Housekeeping to rooms to clean and stock', async () => {
    const c = await as('housekeeping')
    expect(await code('GET', '/api/staff/housekeeping', c)).toBe(200)
    expect(await code('GET', '/api/staff/stock', c)).toBe(200)
    for (const p of ['/api/staff/inquiries', '/api/staff/calendar', '/api/admin/bookings', '/api/admin/expenses', '/api/admin/finance']) expect(await code('GET', p, c)).toBe(403)
  })
  it('lets an Auditor read everything and change nothing', async () => {
    const c = await as('auditor'), row = await inquiry()
    for (const p of ['/api/staff/inquiries', '/api/staff/calendar', '/api/admin/finance', '/api/admin/bookings', '/api/admin/payments', '/api/admin/expenses', '/api/admin/reports', '/api/admin/log', '/api/staff/stock', '/api/staff/housekeeping', `/api/staff/inquiries/${row.id}/payments`]) expect(await code('GET', p, c)).toBe(200)
    expect(await code('POST', `/api/staff/inquiries/${row.id}/payments`, c, { date: '2026-12-14', amount: 500, method: 'Cash' })).toBe(403)
    expect(await code('POST', '/api/admin/expenses', c, { date: '2026-12-10', scope: '', category: 'Supplies', description: 'Soap', amount: 100, method: 'Cash', receipt: '' })).toBe(403)
    expect(await code('PUT', `/api/staff/inquiries/${row.id}/messenger-name`, c, { name: 'x' })).toBe(403)
    expect(await code('POST', '/api/admin/zreadings', c, { date: '2026-12-14', float: 1, counted: 1, note: '' })).toBe(403)
    expect(await code('PUT', '/api/staff/housekeeping', c, { roomId: 'twin', date: '2026-12-14', status: 'clean' })).toBe(403)
  })
  it('tells the web app what the signed-in person may do', async () => {
    const c = await as('manager')
    const me = (await (await call('GET', '/api/staff/me', undefined, c)).json() as any).user
    expect(me.job).toBe('manager'); expect(me.grants.verify).toBe('edit'); expect(me.grants.log).toBe('none')
    const owner = (await (await call('GET', '/api/staff/me')).json() as any).user
    expect(owner.job).toBeNull(); expect(owner.grants.log).toBe('edit')
  })
})

describe('nobody verifies their own entries', () => {
  it('refuses a Manager who recorded the money, accepts another person, and leaves owners free but logged', async () => {
    const c = await as('manager'), key = 'stay-aaaaaaaaaaaa'
    await repo.putSetting('ledger', { [key]: { cents: 100000, by: 'x', at: 1, manual: { guest: 'Ana', roomId: 'twin', from: '2026-12-20', to: '2026-12-22', note: '' } } }, null)
    expect(await code('POST', '/api/admin/bookings/payments', c, { key, date: '2026-12-14', amount: 500, method: 'Cash', note: '' })).toBe(201)
    const own = await call('PUT', '/api/admin/payments/verify', { inquiryId: key, on: true }, c)
    expect(own.status).toBe(409); expect(((await own.json()) as any).error).toBe('own-entry')
    expect(await code('PUT', '/api/admin/payments/verify', '', { inquiryId: key, on: true })).toBe(401)
    expect(await code('PUT', '/api/admin/payments/verify', cookie, { inquiryId: key, on: true })).toBe(200) // an owner
    expect(repo.auditLog.some((a) => a.action === 'payment.verify')).toBe(true)
  })
})

describe('the owner edits the checklist', () => {
  it('saves only differences, applies them at once, and refuses odd values', async () => {
    const before = await (await call('GET', '/api/admin/roles')).json() as any
    expect(before.grants.front.balances).toBe('none')
    const next = { ...before.grants, front: { ...before.grants.front, balances: 'view', dashboard: 'edit' } }
    expect(await code('PUT', '/api/admin/roles', cookie, { front: { ...before.grants.front, balances: 'view' }, manager: { ...before.grants.manager, verify: 'none' } })).toBe(200)
    const c = await as('front')
    expect(await code('GET', '/api/admin/bookings', c)).toBe(200)
    const saved = await repo.setting('role_perms', {}) as any
    expect(saved).toEqual({ front: { balances: 'view' }, manager: { verify: 'none' } })
    const m = await as('manager'); expect(await code('PUT', '/api/admin/payments/verify', m, { inquiryId: 'stay-aaaaaaaaaaaa', on: true })).toBe(403)
    expect(await code('PUT', '/api/admin/roles', cookie, { front: { ...next.front, balances: 'maybe' } })).toBe(400)
    expect(await code('PUT', '/api/admin/roles', cookie, { janitor: {} })).toBe(400)
    // a view-only area can never be made editable
    await call('PUT', '/api/admin/roles', { front: { ...before.grants.front, dashboard: 'edit' } })
    const g = (await (await call('GET', '/api/admin/roles')).json() as any).grants
    expect(g.front.dashboard).toBe('view') // a view-only area is clamped when saved...
    const me = (await (await call('GET', '/api/staff/me', undefined, await as('front'))).json() as any).user
    expect(me.grants.dashboard).toBe('view') // ...and when applied
  })
  it('records every owner change and every refused attempt', async () => {
    await call('PUT', '/api/admin/capital', { amount: 100000, since: '2026-01-01', note: '' })
    expect(repo.auditLog.some((a) => a.action === 'activity' && a.target === 'PUT /api/admin/capital' && (a.detail as any).role === 'super')).toBe(true)
    const c = await as('front'); await call('GET', '/api/admin/bookings', undefined, c)
    expect(repo.auditLog.some((a) => a.action === 'access.denied' && a.target === 'GET /api/admin/bookings')).toBe(true)
  })
})

describe('people with jobs', () => {
  it('sets a job on an admin, never on an owner, and rejects unknown jobs', async () => {
    const id = joyId(), mara = repo.profiles.find((p) => p.username === 'mara')!.id
    const set = (pid: string, job: string) => call('PATCH', `/api/admin/people/${pid}`, { job })
    expect((await set(id, 'cashier')).status).toBe(200)
    expect(repo.profiles.find((p) => p.id === id)!.job).toBe('cashier')
    expect((await set(id, 'janitor')).status).toBe(400)
    expect((await set(mara, 'manager')).status).toBe(400)
    const list = (await (await call('GET', '/api/admin/people')).json() as any).people
    expect(list.find((p: any) => p.id === id).job).toBe('cashier'); expect(list.find((p: any) => p.id === mara).job).toBeNull()
  })
})
