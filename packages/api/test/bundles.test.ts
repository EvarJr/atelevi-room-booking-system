import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [{ from: 0, to: 17, type: 'free' as const }], stayRules: [], promos: [], charges: [] }
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async (e: string, pw: string) => e === 'joy@gmail.com' && pw === 'pw', createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t: string) => google.get(t) ?? null } as unknown as Identity
let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
async function signIn(email: string) {
  google.set('g-' + email, { id: 'gid-' + email, email, verified: true, provider: 'google' })
  return ((await call('POST', '/api/staff/google', { accessToken: 'g-' + email }, '')).headers.get('set-cookie') ?? '').split(';')[0]
}
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms.map((r) => ({ ...r })))
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  await repo.createProfile({ username: 'joy', displayName: 'Joy', email: 'joy@gmail.com', role: 'admin', authUserId: null, mustChangePassword: false })
  cookie = await signIn('mara@gmail.com')
})
const opt = (o: object = {}) => ({ id: 'arrival', name: 'Arrival pickup', note: '', price: 1500, basis: 'unit', leg: 'arrival', unitLabel: 'van', maxQty: 4, includes: [], ...o })
const svc = (o: object = {}) => ({ id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [opt()], ...o })
const inq = (o: object = {}) => ({ idempotencyKey: 'k-' + Math.random(), checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }], contact: { name: '', phone: '09171234567', email: '' }, ...o })
const pack = (o: object = {}) => ({ id: 'welcome', name: 'Welcome package', tagline: 'Room and pickup', description: '', photo: '', visible: true, stackable: false,
  items: [{ type: 'room', minNights: 2, maxNights: 3, roomIds: [] }, { type: 'service', serviceId: 'transfer', optionId: 'arrival' }], offer: { kind: 'save', value: 500 }, ...o })
const pick = { serviceId: 'transfer', optionId: 'arrival', qty: 1, date: '2026-12-20' }

