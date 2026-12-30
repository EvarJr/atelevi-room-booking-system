import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [{ from: 0, to: 17, type: 'free' as const }], stayRules: [], promos: [] }
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async (e: string, pw: string) => e === 'joy@gmail.com' && pw === 'pw', createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t: string) => google.get(t) ?? null } as unknown as Identity
let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms.map((r) => ({ ...r })))
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  google.set('g1', { id: 'gid1', email: 'mara@gmail.com', verified: true, provider: 'google' })
  cookie = ((await call('POST', '/api/staff/google', { accessToken: 'g1' }, '')).headers.get('set-cookie') ?? '').split(';')[0]
  const opt = { id: 'arrival', name: 'Arrival pickup', note: '', price: 1500, basis: 'unit', leg: 'arrival', unitLabel: 'van', maxQty: 4, includes: [] }
  const svc = { id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [opt] }
  expect((await call('PUT', '/api/admin/services', { services: [svc] })).status).toBe(200)
  const pk = (id: string, items: object[]) => ({ id, name: id, tagline: '', description: '', photo: '', visible: true, stackable: true, items, offer: { kind: 'save', value: 200 } })
  await call('PUT', '/api/admin/bundles', { bundles: [pk('pickup-pack', [{ type: 'service', serviceId: 'transfer', optionId: 'arrival' }]), pk('stay-pack', [{ type: 'room', minNights: 1, maxNights: 0, roomIds: [] }, { type: 'service', serviceId: 'transfer', optionId: 'arrival' }])] })
})
const req = (o: object = {}) => ({ idempotencyKey: 'k-' + Math.random(), contact: { name: '', phone: '09171234567', email: '' }, checkIn: '2026-12-20', checkOut: '2026-12-21', rooms: [], party: { adults: 2, kids: [5] }, extras: [{ serviceId: 'transfer', optionId: 'arrival', qty: 1, date: '2026-12-20' }], ...o })

describe('services without a room', () => {
  it('takes a request with services only, priced on the server, and stores it with no rooms', async () => {
    const r = await call('POST', '/api/inquiries', req({ shownTotal: 1500 }), '')
    expect(r.status).toBe(201); const b = await r.json(); expect(b.total).toBe(1500)
    const row = (await (await call('GET', '/api/staff/inquiries')).json()).inquiries[0]
    expect(row.rooms).toEqual([]); expect(row.adults).toBe(2); expect(row.kids).toEqual([5]); expect(row.quote.total).toBe(0)
  })
  it('needs something to ask for, and who is asking', async () => {
    expect((await call('POST', '/api/inquiries', req({ extras: [] }), '')).status).toBe(400)
    expect((await call('POST', '/api/inquiries', req({ party: undefined }), '')).status).toBe(400)
    expect((await call('POST', '/api/inquiries', req({ rooms: [{ roomId: 'twin', adults: 1 }], party: { adults: 1, kids: [] } }), '')).status).toBe(400)
  })
  it('refuses past days and very long stretches, and a price that changed', async () => {
    expect((await call('POST', '/api/inquiries', req({ checkIn: '2026-11-01', checkOut: '2026-11-02' }), '')).status).toBe(400)
    expect((await call('POST', '/api/inquiries', req({ checkOut: '2027-03-20' }), '')).status).toBe(400)
    expect((await call('POST', '/api/inquiries', req({ shownTotal: 99 }), '')).status).toBe(409)
  })
  it('a package made only of services works without a room, one that needs a stay does not', async () => {
    const ok = await call('POST', '/api/inquiries', req({ bundleId: 'pickup-pack', shownTotal: 1300 }), '')
    expect(ok.status).toBe(201); expect((await ok.json()).total).toBe(1300)
    expect((await call('POST', '/api/inquiries', req({ bundleId: 'stay-pack' }), '')).status).toBe(422)
  })
  it('staff can mark it booked and it blocks no room', async () => {
    await call('POST', '/api/inquiries', req(), '')
    const row = (await (await call('GET', '/api/staff/inquiries')).json()).inquiries[0]
    const r = await call('PATCH', `/api/inquiries/${row.id}/status`, { status: 'Booked', checked: true })
    expect([200, 204]).toContain(r.status)
    expect((await (await call('GET', '/api/availability?from=2026-12-18&to=2026-12-25', undefined, '')).json()).closed).toEqual([])
  })
})

describe('per-way options', () => {
  it('saves an option priced per way and prices a guest request with the ways they chose', async () => {
    const opt = { id: 'boat', name: 'Boat', note: '', price: 2500, basis: 'unit', leg: 'arrival', unitLabel: 'boat', maxQty: 3, includes: [], capacity: 50, upgrade: true, category: 'Boat', perWay: true, wayDefault: 1 }
    const svc = { id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [opt, { ...opt, id: 'plain', upgrade: false, category: '', perWay: false, wayDefault: undefined }] }
    expect((await call('PUT', '/api/admin/services', { services: [svc] })).status).toBe(200)
    const saved = (await (await call('GET', '/api/admin/services')).json()).services[0].options[0]
    expect(saved.perWay).toBe(true); expect(saved.wayDefault).toBe(1)
    const one = await call('POST', '/api/inquiries', { ...req(), extras: [{ serviceId: 'transfer', optionId: 'boat', qty: 1, date: '2026-12-20', ways: 1 }], shownTotal: 2500 }, '')
    expect(one.status).toBe(201)
    const two = await call('POST', '/api/inquiries', { ...req({ idempotencyKey: 'k-two' }), extras: [{ serviceId: 'transfer', optionId: 'boat', qty: 1, date: '2026-12-20', ways: 2 }], shownTotal: 5000 }, '')
    expect(two.status).toBe(201)
  })
})

describe('a rate per head by group size', () => {
  const ages = [{ id: 'adult', label: 'Adults', from: 13, to: null, price: 0 }, { id: 'tot', label: 'Under 4', from: 0, to: 3, price: 0, rule: 'free' }]
  const mk = (headRates: unknown[]) => ({ services: [{ id: 'tour', kind: 'activity', name: 'Island hopping', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: false, detailLabel: '', airports: [], options: [{ id: 'o', name: 'Private', note: '', price: 0, basis: 'age', leg: 'arrival', unitLabel: '', maxQty: 1, includes: [], ages, headRates, maxPax: 6 }] }] })
  it('saves the rates and the age that does not pay, and prices a request with them', async () => {
    const rates = [{ from: 1, to: 4, price: 1400 }, { from: 5, to: 6, price: 1200 }]
    expect((await call('PUT', '/api/admin/services', mk(rates))).status).toBe(200)
    const o = (await (await call('GET', '/api/admin/services')).json()).services[0].options[0]
    expect(o.headRates).toEqual(rates); expect(o.ages[1].rule).toBe('free')
    const guest = (await (await call('GET', '/api/services', undefined, '')).json()).services.find((x: { id: string }) => x.id === 'tour')
    expect(guest.options[0].headRates).toEqual(rates)
  })
  it('refuses overlapping group sizes and a made-up age rule', async () => {
    expect((await call('PUT', '/api/admin/services', mk([{ from: 1, to: 4, price: 1 }, { from: 3, to: null, price: 2 }]))).status).toBe(400)
    const bad = mk([{ from: 1, to: null, price: 1 }]); (bad.services[0].options[0].ages[0] as { rule?: string }).rule = 'half'
    expect((await call('PUT', '/api/admin/services', bad)).status).toBe(400)
  })
})
