import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'

const settings = { version: 3, rooms: [{ id: 'a', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1000, 2: 1200 } }, { id: 'b', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 2000 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }
const rooms = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase() + ' room', floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async () => false, createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t: string) => google.get(t) ?? null } as never
let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms.map((r) => ({ ...r })))
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  google.set('g-mara', { id: 'gid-mara', email: 'mara@gmail.com', verified: true, provider: 'google' })
  cookie = ((await call('POST', '/api/staff/google', { accessToken: 'g-mara' }, '')).headers.get('set-cookie') ?? '').split(';')[0]
})

// stay 20 to 26 Dec (6 nights): room a for 3 nights then room b for 3 nights
const chain = (slot = 0, first = 'a', second = 'b', mid = '2026-12-23') => [{ roomId: first, adults: 2, slot, from: '2026-12-20', to: mid }, { roomId: second, adults: 2, slot, from: mid, to: '2026-12-26' }]
const inq = (o: object = {}) => ({ idempotencyKey: 'k-' + Math.random(), checkIn: '2026-12-20', checkOut: '2026-12-26', rooms: chain(), contact: { name: '', phone: '09171234567', email: '' }, ...o })
const on = (minNights = 2) => call('PUT', '/api/admin/split', { on: true, minNights })

describe('room by room booking', () => {
  it('is off until a super admin turns it on, and guests can read the setting', async () => {
    expect((await (await call('GET', '/api/booking', undefined, '')).json()).split).toEqual({ on: false, minNights: 2 })
    expect((await call('POST', '/api/inquiries', inq(), '')).status).toBe(422)
    expect((await on(3)).status).toBe(200)
    expect((await (await call('GET', '/api/booking', undefined, '')).json()).split).toEqual({ on: true, minNights: 3 })
  })
  it('only a super admin can change it', async () => {
    expect((await call('PUT', '/api/admin/split', { on: true, minNights: 2 }, '')).status).toBeGreaterThanOrEqual(400)
    expect((await call('PUT', '/api/admin/split', { on: true, minNights: 99 })).status).toBe(400)
  })
  it('takes a split inquiry, prices each room for its own nights and stores the pieces', async () => {
    await on()
    const total = 3 * 1200 + 3 * 2000
    const r = await call('POST', '/api/inquiries', inq({ shownTotal: total }), ''); expect(r.status).toBe(201)
    const row = repo.inquiries[0]
    expect(row.rooms.map((x) => [x.roomId, x.from, x.to])).toEqual([['a', '2026-12-20', '2026-12-23'], ['b', '2026-12-23', '2026-12-26']])
    expect(row.adults).toBe(2); expect(row.quote.total).toBe(total)    // the same two guests, counted once
  })
  it('refuses gaps, short pieces and a price the guest did not see', async () => {
    await on(3)
    expect((await call('POST', '/api/inquiries', inq({ rooms: chain(0, 'a', 'b', '2026-12-21') }), '')).status).toBe(422) // 1 night piece, minimum is 3
    expect((await call('POST', '/api/inquiries', inq({ rooms: [chain()[0]] }), '')).status).toBe(422)                      // does not reach check-out
    expect((await call('POST', '/api/inquiries', inq({ shownTotal: 5 }), '')).status).toBe(409)
    expect((await call('POST', '/api/inquiries', inq({ rooms: [{ roomId: 'a', adults: 2, from: '2026-12-20', to: '2026-12-23' }] }), '')).status).toBe(400) // nights without a slot
  })
  it('checks each piece against the nights that room is free', async () => {
    await on(); repo.blocks.push({ roomId: 'b', checkIn: '2026-12-24', checkOut: '2026-12-25' })
    expect((await call('POST', '/api/inquiries', inq(), '')).status).toBe(409)
    expect((await call('POST', '/api/inquiries', inq({ rooms: chain(0, 'a', 'b', '2026-12-25').slice(0, 1).concat([{ roomId: 'b', adults: 2, slot: 0, from: '2026-12-25', to: '2026-12-26' }]) }), '')).status).toBe(201)
  })
  it('books only the nights of each piece, so the other nights stay open for others', async () => {
    await on(); await call('POST', '/api/inquiries', inq(), ''); const id = repo.inquiries[0].id
    await repo.setStatus(id, 'Booked', 'x')
    expect(repo.blocks.map((b) => [b.roomId, b.checkIn, b.checkOut])).toEqual([['a', '2026-12-20', '2026-12-23'], ['b', '2026-12-23', '2026-12-26']])
    // another guest can take room b for the first three nights, and room a for the last three
    expect((await call('POST', '/api/inquiries', inq({ rooms: chain(0, 'b', 'a') }), '')).status).toBe(201)
    await repo.setStatus(id, 'Replied', 'x'); expect(repo.blocks).toEqual([])  // un-booking frees every piece
  })
  it('two rooms for a family, each moving on its own', async () => {
    await on()
    const rooms2 = [...chain(0, 'a', 'b'), ...chain(1, 'b', 'a')]
    const r = await call('POST', '/api/inquiries', inq({ rooms: rooms2 }), ''); expect(r.status).toBe(201)
    expect(repo.inquiries[0].adults).toBe(4)
    expect(repo.inquiries[0].quote.total).toBe(2 * (3 * 1200 + 3 * 2000))
  })
  it('does not let staff change the rooms of a split inquiry', async () => {
    await on(); await call('POST', '/api/inquiries', inq(), ''); const id = repo.inquiries[0].id
    const r = await call('PATCH', `/api/staff/inquiries/${id}/selection`, { checkIn: '2026-12-20', checkOut: '2026-12-26', rooms: [{ roomId: 'a', adults: 2 }], note: 'x' })
    expect(r.status).toBe(409); expect((await r.json()).error).toBe('split')
  })
})

describe('room by room with identical rooms and several rooms', () => {
  it('two requested rooms may both start in the same room type, each on its own real room', async () => {
    const s2 = { ...settings, rooms: [{ ...settings.rooms[0], units: ['a2'] }, { ...settings.rooms[1], units: ['b2'] }] }
    const r2 = [...rooms, { id: 'a2', name: 'A room', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'b2', name: 'B room', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
    repo = new MemoryRepository({ version: 3, settings: s2 as never }, r2.map((r) => ({ ...r })))
    handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
    await repo.putSetting('split_stay', { on: true, minNights: 2 }, null as never)
    const rs = [...chain(0, 'a', 'b'), ...chain(1, 'a2', 'b2')]
    const r = await call('POST', '/api/inquiries', inq({ rooms: rs }), '')
    expect(r.status).toBe(201)
    expect(repo.inquiries[0].rooms.map((x) => x.roomId).sort()).toEqual(['a', 'a2', 'b', 'b2'])
  })
})
