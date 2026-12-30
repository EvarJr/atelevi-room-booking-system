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
const svc = (o: object = {}) => ({ id: 'transfer', kind: 'transfer', name: 'Transfer', tagline: '', description: '', photo: '', visible: true, askDate: true, askTime: true, detailLabel: '', airports: ['Caticlan Airport'], options: [opt()], ...o })
const inq = (o: object = {}) => ({ idempotencyKey: 'k-' + Math.random(), checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }], shownTotal: 3600, contact: { name: '', phone: '09171234567', email: '' }, ...o })

describe('the services catalog', () => {
  it('only a super admin can read or save it', async () => {
    const joy = ((await call('POST', '/api/staff/login', { username: 'joy', password: 'pw', turnstileToken: 't' }, '')).headers.get('set-cookie') ?? '').split(';')[0]
    expect((await call('PUT', '/api/admin/services', { services: [] }, joy)).status).toBe(403)
    expect((await call('GET', '/api/admin/services', undefined, joy)).status).toBe(403)
    expect((await call('PUT', '/api/admin/services', { services: [] }, '')).status).toBe(401)
  })
  it('a whole-group price saved before caps existed still saves, as one cap for any group', async () => {
    expect((await call('PUT', '/api/admin/services', { services: [svc({ options: [opt({ basis: 'flat', price: 2000, leg: undefined })] })] })).status).toBe(200)
    const o = (await (await call('GET', '/api/services', undefined, '')).json()).services[0].options[0]
    expect(o.caps).toHaveLength(1); expect(o.caps[0].price).toBe(2000)
  })
  it('keeps the frame shape chosen for a picture, and refuses an unknown one', async () => {
    expect((await call('PUT', '/api/admin/services', { services: [svc({ photoRatio: '4 / 3' })] })).status).toBe(200)
    expect((await (await call('GET', '/api/services', undefined, '')).json()).services[0].photoRatio).toBe('4 / 3')
    expect((await call('PUT', '/api/admin/services', { services: [svc({ photoRatio: '7 / 1' })] })).status).toBe(400)
  })
  it('keeps where a picture is placed and how far it is zoomed, within bounds', async () => {
    expect((await call('PUT', '/api/admin/services', { services: [svc({ photoFocus: { x: 30, y: 140, z: 2.5 } })] })).status).toBe(200)
    const g = await (await call('GET', '/api/services', undefined, '')).json()
    expect(g.services[0].photoFocus).toEqual({ x: 30, y: 100, z: 2.5 })
    expect((await call('PUT', '/api/admin/services', { services: [svc({ photoFocus: { x: 50, y: 50, z: 1 } })] })).status).toBe(200)
    expect((await (await call('GET', '/api/services', undefined, '')).json()).services[0].photoFocus).toEqual({ x: 50, y: 50 })
    const r = await call('PUT', '/api/admin/services', { services: [svc({ photo: '/api/img/123e4567-e89b-12d3-a456-426614174000', photoFocus: { x: 42, y: 61, z: 1.3000000000000003 } })] })
    expect([r.status, await r.text()]).toEqual([200, expect.any(String)])
    expect((await call('PUT', '/api/admin/services', { services: [svc({ photoFocus: { x: 'a', y: 1 } })] })).status).toBe(400)
  })
  it('guests see visible services only, with the prices', async () => {
    expect((await call('PUT', '/api/admin/services', { services: [svc(), svc({ id: 'secret', name: 'Hidden', visible: false })] })).status).toBe(200)
    const g = await (await call('GET', '/api/services', undefined, '')).json()
    expect(g.services.map((s: { id: string }) => s.id)).toEqual(['transfer'])
    expect(g.services[0].options[0].price).toBe(1500)
  })
  it('rejects bad catalogs', async () => {
    for (const bad of [{ services: [svc(), svc()] }, { services: [svc({ kind: 'spa' })] }, { services: [svc({ options: [opt({ basis: 'free' })] })] }, { services: [svc({ options: [opt({ price: -1 })] })] }, { services: [svc({ id: 'Bad Id' })] }, { services: [svc({ options: [opt(), opt()] })] }, { services: [svc({ photo: 'http://evil.example/x.png' })] }, { services: [svc({ extra: 1 })] }]) {
      expect((await call('PUT', '/api/admin/services', bad)).status).toBe(400)
    }
  })
  it('is logged', async () => {
    await call('PUT', '/api/admin/services', { services: [svc()] })
    expect((await (await call('GET', '/api/admin/log')).json()).log.some((e: { action: string }) => e.action === 'services.edit')).toBe(true)
  })
})

