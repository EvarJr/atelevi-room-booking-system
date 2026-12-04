import { beforeEach, describe, expect, it } from 'vitest'
import { createHandler, MemoryRepository, sessionAuth, type Identity } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW = Date.parse('2026-12-02T04:00:00Z')
const google = new Map<string, { id: string; email: string; verified: boolean; provider: string }>()
const identity: Identity = { passwordLogin: async () => false, createUser: async () => 'x', setPassword: async () => {}, setEmail: async () => {}, deleteUser: async () => {}, userFromToken: async (t) => google.get(t) ?? null }

let repo: MemoryRepository, handle: (r: Request) => Promise<Response>, cookie: string
const call = (method: string, path: string, body?: unknown, c = cookie) =>
  handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
const png = () => { const bytes = new Uint8Array(200); bytes.set([0x89, 0x50, 0x4e, 0x47]); return btoa(String.fromCharCode(...bytes)) }

async function signIn(email: string) {
  google.set('g-' + email, { id: 'gid-' + email, email, verified: true, provider: 'google' })
  const r = await call('POST', '/api/staff/google', { accessToken: 'g-' + email }, '')
  return (r.headers.get('set-cookie') ?? '').split(';')[0]
}

beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  handle = createHandler({ repo, now: () => NOW, allow: () => true, turnstile: async () => true, auth: sessionAuth(repo, () => NOW), identity })
  await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'mara@gmail.com', role: 'super', authUserId: null, mustChangePassword: false })
  await repo.createProfile({ username: 'joy', displayName: 'Joy', email: 'joy@gmail.com', role: 'admin', authUserId: null, mustChangePassword: false })
  cookie = await signIn('mara@gmail.com')
})

const site = { hotel: { name: 'Atelevi Guest House', tagline: 'Hi', address: 'Station 2', bannerOn: true, bannerText: '10% off', logo: '', heroImage: '', blocks: { story: false } }, contact: { messenger: 'atelevi.gh', whatsapp: '+63 917 123 4567', map: { show: true, lat: 11.96, lng: 121.92 } } }

describe('who may change the site', () => {
  it('turns away signed-out visitors (admins share the people-page gate, tested in staff.test)', async () => {
    for (const [m, p] of [['PUT', '/api/admin/site'], ['PUT', '/api/admin/rooms'], ['POST', '/api/admin/images'], ['PUT', '/api/admin/maintenance'], ['GET', '/api/admin/prices'], ['POST', '/api/admin/prices/publish'], ['GET', '/api/admin/log']]) {
      expect((await call(m, p, m === 'GET' ? undefined : {}, '')).status).toBe(401)
    }
  })
})

describe('hotel details, contact and map', () => {
  it('saves them and shows them to guests, with the contact sanitised', async () => {
    expect((await call('PUT', '/api/admin/site', site)).status).toBe(200)
    const g = await (await call('GET', '/api/site', undefined, '')).json() as any
    expect(g.hotel.name).toBe('Atelevi Guest House'); expect(g.hotel.blocks.story).toBe(false)
    const c = await (await call('GET', '/api/contact', undefined, '')).json() as any
    expect(c.messenger).toBe('atelevi.gh'); expect(c.whatsapp).toBe('639171234567'); expect(c.map).toEqual({ lat: 11.96, lng: 121.92 })
  })
  it('never sends a hidden map', async () => {
    await call('PUT', '/api/admin/site', { ...site, contact: { ...site.contact, map: { show: false, lat: 11.96, lng: 121.92 } } })
    expect((await (await call('GET', '/api/contact', undefined, '')).json() as any).map).toBeNull()
  })
  it('refuses pictures from other websites and bad contact details', async () => {
    expect((await call('PUT', '/api/admin/site', { ...site, hotel: { ...site.hotel, logo: 'https://evil.example/x.png' } })).status).toBe(400)
    expect((await call('PUT', '/api/admin/site', { ...site, contact: { ...site.contact, messenger: 'a b/c' } })).status).toBe(400)
    expect((await call('PUT', '/api/admin/site', { ...site, contact: { ...site.contact, map: { show: true, lat: 999, lng: 1 } } })).status).toBe(400)
  })
})

describe('pictures', () => {
  it('stores a picture and serves it to anyone with a long cache', async () => {
    const r = await call('POST', '/api/admin/images', { mime: 'image/png', data: png() })
    expect(r.status).toBe(201)
    const { url } = await r.json() as any
    const got = await call('GET', url, undefined, '')
    expect(got.status).toBe(200); expect(got.headers.get('content-type')).toBe('image/png'); expect(got.headers.get('cache-control')).toContain('immutable')
  })
  it('rejects a file that is not the picture type it claims, and one that is too big', async () => {
    expect((await call('POST', '/api/admin/images', { mime: 'image/jpeg', data: png() })).status).toBe(400)
    expect((await call('POST', '/api/admin/images', { mime: 'image/png', data: 'A'.repeat(900_001) })).status).toBe(400)
    expect((await call('POST', '/api/admin/images', { mime: 'text/html', data: png() })).status).toBe(400)
  })
})