describe('packages (room + services at a saving)', () => {
  beforeEach(async () => { await call('PUT', '/api/admin/services', { services: [svc()] }); await call('PUT', '/api/admin/bundles', { bundles: [pack()] }) })

  it('only a super admin saves them, and bad ones are refused', async () => {
    const joy = ((await call('POST', '/api/staff/login', { username: 'joy', password: 'pw', turnstileToken: 't' }, '')).headers.get('set-cookie') ?? '').split(';')[0]
    expect((await call('PUT', '/api/admin/bundles', { bundles: [] }, joy)).status).toBe(403)
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ offer: { kind: 'percent', value: 150 } })] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack(), pack()] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ items: [{ type: 'room', minNights: 4, maxNights: 2, roomIds: [] }] })] })).status).toBe(400)
    expect((await (await call('GET', '/api/admin/log')).json()).log.some((e: { action: string }) => e.action === 'bundles.edit')).toBe(true)
  })
  it('guests see visible packages whose services still exist, and nothing hidden', async () => {
    expect((await (await call('GET', '/api/services', undefined, '')).json()).bundles.map((b: { id: string }) => b.id)).toEqual(['welcome'])
    await call('PUT', '/api/admin/services', { services: [svc({ visible: false })] })
    expect((await (await call('GET', '/api/services', undefined, '')).json()).bundles).toEqual([])
  })
  it('a package room must be free for the whole stay: one taken night refuses it', async () => {
    repo.blocks.push({ roomId: 'twin', checkIn: '2026-12-21', checkOut: '2026-12-22' }) // the second night of 20 to 22
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 3600 + 1500 - 500 }), '')
    expect(r.status).toBe(409); expect((await r.json()).rooms).toEqual(['twin']); expect(repo.inquiries).toHaveLength(0)
  })
  it('the server takes the saving off and stores it with the inquiry', async () => {
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 3600 + 1500 - 500 }), '')
    expect(r.status).toBe(201); const b = await r.json()
    expect(b.total).toBe(4600); expect(b.quote.extras.adjustments).toEqual([{ id: 'bundle:welcome', label: 'Package saving: Welcome package', amount: -500 }])
    const row = (await (await call('GET', '/api/staff/inquiries')).json()).inquiries[0]
    expect(row.total + row.quote.extras.total).toBe(4600)
  })
  it('keeps the per-person split with the inquiry, but only when it adds up to the real total', async () => {
    const share = { adults: { count: 2, each: 2300, amount: 4600 }, kids: [] }
    const ok = await (await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 4600, bundleShare: share }), '')).json()
    expect(ok.quote.extras.package).toEqual({ id: 'welcome', name: 'Welcome package', adults: share.adults, kids: [], saving: 500, percent: expect.any(Number) })
    const off = await (await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 4600, bundleShare: { adults: { count: 2, each: 1000, amount: 2000 }, kids: [] } }), '')).json()
    expect(off.quote.extras.package).toBeUndefined()
    const wrong = await (await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 4600, bundleShare: { adults: { count: 3, each: 1534, amount: 4600 }, kids: [] } }), '')).json()
    expect(wrong.quote.extras.package).toBeUndefined()
  })
  it('a total that leaves out the saving is a price change', async () => {
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 5100 }), '')
    expect(r.status).toBe(409); expect((await r.json()).grandTotal).toBe(4600)
  })
  it('refuses a booking that does not have what the package needs', async () => {
    const short = await call('POST', '/api/inquiries', inq({ checkOut: '2026-12-21', extras: [pick] , bundleId: 'welcome' }), '')
    expect(short.status).toBe(422); expect(await short.json()).toMatchObject({ error: 'bad-bundle', reason: ['Stay 2 to 3 nights'] })
    const noService = await call('POST', '/api/inquiries', inq({ bundleId: 'welcome' }), '')
    expect(noService.status).toBe(422)
    expect((await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'nope' }), '')).status).toBe(422)
  })
  it('a saving per person on the room and the services, with no overall saving, is taken off for each guest', async () => {
    const items = [{ type: 'room', minNights: 2, maxNights: 3, roomIds: [], perHead: 50 }, { type: 'service', serviceId: 'transfer', optionId: 'arrival', perHead: 100 }]
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ items, offer: { kind: 'none', value: 0 } })] })).status).toBe(200)
    const guest = (await (await call('GET', '/api/services', undefined, '')).json()).bundles[0]
    expect(guest.items.map((i: { perHead?: number }) => i.perHead)).toEqual([50, 100]); expect(guest.offer).toEqual({ kind: 'none', value: 0 })
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick], bundleId: 'welcome', shownTotal: 3600 + 1500 - 300 }), '')
    expect(r.status).toBe(201); const b = await r.json()
    expect(b.quote.extras.adjustments).toEqual([{ id: 'bundle:welcome', label: 'Package saving: Welcome package', amount: -300 }])
  })
  it('a package with no saving at all, or a negative per-person amount, is refused', async () => {
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ offer: { kind: 'none', value: 0 } })] })).status).toBe(400)
    const bad = [{ type: 'room', minNights: 2, maxNights: 3, roomIds: [], perHead: -5 }, { type: 'service', serviceId: 'transfer', optionId: 'arrival' }]
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ items: bad })] })).status).toBe(400)
  })
  it('choose one free activity: the guest picks, the server prices the pick and takes it off', async () => {
    const tour = svc({ id: 'tour', kind: 'activity', name: 'Tours', options: [opt({ id: 'a', name: 'Island hopping', price: 900, basis: 'person', unitLabel: '', maxQty: 1 }), opt({ id: 'b', name: 'ATV ride', price: 1200, basis: 'person', unitLabel: '', maxQty: 1 })] })
    const put = await call('PUT', '/api/admin/services', { services: [svc(), tour] }); expect([put.status, JSON.stringify(await put.json())]).toEqual([200, expect.anything()])
    const choice = { type: 'choice', id: 'act', label: 'Choose 1 free activity', free: true, options: [{ serviceId: 'tour', optionId: 'a' }, { serviceId: 'tour', optionId: 'b' }] }
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ items: [{ type: 'room', minNights: 2, maxNights: 3, roomIds: [] }, choice], offer: { kind: 'none', value: 0 } })] })).status).toBe(200)
    const shown = (await (await call('GET', '/api/services', undefined, '')).json()).bundles[0]
    expect(shown.items[1]).toMatchObject({ type: 'choice', free: true })
    const b = { extras: [{ serviceId: 'tour', optionId: 'b', date: '2026-12-20' }], bundleId: 'welcome', bundleChoices: { act: 'tour/b' } }
    const r = await call('POST', '/api/inquiries', inq({ ...b, shownTotal: 3600 }), '')
    expect(r.status).toBe(201); expect((await r.json()).quote.extras.adjustments).toEqual([{ id: 'bundle:welcome', label: 'Package saving: Welcome package', amount: -2400 }])
    // no activity chosen: the package does not fit
    const none = await call('POST', '/api/inquiries', inq({ bundleId: 'welcome' }), ''); expect(none.status).toBe(422)
    // a malformed choice is refused
    expect((await call('POST', '/api/inquiries', inq({ ...b, bundleChoices: { act: 'nonsense' } }), '')).status).toBe(400)
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ items: [{ type: 'choice', id: 'x', label: 'Pick', options: [] }] })] })).status).toBe(400)
  })

  it('keeps the shape and placement of a package picture and refuses nonsense', async () => {
    const framed = pack({ photoRatio: '4 / 3', photoFocus: { x: 30, y: 60, z: 1.4 } })
    expect((await call('PUT', '/api/admin/bundles', { bundles: [framed] })).status).toBe(200)
    const got = await (await call('GET', '/api/admin/bundles')).json() as { bundles: { photoRatio?: string; photoFocus?: { x: number; y: number; z?: number } }[] }
    expect(got.bundles[0]).toMatchObject({ photoRatio: '4 / 3', photoFocus: { x: 30, y: 60, z: 1.4 } })
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ photoRatio: '9 / 1' })] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/bundles', { bundles: [pack({ photoFocus: { x: 'left', y: 1 } })] })).status).toBe(400)
  })
})