describe('an inquiry with extra services', () => {
  beforeEach(async () => { await call('PUT', '/api/admin/services', { services: [svc()] }) })
  const pick = (o: object = {}) => ({ serviceId: 'transfer', optionId: 'arrival', qty: 2, date: '2026-12-20', time: '14:30', airport: 'Caticlan Airport', flight: '5J 123', ...o })

  it('prices them on the server and stores them with the inquiry', async () => {
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick()], shownTotal: 3600 + 3000 }), '')
    expect(r.status).toBe(201)
    const b = await r.json()
    expect(b.total).toBe(6600); expect(b.quote.total).toBe(3600); expect(b.quote.extras.total).toBe(3000)
    const list = await (await call('GET', '/api/staff/inquiries')).json()
    expect(list.inquiries[0].quote.extras.lines[0]).toMatchObject({ service: 'Transfer', option: 'Arrival pickup', qty: 2, amount: 3000, time: '14:30', flight: '5J 123' })
  })
  it('a total that leaves out the extras is a price change', async () => {
    const r = await call('POST', '/api/inquiries', inq({ extras: [pick()], shownTotal: 3600 }), '')
    expect(r.status).toBe(409); expect((await r.json()).grandTotal).toBe(6600)
  })
  it('ignores any price the page sends and refuses what is not on offer', async () => {
    expect((await call('POST', '/api/inquiries', inq({ extras: [{ ...pick(), price: 1 }] }), '')).status).toBe(400)
    const unknown = await call('POST', '/api/inquiries', inq({ extras: [pick({ optionId: 'nope' })], shownTotal: 3600 }), '')
    expect(unknown.status).toBe(422); expect((await unknown.json()).error).toBe('bad-extras')
    expect((await call('POST', '/api/inquiries', inq({ extras: [pick({ date: '2026-12-30' })] }), '')).status).toBe(422)
  })
  it('a hidden service cannot be booked even if the id is known', async () => {
    await call('PUT', '/api/admin/services', { services: [svc({ visible: false })] })
    expect((await call('POST', '/api/inquiries', inq({ extras: [pick()] }), '')).status).toBe(422)
  })
  it('later catalog changes never change an old inquiry', async () => {
    await call('POST', '/api/inquiries', inq({ extras: [pick()], shownTotal: 6600 }), '')
    await call('PUT', '/api/admin/services', { services: [svc({ options: [opt({ price: 9999 })] })] })
    const list = await (await call('GET', '/api/staff/inquiries')).json()
    expect(list.inquiries[0].quote.extras.total).toBe(3000)
  })
  it('an inquiry without extras is unchanged', async () => {
    const b = await (await call('POST', '/api/inquiries', inq(), '')).json()
    expect(b.total).toBe(3600); expect(b.quote.extras).toBeUndefined()
  })
  it('staff changing the guests keeps the extras and re-prices per-person ones', async () => {
    await call('PUT', '/api/admin/services', { services: [svc({ options: [opt(), opt({ id: 'tour', name: 'Tour', price: 800, basis: 'person', includes: [] })] })] })
    const b = await (await call('POST', '/api/inquiries', inq({ extras: [pick(), pick({ optionId: 'tour', qty: undefined, date: '2026-12-21' })], shownTotal: 3600 + 3000 + 1600 }), '')).json()
    expect(b.quote.extras.total).toBe(4600)
    const id = (await (await call('GET', '/api/staff/inquiries')).json()).inquiries[0].id
    const r = await call('PATCH', `/api/staff/inquiries/${id}/selection`, { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2, extra: 1 }] })
    expect(r.status).toBe(200)
    const q = (await r.json()).inquiry.quote
    expect(q.extras.lines.map((l: { amount: number }) => l.amount)).toEqual([3000, 2400])
    expect(q.extras.total).toBe(5400)
  })
})

describe('prices by age', () => {
  const bands = [{ id: 'adults', label: 'Adults', from: 6, to: null, price: 800 }, { id: 'kids', label: 'Kids (4-5 years old)', from: 4, to: 5, price: 400 }, { id: 'baby', label: 'Kids below 3', from: 0, to: 2, price: 0 }]
  const aged = (ages: object[] = bands) => svc({ options: [opt({ id: 'tour', name: 'Tour', basis: 'age', ages, unitLabel: '', maxQty: 1 })], askTime: false })
  it('saves age groups and shows them to guests', async () => {
    expect((await call('PUT', '/api/admin/services', { services: [aged()] })).status).toBe(200)
    const g = await (await call('GET', '/api/services', undefined, '')).json()
    expect(g.services[0].options[0].ages.map((a: { id: string }) => a.id)).toEqual(['adults', 'kids', 'baby'])
  })
  it('refuses overlapping groups, no groups, and a group that ends before it starts', async () => {
    for (const ages of [[], [{ ...bands[0], from: 3 }, bands[1]], [{ ...bands[1], from: 6, to: 4 }]]) expect((await call('PUT', '/api/admin/services', { services: [aged(ages)] })).status).toBe(400)
  })
  it('prices an inquiry by how many people are in each group', async () => {
    await call('PUT', '/api/admin/services', { services: [aged()] })
    const pick = { serviceId: 'transfer', optionId: 'tour', date: '2026-12-20', airport: 'Caticlan Airport', counts: { adults: 2, kids: 1 } }
    const r = await call('POST', '/api/inquiries', inq({ rooms: [{ roomId: 'twin', adults: 2, kids: [4] }], extras: [pick], shownTotal: 3600 + 2000 }), '')
    expect(r.status).toBe(201)
    const b = await r.json(); expect(b.quote.extras.total).toBe(2000); expect(b.quote.extras.lines[0].groups).toHaveLength(2)
    expect((await call('POST', '/api/inquiries', inq({ rooms: [{ roomId: 'twin', adults: 2, kids: [4] }], extras: [{ ...pick, counts: { adults: 9 } }] }), '')).status).toBe(422)
    expect((await call('POST', '/api/inquiries', inq({ extras: [{ ...pick, counts: { adults: 1, 'x y': 1 } }] }), '')).status).toBe(400)
  })
})