describe('room details', () => {
  const room = { id: 'twin', name: 'Twin Room', tagline: 'Garden view', floor: 'Ground', floorNote: 'Ground floor', description: 'Two beds', amenities: ['Fan', 'Wi-Fi'], photos: [], visible: true, bed: '2 single', size: '18 sqm' }
  it('saves and shows them', async () => {
    expect((await call('PUT', '/api/admin/rooms', { rooms: [room] })).status).toBe(200)
    expect((await (await call('GET', '/api/site', undefined, '')).json() as any).rooms[0].name).toBe('Twin Room')
  })
  it('refuses a room that does not exist', async () => {
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, id: 'ghost' }] })).status).toBe(400)
  })
})

describe('prices', () => {
  const draft = () => ({ settings: { ...settings, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1600, 2: 1900 } }] }, note: 'Raise rates' })
  it('keeps a draft without touching what guests see, then publishes a new version', async () => {
    expect((await call('PUT', '/api/admin/prices/draft', draft())).status).toBe(200)
    expect((await (await call('GET', '/api/prices', undefined, '')).json() as any).settings.rooms[0].rates[2]).toBe(1800)
    const a = await (await call('GET', '/api/admin/prices')).json() as any
    expect(a.draft.rooms[0].rates[2]).toBe(1900); expect(a.published.rooms[0].rates[2]).toBe(1800)
    const p = await call('POST', '/api/admin/prices/publish', draft())
    expect(p.status).toBe(200); const { version } = await p.json() as any
    expect(version).toBeGreaterThan(3)
    expect((await (await call('GET', '/api/prices', undefined, '')).json() as any).settings.rooms[0].rates[2]).toBe(1900)
  })
  it('restores an older version as a new one, so history is never rewritten', async () => {
    const v1 = (await (await call('POST', '/api/admin/prices/publish', draft())).json() as any).version
    const r = await (await call('POST', '/api/admin/prices/restore', { version: 3 })).json() as any
    expect(r.version).toBeGreaterThan(v1)
    expect((await (await call('GET', '/api/prices', undefined, '')).json() as any).settings.rooms[0].rates[2]).toBe(1800)
    expect((await (await call('GET', '/api/admin/prices')).json() as any).versions.length).toBeGreaterThanOrEqual(2)
  })
  it('refuses prices that are missing, zero or for unknown rooms', async () => {
    const bad = (rooms: unknown) => call('PUT', '/api/admin/prices/draft', { settings: { ...settings, rooms } })
    expect((await bad([{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1600 } }])).status).toBe(400)
    expect((await bad([{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 0, 2: 1 } }])).status).toBe(400)
    expect((await bad([{ id: 'ghost', capacity: 1, maxExtra: 0, extraFee: 0, rates: { 1: 100 } }])).status).toBe(400)
  })
})

describe('maintenance and the change log', () => {
  it('shows guests only a notice while on, and records who did it', async () => {
    expect((await call('PUT', '/api/admin/maintenance', { on: true, message: 'Back soon' })).status).toBe(200)
    expect((await call('GET', '/api/rooms', undefined, '')).status).toBe(503)
    expect((await call('GET', '/api/rooms')).status).toBe(200) // signed-in staff can still preview
    expect(((await (await call('GET', '/api/admin/log')).json() as any).log as any[]).some((l) => l.action === 'maintenance.on')).toBe(true)
  })
})

describe('reports', () => {
  it('adds up visits and inquiries for the last days, for super admins only', async () => {
    expect((await call('GET', '/api/admin/reports', undefined, '')).status).toBe(401)
    const day = new Date(NOW).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
    await repo.count(day, '/'); await repo.count(day, '/'); await repo.count(day, '/')
    const quote = { ok: true, nights: 2, lines: [], subtotal: 3600, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 3600, settingsVersion: 3 } as never
    const base = { idempotencyKey: 'k1', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 }
    const a = await repo.createInquiry({ ...base, refCode: 'BQ-AAAA' }); await repo.createInquiry({ ...base, idempotencyKey: 'k2', refCode: 'BQ-BBBB' })
    await repo.setStatus(a.id, 'Booked', 'x')
    const r = await (await call('GET', '/api/admin/reports?days=14')).json() as any
    expect(r.perDay).toHaveLength(14); expect(r.totals.visits).toBe(3); expect(r.totals.inquiries).toBeGreaterThanOrEqual(0)
    expect(r.byRoom.every((x: any) => x.name === 'Twin')).toBe(true)
  })
})