describe('group-size prices, transfer charges and upgrades', () => {
  const ages = [{ id: 'adults', label: 'Adults', from: 6, to: null, price: 500 }, { id: 'kids', label: 'Kids', from: 0, to: 5, price: 0 }]
  const aged = (sizes: object[]) => opt({ id: 'ride', basis: 'age', price: 0, ages, sizes })
  it('saves and returns them', async () => {
    const fees = { lateAfter: '19:00', lateFee: 300, foreignIdFee: 150 }
    const van = opt({ id: 'van', capacity: 10, upgrade: true, unitLabel: 'van' })
    const sizes = [{ from: 1, to: 2, prices: { adults: 700 } }, { from: 3, to: null, prices: { adults: 400 } }]
    const put = await call('PUT', '/api/admin/services', { services: [svc({ fees, options: [aged(sizes), van] })] }); expect(put.status).toBe(200)
    const got = (await (await call('GET', '/api/services', undefined, '')).json()).services[0]
    expect(got.fees).toEqual(fees); expect(got.options[0].sizes).toEqual(sizes); expect(got.options[1]).toMatchObject({ capacity: 10, upgrade: true })
  })
  it('keeps the category the super admin gave an option, and trims it', async () => {
    const put = await call('PUT', '/api/admin/services', { services: [svc({ options: [opt({ id: 'a', category: '  Caticlan ' }), opt({ id: 'b' })] })] }); expect(put.status).toBe(200)
    const got = (await (await call('GET', '/api/services', undefined, '')).json()).services[0]
    expect(got.options[0].category).toBe('Caticlan'); expect(got.options[1].category).toBeUndefined()
    const long = await call('PUT', '/api/admin/services', { services: [svc({ options: [opt({ id: 'a', category: 'x'.repeat(41) })] })] }); expect(long.status).toBe(400)
  })
  it('a whole-group option keeps its caps in order, shows its lowest price as the base price, and needs at least one cap', async () => {
    const boat = (caps?: object[]) => opt({ id: 'boat', basis: 'flat', unitLabel: '', maxQty: 1, price: 0, ...(caps ? { caps } : {}) })
    const ok = await call('PUT', '/api/admin/services', { services: [svc({ options: [boat([{ upTo: 8, price: 2500 }, { upTo: 4, price: 1500 }])] })] }); expect(ok.status).toBe(200)
    const got = (await (await call('GET', '/api/services', undefined, '')).json()).services[0].options[0]
    expect(got.caps).toEqual([{ upTo: 4, price: 1500 }, { upTo: 8, price: 2500 }]); expect(got.price).toBe(1500)
    expect((await call('PUT', '/api/admin/services', { services: [svc({ options: [boat()] })] })).status).toBe(200)
    expect((await call('PUT', '/api/admin/services', { services: [svc({ options: [boat([])] })] })).status).toBe(200)
    expect((await call('PUT', '/api/admin/services', { services: [svc({ options: [boat([{ upTo: 4, price: 1 }, { upTo: 4, price: 2 }])] })] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/services', { services: [svc({ options: [boat([{ upTo: 0, price: 1 }])] })] })).status).toBe(400)
  })
  it('rejects overlapping sizes, unknown groups and bad times', async () => {
    const fees = { lateAfter: '19:00', lateFee: 300, foreignIdFee: 150 }
    for (const bad of [
      svc({ options: [aged([{ from: 1, to: 4, prices: {} }, { from: 3, to: null, prices: {} }])] }),
      svc({ options: [aged([{ from: 1, to: 4, prices: { seniors: 1 } }])] }),
      svc({ options: [aged([{ from: 0, to: 4, prices: {} }])] }),
      svc({ fees: { ...fees, lateAfter: '7pm' } }),
      svc({ fees: { ...fees, lateFee: -5 } }),
    ]) expect((await call('PUT', '/api/admin/services', { services: [bad] })).status).toBe(400)
  })
})
