import { hashCredit } from '../src/credit'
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

describe('who may change the site', () => {
  it('turns away signed-out visitors (admins share the people-page gate, tested in staff.test)', async () => {
    for (const [m, p] of [['PUT', '/api/admin/site'], ['PUT', '/api/admin/rooms'], ['POST', '/api/admin/images'], ['PUT', '/api/admin/maintenance'], ['GET', '/api/admin/prices'], ['POST', '/api/admin/prices/publish'], ['GET', '/api/admin/log']]) {
      expect((await call(m, p, m === 'GET' ? undefined : {}, '')).status).toBe(401)
    }
  })
})

describe('home page highlights', () => {
  const hl = [{ icon: 'wind', title: 'Cool rooms', text: 'with air-con' }, { icon: 'pin', title: 'Station 2', text: '' }]
  it('saves them and shows them to guests', async () => {
    expect((await call('PUT', '/api/admin/site', { ...site, hotel: { ...site.hotel, highlights: hl } })).status).toBe(200)
    const g = await (await call('GET', '/api/site', undefined, '')).json() as any
    expect(g.hotel.highlights).toEqual(hl)
  })
  it('refuses unknown icons, empty titles and more than four', async () => {
    const put = (highlights: unknown) => call('PUT', '/api/admin/site', { ...site, hotel: { ...site.hotel, highlights } })
    expect((await put([{ icon: 'skull', title: 'x', text: '' }])).status).toBe(400)
    expect((await put([{ icon: 'wind', title: '', text: '' }])).status).toBe(400)
    expect((await put(Array(5).fill(hl[0]))).status).toBe(400)
    expect((await put([{ icon: 'wind', title: 'x'.repeat(41), text: '' }])).status).toBe(400)
  })
})

describe('Explore the hotel words', () => {
  const ex = { heroEyebrow: '', heroTitle: 'Hello', heroText: '', heroButton: 'Book', story: { title: 'Story', text: 'Line one\nLine two' }, amenities: { title: 'Rooms', items: ['Wi-Fi'] }, location: { title: 'Where', chips: [{ icon: 'compass', text: '5 min' }] }, dining: { title: 'Eat', text: '', chips: [] }, activities: { title: 'Do', items: [] }, tips: { title: 'Tips', items: ['A', 'B'] }, rules: { title: 'Rules', items: ['No smoking'] } }
  const put = (explore: unknown) => call('PUT', '/api/admin/site', { ...site, hotel: { ...site.hotel, explore } })
  it('saves it and shows it to guests', async () => {
    expect((await put(ex)).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json() as any).hotel.explore)).toMatchObject(ex)
  })
  it('saves the home page Good to know questions and refuses empty or too many', async () => {
    const faq = { eyebrow: 'Good to know', title: 'Before you pack', items: [{ q: 'Is there parking?', a: 'No, but a tricycle can fetch you.' }] }
    expect((await put({ ...ex, faq })).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json() as any).hotel.explore.faq)).toEqual(faq)
    expect((await put({ ...ex, faq: { ...faq, items: [{ q: '', a: 'x' }] } })).status).toBe(400)
    expect((await put({ ...ex, faq: { ...faq, items: Array(13).fill(faq.items[0]) } })).status).toBe(400)
    expect((await put({ ...ex, faq: { ...faq, items: [{ q: 'a', a: 'x'.repeat(501) }] } })).status).toBe(400)
  })
  it('refuses a missing title, unknown icon, unknown field and too many rows', async () => {
    expect((await put({ ...ex, heroTitle: '' })).status).toBe(400)
    expect((await put({ ...ex, location: { title: 'x', chips: [{ icon: 'skull', text: 'a' }] } })).status).toBe(400)
    expect((await put({ ...ex, extra: 1 })).status).toBe(400)
    expect((await put({ ...ex, tips: { title: 'x', items: Array(21).fill('a') } })).status).toBe(400)
    expect((await put({ ...ex, story: { title: 'x', text: 'a'.repeat(801) } })).status).toBe(400)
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
  it('keeps a 360 walk-through, drops arrows that lead nowhere, and refuses links to other sites', async () => {
    const A = '/api/img/11111111-1111-1111-1111-111111111111', Bp = '/api/img/22222222-2222-2222-2222-222222222222'
    const tour = [
      { id: 'bed', name: 'Bed area', photo: A, links: [{ to: 'bath', yaw: 40.26, pitch: -3 }, { to: 'ghost', yaw: 0, pitch: 0 }, { to: 'bed', yaw: 1, pitch: 1 }] },
      { id: 'bath', name: '', photo: Bp, links: [] },
    ]
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, tour }] })).status).toBe(200)
    const got = ((await (await call('GET', '/api/site', undefined, '')).json()) as any).rooms[0].tour
    expect(got.map((x: any) => x.id)).toEqual(['bed', 'bath'])
    expect(got[0].links).toEqual([{ to: 'bath', yaw: 40.3, pitch: -3 }])   // the arrow to a spot that is not there, and to itself, are gone
    expect(got[1].name).toBe('Spot 2')
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, tour: [{ id: 'x', name: 'x', photo: 'https://evil.example/p.jpg', links: [] }] }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, tour: [{ id: 'x', name: 'x', photo: '', links: [] }] }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, tour: Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, name: 's', photo: A, links: [] })) }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, tour: [] }] })).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json()) as any).rooms[0].tour).toBeUndefined()
  })
  it('refuses a room that does not exist', async () => {
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, id: 'ghost' }] })).status).toBe(400)
  })
  it('keeps how each photo is placed, clamped, in the same order as the photos', async () => {
    const photos = ['/assets/a.jpg', '/assets/b.jpg']
    const put = (focus: unknown) => call('PUT', '/api/admin/rooms', { rooms: [{ ...room, photos, focus }] })
    expect((await put([{ x: 20, y: 80.256, z: 2 }, null])).status).toBe(200)
    const got = (await (await call('GET', '/api/site', undefined, '')).json() as any).rooms[0]
    expect(got.focus).toEqual([{ x: 20, y: 80.26, z: 2 }, null])
    expect((await put([{ x: 500, y: -4, z: 9 }, null])).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json() as any).rooms[0].focus)[0]).toEqual({ x: 100, y: 0, z: 3 })
    expect((await put([{ x: 10, y: 10, z: 0.1 }, null])).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json() as any).rooms[0].focus)[0]).toEqual({ x: 10, y: 10, z: 0.2 })
    expect((await put([{ x: 'a', y: 1 }])).status).toBe(400)
    expect((await put([{ x: 1, y: 1, bad: 1 }])).status).toBe(400)
  })
  it('lets a super admin write the Google title and description, and nobody else', async () => {
    const got = await (await call('GET', '/api/admin/search-listing')).json() as any
    expect(got.listing).toEqual({}); expect(got.auto['/'].title).toContain('Rooms, Tours & Transfers'); expect(got.limits.title).toBe(70)
    expect((await call('PUT', '/api/admin/search-listing', { listing: { '/': { title: ' My title ', description: 'My text' }, '/rooms': { title: '', description: '' } } })).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/search-listing')).json()) as any).listing).toEqual({ '/': { title: 'My title', description: 'My text' } })
    expect((await call('PUT', '/api/admin/search-listing', { listing: { '/secret': { title: 'x' } } })).status).toBe(400)
    expect((await call('PUT', '/api/admin/search-listing', { listing: { '/': { title: 'x'.repeat(71) } } })).status).toBe(400)
    expect((await call('PUT', '/api/admin/search-listing', { listing: { '/': { title: 5 } } })).status).toBe(400)
  })
  it('keeps which rooms take pets, and only true is stored', async () => {
    const site = async () => (await (await call('GET', '/api/site', undefined, '')).json() as any).rooms
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, pets: true }] })).status).toBe(200)
    expect((await site())[0].pets).toBe(true)
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, pets: false }] })).status).toBe(200)
    expect((await site())[0].pets).toBeUndefined()
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, pets: 'yes' }] })).status).toBe(400)
  })
  it('keeps a badge colour as #rrggbb and rejects anything else', async () => {
    const site = async () => (await (await call('GET', '/api/site', undefined, '')).json() as any).rooms
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: 'New', badgeColor: '#FF2BD6' }] })).status).toBe(200)
    expect((await site())[0].badgeColor).toBe('#ff2bd6')
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: 'New', badgeColor: 'red' }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: 'New', badgeColor: '' }] })).status).toBe(200)
    expect((await site())[0].badgeColor).toBeUndefined()
  })

  it('keeps a badge, trimmed and short', async () => {
    const site = async () => (await (await call('GET', '/api/site', undefined, '')).json() as any).rooms
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: ' Popular choice ' }] })).status).toBe(200)
    expect((await site())[0].badge).toBe('Popular choice')
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: '   ' }] })).status).toBe(200)
    expect((await site())[0].badge).toBeUndefined()
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, badge: 'x'.repeat(25) }] })).status).toBe(400)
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

describe('demand report', () => {
  it('lists each inquiry\'s dates, with no names or messages, for signed-in staff only', async () => {
    expect((await call('GET', '/api/admin/demand', undefined, '')).status).toBe(401)
    const quote = { ok: true, nights: 2, lines: [], subtotal: 3600, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 3600, settingsVersion: 3 } as never
    await repo.createInquiry({ idempotencyKey: 'dm1', refCode: 'BQ-DEMA', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [5], rooms: [{ roomId: 'twin', adults: 2 }], request: 'Maria Cruz 0917 secret', quote, priceVersion: 3 })
    const r = await (await call('GET', '/api/admin/demand')).json() as any
    expect(r.inquiries.find((q: any) => q.refCode === 'BQ-DEMA')).toMatchObject({ checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: 1 })
    expect(JSON.stringify(r)).not.toContain('Maria'); expect(JSON.stringify(r)).not.toContain('0917')
  })
})

describe('guest activity', () => {
  const V = 'abc12345xyz', send = (events: object[], cookie?: string, visitor = V) => call('POST', '/api/activity', { visitor, events }, cookie)
  it('keeps a word for where the guest came from, and nothing else about it', async () => {
    const post = (src: unknown, visitor: string) => call('POST', '/api/activity', { visitor, events: [{ kind: 'page', page: 'home' }], src }, '')
    expect((await post('facebook', 'srcfb12345')).status).toBe(200)
    expect((await post('https://evil.example/?x=1', 'srcbad1234')).status).toBe(200)   // not a word: the visit is kept, the source is not
    expect((await call('POST', '/api/activity', { visitor: 'srcodd1234', events: [{ kind: 'page', page: 'home' }], src: 'x', extra: 1 }, '')).status).toBe(400)
    const g = await (await call('GET', '/api/admin/activity?days=30')).json() as any
    const bySrc = Object.fromEntries(g.report.sources.map((x: any) => [x.src, x.visitors]))
    expect(bySrc.facebook).toBe(1); expect(bySrc.unknown).toBeGreaterThanOrEqual(1)
    expect(JSON.stringify(g)).not.toContain('evil.example')
    expect(g.report.byHour).toHaveLength(24)
  })
  it('keeps a guest\'s searches, rooms and pages, and shows staff only totals without names', async () => {
    expect((await send([{ kind: 'page', page: 'home' }, { kind: 'search', checkIn: '2026-12-25', checkOut: '2026-12-28', adults: 2, kids: 1, rooms: 1 }, { kind: 'room_view', roomId: 'twin' }, { kind: 'room_pick', roomId: 'twin' }], '')).status).toBe(200)
    expect((await send([{ kind: 'search', checkIn: '2027-03-01', checkOut: '2027-03-03', adults: 2 }])).status).toBe(200)   // a signed-in staff member: labelled as admin
    const g = await (await call('GET', '/api/admin/activity?days=30')).json() as any
    expect(g.report.visitors).toBe(1); expect(g.report.topDates).toEqual([{ date: '2026-12-25', n: 1 }]); expect(g.report.rooms).toEqual([{ roomId: 'twin', viewed: 1, picked: 1 }])
    expect((await send([{ kind: 'no_rooms', checkIn: '2026-12-25', checkOut: '2026-12-28', adults: 2, kids: 1, rooms: 1 }], '', 'full1234full')).status).toBe(200)
    expect((await call('POST', '/api/activity', { visitor: 'full1234full', events: [{ kind: 'no_rooms', checkIn: 'bad' }] }, '')).status).toBe(400)
    const nr = await (await call('GET', '/api/admin/activity?days=30')).json() as any
    expect(nr.report.noRooms).toEqual([{ checkIn: '2026-12-25', checkOut: '2026-12-28', n: 1 }])   // the dates wanted when no room was free
    expect(nr.report.journeys.find((j: any) => j.searches.some((x: any) => x.none))).toBeTruthy()
    expect((await send([{ kind: 'page', page: 'home' }, { kind: 'search', checkIn: '2026-12-25', checkOut: '2026-12-26', adults: 2 }, { kind: 'page', page: 'review' }, { kind: 'price', page: 'results', total: 4200 }, { kind: 'price', page: 'review', total: 5100 }], '', 'price1234price')).status).toBe(200)
    expect((await call('POST', '/api/activity', { visitor: 'price1234price', events: [{ kind: 'price', page: 'home', total: 1 }] }, '')).status).toBe(400)   // only results and review carry a price
    const pr = await (await call('GET', '/api/admin/activity?days=30')).json() as any
    expect(pr.report.stoppedAt).toContainEqual({ page: 'review', label: 'Review and send', n: 1 }); expect(pr.report.reviewTotal).toEqual({ median: 5100, n: 1 })
    expect(pr.report.journeys.find((j: any) => j.price.total === 5100)).toMatchObject({ leftAt: 'review', price: { from: 4200, total: 5100 } })
    expect((await send([{ kind: 'search', checkIn: '2026-12-25', checkOut: '2026-12-26', adults: 2 }, { kind: 'send_try' }, { kind: 'send_fail', reason: 'network' }, { kind: 'send_try' }, { kind: 'send_fail', reason: 'check-slow' }], '', 'stuck1234stuck')).status).toBe(200)
    expect((await call('POST', '/api/activity', { visitor: 'stuck1234stuck', events: [{ kind: 'send_fail', reason: 'made-up' }] }, '')).status).toBe(400)
    const sf = await (await call('GET', '/api/admin/activity?days=30')).json() as any
    expect(sf.report.sendTrouble).toMatchObject({ pressed: 1, stuck: 1 }); expect(sf.report.sendTrouble.reasons.map((x: any) => x.reason).sort()).toEqual(['check-slow', 'network'])
    expect(sf.report.journeys.find((j: any) => j.tries === 2)).toMatchObject({ problems: ['network', 'check-slow'], sent: false })
    const td = await (await call('GET', '/api/admin/activity?days=0')).json() as any   // today, from midnight Philippine time
    expect(td.days).toBe(0); expect(td.report.visitors).toBe(4)
    const a = await (await call('GET', '/api/admin/activity?days=30&staff=only')).json() as any
    expect(a.report.visitors).toBe(1); expect(a.report.journeys[0].staff).toBe(true); expect(a.report.topDates[0].date).toBe('2027-03-01')
  })
  it('refuses anything that is not a plain, valid report, and cannot be called by anyone to read', async () => {
    expect((await send([{ kind: 'search', checkIn: '2026-12-28', checkOut: '2026-12-25', adults: 2 }], '')).status).toBe(400)
    expect((await send([{ kind: 'page', page: '/staff/admin' }], '')).status).toBe(400)
    expect((await send([{ kind: 'room_view', roomId: '<script>' }], '')).status).toBe(400)
    expect((await send([{ kind: 'page', page: 'home', name: 'Maria' }], '')).status).toBe(400)
    expect((await send([{ kind: 'page', page: 'home' }], '', 'x')).status).toBe(400)
    expect((await send(Array.from({ length: 26 }, () => ({ kind: 'page', page: 'home' })), '')).status).toBe(400)
    expect((await call('GET', '/api/admin/activity', undefined, '')).status).toBe(401)
    expect((await call('GET', '/api/admin/activity', undefined, await adminCookie())).status).toBe(403)   // an admin cannot read it
  })
  it('a guest cannot claim to be staff', async () => {
    await send([{ kind: 'page', page: 'home' }], '')
    expect(((await (await call('GET', '/api/admin/activity?staff=only')).json()) as any).report.visitors).toBe(0)
  })
  it('deletes what is older than the keeping time', async () => {
    await repo.addActivity([{ kind: 'page', page: 'home', at: Date.now() - 100 * 86_400_000, visitor: 'oldvisitor1', staff: false }])
    await repo.pruneActivity(Date.now() - 90 * 86_400_000)
    expect(await repo.activitySince(0, 100)).toEqual([])
  })
})

describe('developer credit', () => {
  const PASS = 'test-credit-pass-1', SALT = '00112233445566778899aabbccddeeff'
  const put = (b: object) => call('PUT', '/api/admin/credit', b)
  const seed = async () => repo.putSetting('credit', { label: 'Developed by Test', url: '', salt: SALT, hash: await hashCredit(PASS, SALT) }, null as never)
  it('shows guests only the name and link, and nothing when no link is set', async () => {
    await seed()
    const g = await (await call('GET', '/api/credit', undefined, '')).json() as any
    expect(g).toEqual({ label: 'Developed by Test', url: '' }); expect(JSON.stringify(g)).not.toContain('hash')
  })
  it('changes the link only with the right password, and never stores the password as text', async () => {
    await seed()
    expect((await put({ password: 'wrong', label: 'X', url: 'https://x.dev' })).status).toBe(403)
    expect(((await (await call('GET', '/api/credit', undefined, '')).json()) as any).url).toBe('')
    expect((await put({ password: PASS, label: 'Dev Evar', url: 'javascript:alert(1)' })).status).toBe(400)
    const ok = await put({ password: PASS, label: 'Dev Evar', url: 'evar.dev/me' }); expect(ok.status).toBe(200)
    expect(((await (await call('GET', '/api/credit', undefined, '')).json()) as any)).toEqual({ label: 'Dev Evar', url: 'https://evar.dev/me' })
    expect(JSON.stringify(await repo.setting('credit', null))).not.toContain(PASS)
  })
  it('can change the password, then only the new one works', async () => {
    await seed()
    expect((await put({ password: PASS, label: 'A', url: 'https://a.dev', newPassword: 'short' })).status).toBe(400)
    expect((await put({ password: PASS, label: 'A', url: 'https://a.dev', newPassword: 'another-pass-22' })).status).toBe(200)
    expect((await put({ password: PASS, label: 'B', url: 'https://b.dev' })).status).toBe(403)
    expect((await put({ password: 'another-pass-22', label: 'B', url: 'https://b.dev' })).status).toBe(200)
  })
  it('locks editing after five wrong passwords, even for the right one', async () => {
    await seed()
    for (let i = 0; i < 5; i++) await put({ password: 'nope' + i, label: 'X', url: '' })
    expect((await put({ password: PASS, label: 'X', url: '' })).status).toBe(429)
  })
  it('is for signed-in super admins only', async () => {
    await seed()
    expect((await put({ password: PASS, label: 'X', url: '' }).then(() => call('PUT', '/api/admin/credit', { password: PASS, label: 'X', url: '' }, ''))).status).toBe(401)
  })
})

describe('hotels over the API', () => {
  const hotel = { name: 'Sunset Palms Hotel', area: 'Station 1', address: 'Beachfront', description: 'Quiet', stars: 4, photo: '', mode: 'request', markupPct: 12.5, markupFixed: 100, contact: { person: 'Ana', phone: '0917', email: 'a@x.ph' }, notes: 'Confirm by 5pm', active: true, sortOrder: 1 }
  const asHotel = (id: string, method: string, path: string, body?: unknown, c = cookie) => handle(new Request('http://x' + path, { method, headers: { 'content-type': 'application/json', 'x-hotel': id, ...(c ? { cookie: c, 'x-atelevi': '1' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }))
  beforeEach(async () => { await call('PUT', '/api/admin/multi-hotel', { on: true }) })
  it('switched off, the site is exactly the one-hotel site: other hotels cannot be reached and guests see only Atelevi', async () => {
    await call('POST', '/api/admin/hotels', hotel)
    expect((await asHotel('sunset-palms-hotel', 'GET', '/api/rooms', undefined, '')).status).toBe(200)
    expect((await call('PUT', '/api/admin/multi-hotel', { on: true }, await adminCookie())).status).toBe(403)
    expect((await call('PUT', '/api/admin/multi-hotel', { on: false })).status).toBe(200)
    const list = (await (await call('GET', '/api/hotels', undefined, '')).json() as any)
    expect(list.enabled).toBe(false); expect(list.hotels.map((h: any) => h.id)).toEqual(['atelevi'])
    const rooms = ((await (await asHotel('sunset-palms-hotel', 'GET', '/api/rooms', undefined, '')).json()) as any).rooms
    expect(rooms.map((r: any) => r.id)).toEqual(['twin', 'family'])
    expect((await call('GET', '/api/admin/hotels')).status).toBe(200)
    await call('PUT', '/api/admin/multi-hotel', { on: true })
    expect(((await (await call('GET', '/api/hotels', undefined, '')).json()) as any).hotels).toHaveLength(2)
  })
  it('only owners add a hotel, and the web address is made from its name', async () => {
    expect((await call('POST', '/api/admin/hotels', hotel, '')).status).toBe(401)
    expect((await call('POST', '/api/admin/hotels', hotel, await adminCookie())).status).toBe(403)
    const r = await call('POST', '/api/admin/hotels', hotel)
    expect(r.status).toBe(201); expect(((await r.json()) as any).hotel.id).toBe('sunset-palms-hotel')
    expect((await call('POST', '/api/admin/hotels', hotel)).status).toBe(409)
    expect((await call('POST', '/api/admin/hotels', { ...hotel, mode: 'maybe' })).status).toBe(400)
    expect((await call('POST', '/api/admin/hotels', { ...hotel, name: 'Other', photo: 'https://evil.example/x.png' })).status).toBe(400)
  })
  it('guests see only hotels that are switched on, and never the rate markup, contacts or notes', async () => {
    await call('POST', '/api/admin/hotels', hotel); await call('POST', '/api/admin/hotels', { ...hotel, name: 'Hidden Inn', active: false })
    const list = (await (await call('GET', '/api/hotels', undefined, '')).json() as any).hotels
    expect(list.map((h: any) => h.id)).toEqual(['atelevi', 'sunset-palms-hotel'])
    expect(JSON.stringify(list)).not.toMatch(/markup|contact|notes|Confirm by/)
    expect((await asHotel('hidden-inn', 'GET', '/api/rooms', undefined, '')).status).toBe(404)
    expect((await asHotel('nope', 'GET', '/api/rooms', undefined, '')).status).toBe(404)
  })
  it('each hotel answers with its own rooms, prices and inquiries', async () => {
    await call('POST', '/api/admin/hotels', hotel)
    const sun = (await (await asHotel('sunset-palms-hotel', 'GET', '/api/rooms', undefined, '')).json() as any).rooms
    expect(sun).toEqual([]); expect(((await (await call('GET', '/api/rooms', undefined, '')).json()) as any).rooms.map((r: any) => r.id)).toEqual(['twin', 'family'])
    const q = await asHotel('sunset-palms-hotel', 'GET', '/api/prices', undefined, ''); expect(((await q.json()) as any).settings.rooms).toEqual([])
    expect((await asHotel('sunset-palms-hotel', 'POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }, '')).status).toBe(200)
    expect((await asHotel('sunset-palms-hotel', 'GET', '/api/staff/inquiries', undefined)).status).toBe(200)
  })
  it('a hotel sells at its net rate plus the markup, and the offers list shows rooms left and the lowest price', async () => {
    await call('POST', '/api/admin/hotels', { ...hotel, mode: 'live', markupPct: 10, markupFixed: 50 })
    const b = repo.forHotel('sunset-palms-hotel')
    await b.addRoom({ id: 'sunset-palms-hotel--deluxe', name: 'Deluxe', capacity: 2, maxExtra: 0 })
    const settings = { version: 0, rooms: [{ id: 'sunset-palms-hotel--deluxe', capacity: 2, maxExtra: 0, extraFee: 0, rates: { 1: 1000, 2: 1000 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }
    await b.publishPrices(settings as any, 'start', 'nobody')
    const stay = { checkIn: '2026-12-20', checkOut: '2026-12-22' }
    const sell = (await (await asHotel('sunset-palms-hotel', 'GET', '/api/prices', undefined, '')).json() as any).settings.rooms[0].rates[2]
    expect(sell).toBe(1150)                      // 1000 + 10% + 50
    const q = (await (await asHotel('sunset-palms-hotel', 'POST', '/api/quote', { ...stay, rooms: [{ roomId: 'sunset-palms-hotel--deluxe', adults: 2 }] }, '')).json() as any).quote
    expect(q.total).toBe(2300)
    expect(JSON.stringify(await (await call('GET', '/api/hotels/offers?checkIn=2026-12-20&checkOut=2026-12-22&adults=2', undefined, '')).json())).not.toMatch(/markup|1000/)
    const o = ((await (await call('GET', '/api/hotels/offers?checkIn=2026-12-20&checkOut=2026-12-22&adults=2', undefined, '')).json()) as any).offers.find((x: any) => x.id === 'sunset-palms-hotel')
    expect(o).toMatchObject({ freeRooms: 1, from: 2300, nights: 2 })
    await b.replaceSheetBlocks?.([{ roomId: 'sunset-palms-hotel--deluxe', checkIn: '2026-12-20', checkOut: '2026-12-22' }] as any)
    const o2 = ((await (await call('GET', '/api/hotels/offers?checkIn=2026-12-20&checkOut=2026-12-22&adults=2', undefined, '')).json()) as any).offers.find((x: any) => x.id === 'sunset-palms-hotel')
    expect(o2.freeRooms).toBe(0); expect(o2.from).toBeNull()
  })
  it('the offers list is empty while several hotels is off', async () => {
    await call('PUT', '/api/admin/multi-hotel', { on: false })
    const r = (await (await call('GET', '/api/hotels/offers?checkIn=2026-12-20&checkOut=2026-12-22&adults=2', undefined, '')).json()) as any
    expect(r).toEqual({ enabled: false, offers: [] })
  })
  it('the inquiries list can cover every hotel, and says which hotel each is for', async () => {
    await call('POST', '/api/admin/hotels', hotel)
    await repo.forHotel('sunset-palms-hotel').createInquiry({ idempotencyKey: 'h1', refCode: 'BQ-HOTL', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [], quote: { ok: true, nights: 2, lines: [], subtotal: 0, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 0, settingsVersion: 1 } as any, priceVersion: 1 })
    const own = ((await (await call('GET', '/api/staff/inquiries')).json()) as any).inquiries.map((i: any) => i.refCode)
    const all = ((await (await call('GET', '/api/staff/inquiries?all=1')).json()) as any).inquiries
    expect(own).not.toContain('BQ-HOTL'); expect(all.find((i: any) => i.refCode === 'BQ-HOTL').hotelId).toBe('sunset-palms-hotel')
    await call('PUT', '/api/admin/multi-hotel', { on: false })
    expect(((await (await call('GET', '/api/staff/inquiries?all=1')).json()) as any).inquiries.map((i: any) => i.refCode)).not.toContain('BQ-HOTL')
  })
  it('another hotel has its own room list, own room ids, own prices and own packages, starting empty, and sends inquiries to the agency contact', async () => {
    await call('POST', '/api/admin/hotels', hotel)
    await repo.putSetting('contact', { messenger: 'atelevi.guesthouse' }, null)
    const r = await asHotel('sunset-palms-hotel', 'POST', '/api/admin/rooms', { name: 'Twin', capacity: 2, maxExtra: 0, extraFee: 0, rate: 2500, sheetName: '' })
    expect(r.status).toBe(201); const id = ((await r.json()) as any).id
    expect(id).toBe('sunset-palms-hotel--twin')
    // the first hotel also has a Twin: both exist, apart
    expect(((await (await call('GET', '/api/rooms', undefined, '')).json()) as any).rooms.map((x: any) => x.id)).toContain('twin')
    expect(((await (await asHotel('sunset-palms-hotel', 'GET', '/api/rooms', undefined, '')).json()) as any).rooms.map((x: any) => x.id)).toEqual(['sunset-palms-hotel--twin'])
    const pr = (await (await asHotel('sunset-palms-hotel', 'GET', '/api/prices', undefined, '')).json() as any).settings.rooms
    expect(pr.map((x: any) => x.id)).toEqual(['sunset-palms-hotel--twin'])
    expect(((await (await call('GET', '/api/prices', undefined, '')).json()) as any).settings.rooms.map((x: any) => x.id)).not.toContain('sunset-palms-hotel--twin')
    expect((await asHotel('sunset-palms-hotel', 'GET', '/api/admin/packages')).status).toBeLessThan(500)
    const c = (await (await asHotel('sunset-palms-hotel', 'GET', '/api/contact', undefined, '')).json()) as any
    expect(c.messenger).toBe('atelevi.guesthouse')
  })
  it('the first hotel cannot be switched off, and editing keeps the web address', async () => {
    expect((await call('PUT', '/api/admin/hotels/atelevi', { ...hotel, name: 'Atelevi Guest House', active: false })).status).toBe(409)
    await call('POST', '/api/admin/hotels', hotel)
    const r = await call('PUT', '/api/admin/hotels/sunset-palms-hotel', { ...hotel, name: 'Sunset Palms Resort', markupPct: 20 })
    const h = ((await r.json()) as any).hotel; expect(h.id).toBe('sunset-palms-hotel'); expect(h.name).toBe('Sunset Palms Resort'); expect(h.markupPct).toBe(20)
  })
})

describe("changing what a guest picked", () => {
  const stay = { checkIn: '2026-12-20', checkOut: '2026-12-22' }
  let id: string
  beforeEach(async () => {
    const quote = (await call('POST', '/api/quote', { ...stay, rooms: [{ roomId: 'twin', adults: 2 }] }, '').then((r) => r.json()) as any).quote
    const row = await repo.createInquiry({ idempotencyKey: 'k1', refCode: 'BQ-AAAA', ...stay, adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 })
    id = row.id
  })
  const patch = (b: unknown, c = cookie) => call('PATCH', `/api/staff/inquiries/${id}/selection`, b, c)

  it('shows the selection with the inquiry', async () => {
    const v = await (await call('GET', `/api/staff/inquiries/${id}`)).json() as any
    expect(v.inquiry.selection).toEqual([{ roomId: 'twin', adults: 2 }])
  })
  it('adds a room, reprices it, and writes the change to the history', async () => {
    const r = await patch({ ...stay, rooms: [{ roomId: 'twin', adults: 2 }, { roomId: 'family', adults: 3 }], note: 'Added a family room after chatting' })
    expect(r.status).toBe(200)
    const v = (await r.json() as any).inquiry
    expect(v.rooms.map((x: any) => x.roomId)).toEqual(['twin', 'family']); expect(v.total).toBe(2 * (1800 + 3100)); expect(v.adults).toBe(5)
    const d = await (await call('GET', `/api/staff/inquiries/${id}`)).json() as any
    expect(d.events.at(-1).note).toBe('Added a family room after chatting'); expect(d.events.at(-1).to).toBe(d.inquiry.status)
  })
  it('changes the price of single nights and keeps the rooms and dates', async () => {
    const put = (b: unknown, c = cookie) => call('PATCH', `/api/staff/inquiries/${id}/prices`, b, c)
    const r = await put({ lines: [{ index: 0, amount: 1500 }] })
    expect(r.status).toBe(200)
    const v = (await r.json() as any).inquiry
    expect(v.total).toBe(1500 + 1800); expect(v.quote.edited).toBe(true); expect(v.quote.lines[0].amount).toBe(1500); expect(v.rooms.map((x: any) => x.roomId)).toEqual(['twin'])
    expect((await put({ lines: [{ index: 9, amount: 1 }] })).status).toBe(400)
    expect((await put({ lines: [{ index: 0, amount: 12.5 }] })).status).toBe(400)
    expect((await put({ lines: [{ index: 0, amount: -1 }] })).status).toBe(400)
    expect((await put({ lines: [{ index: 0, amount: 1000 }] }, '')).status).toBe(401)
  })
  it('changes the dates and the number of guests', async () => {
    const v = (await (await patch({ checkIn: '2026-12-21', checkOut: '2026-12-24', rooms: [{ roomId: 'twin', adults: 1 }] })).json() as any).inquiry
    expect(v.checkIn).toBe('2026-12-21'); expect(v.total).toBe(3 * 1500)
  })
  it('refuses what cannot be priced or is taken, leaving the inquiry unchanged', async () => {
    expect((await patch({ ...stay, rooms: [{ roomId: 'twin', adults: 9 }] })).status).toBe(422)
    repo.blocks.push({ roomId: 'family', checkIn: '2026-12-20', checkOut: '2026-12-22' })
    expect((await patch({ ...stay, rooms: [{ roomId: 'family', adults: 2 }] })).status).toBe(409)
    expect((await patch({ ...stay, rooms: [{ roomId: 'twin', adults: 1 }, { roomId: 'twin', adults: 1 }] })).status).toBe(400)
    expect((await (await call('GET', `/api/staff/inquiries/${id}`)).json() as any).inquiry.total).toBe(2 * 1800)
  })
  it('keeps the guest\'s Messenger name for staff, finds it in search, and clears it', async () => {
    const put = (name: unknown, c = cookie) => call('PUT', `/api/staff/inquiries/${id}/messenger-name`, { name }, c)
    expect((await put('  Maria Santos ')).status).toBe(200)
    expect((await (await call('GET', `/api/staff/inquiries/${id}`)).json() as any).inquiry.messengerName).toBe('Maria Santos')
    const found = await (await call('GET', '/api/staff/inquiries?q=maria')).json() as any
    expect(found.inquiries.map((x: any) => x.id)).toEqual([id])
    expect((await put('x'.repeat(81))).status).toBe(400)
    expect((await put('Maria', '')).status).toBe(401)
    expect((await put('')).status).toBe(200)
    expect((await (await call('GET', `/api/staff/inquiries/${id}`)).json() as any).inquiry.messengerName).toBeNull()
    expect((await call('PUT', '/api/staff/inquiries/00000000-0000-0000-0000-000000000000/messenger-name', { name: 'a' })).status).toBe(404)
  })
  it('will not change a booked inquiry, and needs a signed-in staff member', async () => {
    expect((await patch({ ...stay, rooms: [{ roomId: 'twin', adults: 1 }] }, '')).status).toBe(401)
    await repo.setStatus(id, 'Booked', 'x')
    expect((await patch({ ...stay, rooms: [{ roomId: 'twin', adults: 1 }] })).status).toBe(409)
  })
})

describe('adding a room', () => {
  const room = { name: 'Garden Suite', capacity: 3, maxExtra: 1, extraFee: 350, rate: 2200 }
  it('joins every package that lists its rooms one by one, and leaves a package that allows any room alone', async () => {
    const pk = (id: string, roomIds: string[]) => ({ id, name: id, tagline: '', description: '', photo: '', visible: true, stackable: false, items: [{ type: 'room', minNights: 1, maxNights: 0, roomIds }], offers: [] })
    await repo.putSetting('bundles', [pk('picky', ['twin']), pk('any', [])], 'x')
    const id = ((await (await call('POST', '/api/admin/rooms', room)).json()) as any).id
    const after = await repo.setting<any[]>('bundles', [])
    expect(after.find((b) => b.id === 'picky').items[0].roomIds).toEqual(['twin', id])
    expect(after.find((b) => b.id === 'any').items[0].roomIds).toEqual([])
  })
  it('creates the room hidden, priced and live, without touching other unpublished price edits', async () => {
    await repo.saveDraft({ ...settings, seasons: [] } as Settings, 'x')
    const r = await call('POST', '/api/admin/rooms', { ...room, sheetName: 'Garden' }); expect(r.status).toBe(201)
    const { id } = await r.json() as any; expect(id).toBe('garden-suite')
    expect((await repo.rooms()).map((x) => x.id)).toContain(id)
    const live = (await repo.livePrices()).settings.rooms.find((x) => x.id === id)!
    expect(live.rates).toEqual({ 1: 2200, 2: 2200, 3: 2200 }); expect(live.maxExtra).toBe(1); expect(live.extraFee).toBe(350)
    expect((await repo.priceDraft())!.rooms.map((x) => x.id)).toContain(id)
    const content = (await repo.setting<any[]>('room_content', [])).find((x) => x.id === id); expect(content.visible).toBe(false)
    expect((await repo.setting<any>('sheet', {})).names[id]).toBe('Garden')
    const q = await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: id, adults: 2 }] }, ''); expect((await q.json() as any).quote.total).toBe(4400)
  })
  it('gives a second room with the same name its own id, and refuses nonsense', async () => {
    await call('POST', '/api/admin/rooms', room); const r2 = await call('POST', '/api/admin/rooms', room)
    expect((await r2.json() as any).id).toBe('garden-suite-2')
    expect((await call('POST', '/api/admin/rooms', { ...room, capacity: 0 })).status).toBe(400)
    expect((await call('POST', '/api/admin/rooms', { ...room, name: '' })).status).toBe(400)
    expect((await call('POST', '/api/admin/rooms', { ...room, extra: 1 })).status).toBe(400)
  })
  it('is for super admins only', async () => {
    const joy = await adminCookie(); expect((await call('POST', '/api/admin/rooms', room, joy)).status).toBe(403)
  })
})

describe('the availability sheet', () => {
  const url = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv'
  const opts = { checkout: 'night', textCounts: false, tabs: '', colors: '', parking: '' }
  it('saves the link and room names, and only accepts a Google Sheets link', async () => {
    expect((await call('PUT', '/api/admin/sheet', { url, dateOrder: 'dmy', names: { twin: 'Rm 1' }, ...opts })).status).toBe(200)
    expect((await (await call('GET', '/api/admin/sheet')).json() as any).config).toEqual({ url, dateOrder: 'dmy', names: { twin: 'Rm 1' }, ...opts })
    expect((await call('PUT', '/api/admin/sheet', { url: 'https://evil.example/x.csv', dateOrder: 'mdy', names: {}, ...opts })).status).toBe(400)
    expect((await call('PUT', '/api/admin/sheet', { url, dateOrder: 'mdy', names: { nope: 'x' }, ...opts })).status).toBe(400)
  })
  it('syncs now, closes the sheet\'s nights for guests, and shows what it could not match', async () => {
    await call('PUT', '/api/admin/sheet', { url, dateOrder: 'mdy', names: { twin: 'Rm 1' }, ...opts })
    sheetReply = 'Room,Check-in,Check-out\nRm 1,2026-12-20,2026-12-23\nPenthouse,2026-12-20,2026-12-23'
    const s = (await (await call('POST', '/api/admin/sheet/sync', {})).json() as any).status
    expect(s.ok).toBe(true); expect(s.applied).toBe(1); expect(s.unmatched).toEqual(['Penthouse'])
    const closed = (await (await call('GET', '/api/availability?from=2026-12-01&to=2027-01-01', undefined, '')).json() as any).closed
    expect(closed).toEqual([expect.objectContaining({ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23' })])
    const taken = await call('POST', '/api/quote', { checkIn: '2026-12-21', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 1 }] }, '')
    expect(taken.status).toBe(200)
    expect((await call('GET', '/api/admin/sheet')).status).toBe(200)
    expect((await (await call('GET', '/api/admin/sheet')).json() as any).status.ok).toBe(true)
  })
  it('refuses a choice it cannot send safely', async () => {
    for (const bad of [{ colors: 'orange' }, { tabs: '2026&x=1' }, { checkout: 'sometime' }]) expect((await call('PUT', '/api/admin/sheet', { url, dateOrder: 'mdy', names: {}, ...opts, ...bad })).status).toBe(400)
  })
  it('checks every room in the sheet against the system, including rooms with no bookings', async () => {
    const script = 'https://script.google.com/macros/s/AKfyc_abc/exec?key=k1'
    await call('PUT', '/api/admin/sheet', { url: script, dateOrder: 'mdy', names: {}, ...opts })
    sheetReply = 'Room,Check-in,Check-out\nTwin,2026-12-20,2026-12-23\nB1 (2ND FLOOR),,\nB2 (2ND FLOOR),2026-12-25,2026-12-26'
    const s = (await (await call('POST', '/api/admin/sheet/sync', {})).json() as any).status
    expect(s.sheetRooms).toEqual([{ name: 'Twin', roomId: 'twin', also: [] }, { name: 'B1 (2ND FLOOR)', roomId: null, also: [] }, { name: 'B2 (2ND FLOOR)', roomId: null, also: [] }])
    expect(s.unmatched).toEqual(['B1 (2ND FLOOR)', 'B2 (2ND FLOOR)']); expect(s.missingInSheet).toEqual([{ id: 'family', name: 'Family' }]); expect(s.listsAllRooms).toBe(true); expect(s.bad).toEqual([])
  })
  it('lists the colours seen in the calendar so a super admin can tick the ones that mean booked', async () => {
    await call('PUT', '/api/admin/sheet', { url, dateOrder: 'mdy', names: {}, ...opts })
    expect((await call('POST', '/api/admin/sheet/colors', {})).status).toBe(409) // a published CSV has no colours to list
    await call('PUT', '/api/admin/sheet', { url: 'https://script.google.com/macros/s/AKfyc_abc/exec?key=k1', dateOrder: 'mdy', names: {}, ...opts })
    sheetReply = JSON.stringify({ colors: [{ hex: '#ff9900', count: 9, room: 'B1', date: '2026-12-07', text: 'Jomar' }] })
    const r = await call('POST', '/api/admin/sheet/colors', {})
    expect(r.status).toBe(200); expect((await r.json() as any).colors[0].hex).toBe('#ff9900')
  })
  it('is for super admins only', async () => {
    const joy = await adminCookie()
    for (const [m, p] of [['GET', '/api/admin/sheet'], ['PUT', '/api/admin/sheet'], ['POST', '/api/admin/sheet/sync'], ['POST', '/api/admin/sheet/colors']]) expect((await call(m, p, m === 'GET' ? undefined : {}, joy)).status).toBe(403)
  })
})

describe('deleting a room', () => {
  const room = { name: 'Garden Suite', capacity: 3, maxExtra: 1, extraFee: 350, rate: 2200 }
  it('takes the room off the site, out of prices, promos and the sheet link, and keeps the row for old inquiries', async () => {
    await repo.saveDraft({ ...settings, seasons: [{ id: 's1', name: 'Peak', start: '2026-12-20', end: '2027-01-05', priority: 1, rates: { family: { 1: 3000, 2: 3300, 3: 3600, 4: 3900 } }, extraFee: { family: 400 } }], promos: [{ id: 'p1', name: 'Family deal', type: 'percent', value: 10, start: '2026-12-01', end: '2027-01-31', rooms: ['family'], active: true }] } as Settings, 'x')
    await call('PUT', '/api/admin/sheet', { url: 'https://docs.google.com/spreadsheets/d/e/X/pub?output=csv', dateOrder: 'mdy', names: { family: 'Fam' }, checkout: 'night', textCounts: false, tabs: '', colors: '' })
    await call('PUT', '/api/admin/rooms', { rooms: [{ id: 'family', name: 'Family', tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', visible: true, amenities: [], photos: [] }] })
    const r = await call('DELETE', '/api/admin/rooms/family'); expect(r.status).toBe(200)
    expect((await repo.rooms()).map((x) => x.id)).toEqual(['twin'])
    expect((await repo.livePrices()).settings.rooms.map((x) => x.id)).toEqual(['twin'])
    const d = (await repo.priceDraft())!; expect(d.rooms.map((x) => x.id)).toEqual(['twin']); expect(d.seasons[0].rates).toEqual({}); expect(d.seasons[0].extraFee).toEqual({}); expect(d.promos[0].active).toBe(false)
    expect((await repo.setting<any[]>('room_content', [])).some((c) => c.id === 'family')).toBe(false)
    expect((await repo.setting<any>('sheet', {})).names).toEqual({})
    expect(((await (await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'family', adults: 2 }] }, '')).json()) as any).quote.ok).toBe(false)
    expect((await call('DELETE', '/api/admin/rooms/family')).status).toBe(404)
    // the draft still saves: nothing left points at the deleted room
    expect((await call('PUT', '/api/admin/prices/draft', { settings: d })).status).toBe(200)
  })
  it('refuses while open inquiries still include the room, and for the last room', async () => {
    const quote = (await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'twin', adults: 2 }] }, '').then((x) => x.json()) as any).quote
    const row = await repo.createInquiry({ idempotencyKey: 'kk', refCode: 'BQ-DEL1', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 })
    const busy = await call('DELETE', '/api/admin/rooms/twin'); expect(busy.status).toBe(409); expect((await busy.json() as any).error).toBe('in-use')
    await repo.setStatus(row.id, 'Lost', 'x'); await call('DELETE', '/api/admin/rooms/family')
    const last = await call('DELETE', '/api/admin/rooms/twin'); expect((await last.json() as any).error).toBe('last-room')
  })
  it('can move the open inquiries to another room and then delete the room', async () => {
    const quote = (await call('POST', '/api/quote', { checkIn: '2026-12-20', checkOut: '2026-12-22', rooms: [{ roomId: 'family', adults: 2 }] }, '').then((x) => x.json()) as any).quote
    const row = await repo.createInquiry({ idempotencyKey: 'mv', refCode: 'BQ-MOV1', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'family', adults: 2 }], quote, priceVersion: 3 })
    const busy = await call('DELETE', '/api/admin/rooms/family'); const info = await busy.json() as any
    expect(busy.status).toBe(409); expect(info.error).toBe('in-use'); expect(info.open).toBe(1)
    expect((await call('DELETE', '/api/admin/rooms/family', { moveTo: 'family' })).status).toBe(400)
    expect((await call('DELETE', '/api/admin/rooms/family', { moveTo: 'nope-room' })).status).toBe(400)
    const ok = await call('DELETE', '/api/admin/rooms/family', { moveTo: 'twin' }); expect(ok.status).toBe(200)
    expect((await repo.rooms()).map((x) => x.id)).toEqual(['twin'])
    expect((await repo.inquiryByKey('mv'))!.rooms.map((r) => r.roomId)).toEqual(['twin'])
    void row
  })
  it('is for super admins only', async () => {
    expect((await call('DELETE', '/api/admin/rooms/family', undefined, await adminCookie())).status).toBe(403)
    expect((await repo.rooms()).length).toBe(2)
  })
})

describe('how many extra persons and kids a room can take', () => {
  const room = (maxExtra: number, maxKids?: number) => ({ settings: { version: 1, rooms: [{ id: 'r1', capacity: 10, maxExtra, extraFee: 500, ...(maxKids === undefined ? {} : { maxKids }), rates: { 1: 1000, 2: 1100, 3: 1200, 4: 1300, 5: 1400, 6: 1500, 7: 1600, 8: 1700, 9: 1800, 10: 1900 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }, note: 'x' })
  it('allows more than ten, up to thirty', () => {
    expect(settingsBody(room(25, 20), ['r1']).settings.rooms[0]).toMatchObject({ maxExtra: 25, maxKids: 20 })
    expect(() => settingsBody(room(31), ['r1'])).toThrow(); expect(() => settingsBody(room(2, 31), ['r1'])).toThrow()
  })
})

describe('price lists that start at a minimum number of guests', () => {
  const room = (rates: Record<number, number>) => ({ settings: { version: 1, rooms: [{ id: 'r1', capacity: 4, maxExtra: 0, extraFee: 0, rates }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }, note: 'x' })
  it('accepts 2..4 and refuses a gap or a missing top count', () => {
    expect(() => settingsBody(room({ 2: 1800, 3: 2100, 4: 2400 }), ['r1'])).not.toThrow()
    expect(() => settingsBody(room({ 2: 1800, 4: 2400 }), ['r1'])).toThrow(/price for 3 guests/)
    expect(() => settingsBody(room({ 2: 1800, 3: 2100 }), ['r1'])).toThrow(/price for 4 guests/)
  })
})

describe('most kids per room', () => {
  it('is optional, kept when given, and limited to 0..30', () => {
    const body = (maxKids?: number) => ({ settings: { version: 1, rooms: [{ id: 'r1', capacity: 2, maxExtra: 0, extraFee: 0, ...(maxKids === undefined ? {} : { maxKids }), rates: { 1: 1000, 2: 1500 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] }, note: 'x' })
    expect(settingsBody(body(), ['r1']).settings.rooms[0].maxKids).toBeUndefined()
    expect(settingsBody(body(2), ['r1']).settings.rooms[0].maxKids).toBe(2)
    expect(() => settingsBody(body(31), ['r1'])).toThrow()
  })
})

describe('copying a room', () => {
  it('copies details, photos and prices, hidden, with no spreadsheet name', async () => {
    await repo.putSetting('room_content', [{ id: 'family', name: 'Family Room', tagline: 'Big', floor: '2', floorNote: '', description: 'Lots of space', bed: '2 queen', size: '30', visible: true, amenities: ['Wi-Fi'], photos: ['/api/img/a'] }], 'x')
    const before = (await repo.livePrices()).settings.rooms.find((x) => x.id === 'family')!
    const r = await call('POST', '/api/admin/rooms/family/duplicate'); expect(r.status).toBe(201)
    const { id, room } = await r.json() as any; expect(id).toBe('family-copy'); expect(room.name).toMatch(/ copy$/); expect(room.visible).toBe(false)
    const content = (await repo.setting<any[]>('room_content', [])).find((x) => x.id === id)
    expect(content.description).toBe('Lots of space'); expect(content.photos).toEqual(['/api/img/a']); expect(content.amenities).toEqual(['Wi-Fi'])
    expect((await repo.setting<any[]>('room_content', [])).find((x) => x.id === 'family').visible).toBe(true) // the original is untouched
    const live = (await repo.livePrices()).settings.rooms.find((x) => x.id === id)!
    expect(live.rates).toEqual(before.rates); expect(live.capacity).toBe(before.capacity); expect(live.extraFee).toBe(before.extraFee)
    expect((await repo.setting<any>('sheet', {})).names?.[id]).toBeUndefined()
    const second = await (await call('POST', '/api/admin/rooms/family/duplicate')).json() as any; expect(second.id).toBe('family-copy-2')
  })
  it('404s for an unknown room', async () => expect((await call('POST', '/api/admin/rooms/nope-room/duplicate')).status).toBe(404))
})

describe('identical rooms behind one listing', () => {
  const add = async (name: string) => (await (await call('POST', '/api/admin/rooms', { name, capacity: 2, maxExtra: 0, extraFee: 0, rate: 1800 })).json() as any).id as string
  const inquire = (rid: string, key: string) => call('POST', '/api/inquiries', { idempotencyKey: key, checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: rid, adults: 2 }], turnstileToken: 't', contact: { name: '', phone: '09171234567', email: '' } }, '')
  it('groups rooms, hides them, and prices them as the listing', async () => {
    const b = await add('Twin B'), c = await add('Twin C')
    expect((await call('PUT', '/api/admin/rooms/twin/units', { units: [b, c] })).status).toBe(200)
    const live = (await repo.livePrices()).settings.rooms
    expect(live.find((r) => r.id === 'twin')!.units).toEqual([b, c]); expect(live.some((r) => r.id === b)).toBe(false)
    expect((await repo.setting<any[]>('room_content', [])).filter((x) => [b, c].includes(x.id)).every((x) => x.visible === false)).toBe(true)
    const q = await (await call('POST', '/api/quote', { checkIn: '2026-12-10', checkOut: '2026-12-12', rooms: [{ roomId: b, adults: 2 }] }, '')).json() as any
    expect(q.quote.total).toBe(3600) // twin's price, not a price of its own
  })
  it('a guest booking the listing gets a free unit, and the listing closes when all are taken', async () => {
    const b = await add('Twin B'); await call('PUT', '/api/admin/rooms/twin/units', { units: [b] })
    repo.blocks.push({ roomId: 'twin', checkIn: '2026-12-09', checkOut: '2026-12-13' } as any)
    const r = await inquire('twin', 'k1'); expect(r.status).toBe(201)
    expect(repo.inquiries[0].rooms[0].roomId).toBe(b) // the listing itself is taken, so the guest gets Twin B
    repo.blocks.push({ roomId: b, checkIn: '2026-12-11', checkOut: '2026-12-12' } as any)
    expect((await inquire('twin', 'k2')).status).toBe(409)
  })
  it('refuses nonsense groups and a room in two groups, and ungrouping gives the room its own prices back', async () => {
    const b = await add('Twin B')
    expect((await call('PUT', '/api/admin/rooms/twin/units', { units: ['nope-room'] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/rooms/twin/units', { units: ['twin'] })).status).toBe(400)
    await call('PUT', '/api/admin/rooms/twin/units', { units: [b] })
    expect((await call('PUT', '/api/admin/rooms/family/units', { units: [b] })).status).toBe(409)
    expect((await call('PUT', '/api/admin/rooms/twin/units', { units: [] })).status).toBe(200)
    const back = (await repo.livePrices()).settings.rooms.find((r) => r.id === b)!
    expect(back.rates).toEqual({ 1: 1500, 2: 1800 }); expect((await repo.livePrices()).settings.rooms.find((r) => r.id === 'twin')!.units).toBeUndefined()
  })
  it('will not delete a listing that still has units, but deletes a unit and removes it from the group', async () => {
    const b = await add('Twin B'); await call('PUT', '/api/admin/rooms/twin/units', { units: [b] })
    expect((await call('DELETE', '/api/admin/rooms/twin')).status).toBe(409)
    expect((await call('DELETE', `/api/admin/rooms/${b}`)).status).toBe(200)
    expect((await repo.livePrices()).settings.rooms.find((r) => r.id === 'twin')!.units).toBeUndefined()
  })
})

describe('copying into a group of identical rooms', () => {
  it('a copy made as an identical room joins the group and has no price of its own', async () => {
    const r = await (await call('POST', '/api/admin/rooms/twin/duplicate', { asUnit: true })).json() as any
    const live = (await repo.livePrices()).settings.rooms
    expect(live.find((x) => x.id === 'twin')!.units).toEqual([r.id]); expect(live.some((x) => x.id === r.id)).toBe(false)
    expect(r.room.visible).toBe(false)
  })
  it('an identical room itself cannot be copied: copy the main room', async () => {
    const a = await (await call('POST', '/api/admin/rooms/twin/duplicate', { asUnit: true })).json() as any
    expect((await call('POST', `/api/admin/rooms/${a.id}/duplicate`, { asUnit: true })).status).toBe(409)
    expect((await call('POST', `/api/admin/rooms/${a.id}/duplicate`)).status).toBe(409)
    const b = await (await call('POST', '/api/admin/rooms/twin/duplicate', { asUnit: true })).json() as any
    expect((await repo.livePrices()).settings.rooms.find((x) => x.id === 'twin')!.units).toEqual([a.id, b.id]) // copying the main room again adds to the same group
  })
})

describe('closed dates', () => {
  const id = (n: number) => `closure-${n}`
  const closed = async () => ((await (await call('GET', '/api/availability?from=2027-01-01&to=2027-06-01', undefined, '')).json()) as any).closed as { roomId: string; checkIn: string; checkOut: string }[]
  it('closes every room for guests while switched on, and not when switched off', async () => {
    const put = (on: boolean) => call('PUT', '/api/admin/closures', { closures: [{ id: id(1), from: '2027-02-01', to: '2027-03-31', note: 'Off season', on }] })
    expect((await put(true)).status).toBe(200)
    const rooms = (await repo.rooms()).map((r) => r.id)
    const on = await closed()
    expect(rooms.every((r) => on.some((c) => c.roomId === r && c.checkIn === '2027-02-01' && c.checkOut === '2027-04-01'))).toBe(true) // the 31st night is closed, so check-out on 1 April works
    expect((await put(false)).status).toBe(200)
    expect((await closed()).some((c) => c.checkIn === '2027-02-01')).toBe(false)
  })
  it('a guest cannot send an inquiry for closed dates', async () => {
    await call('PUT', '/api/admin/closures', { closures: [{ id: id(2), from: '2027-02-01', to: '2027-03-31', note: '', on: true }] })
    const r = await call('POST', '/api/inquiries', { idempotencyKey: 'closed-1', checkIn: '2027-02-10', checkOut: '2027-02-12', rooms: [{ roomId: 'twin', adults: 2 }], turnstileToken: 't', contact: { name: '', phone: '09171234567', email: '' } }, '')
    expect(r.status).toBe(409)
    const ok = await call('POST', '/api/inquiries', { idempotencyKey: 'closed-2', checkIn: '2027-04-01', checkOut: '2027-04-03', rooms: [{ roomId: 'twin', adults: 2 }], turnstileToken: 't', contact: { name: '', phone: '09171234567', email: '' } }, '')
    expect(ok.status).toBe(201)
  })
  it('refuses bad ranges, and only a super admin can change them', async () => {
    expect((await call('PUT', '/api/admin/closures', { closures: [{ id: id(3), from: '2027-03-01', to: '2027-02-01', note: '', on: true }] })).status).toBe(400)
    expect((await call('PUT', '/api/admin/closures', { closures: [{ id: id(4), from: '2027-03-01', to: '2027-03-02', note: '', on: 'yes' }] })).status).toBe(400)
    expect((await call('GET', '/api/admin/closures')).status).toBe(200)
  })
})

describe('a separate copy of a room that has identical rooms', () => {
  it('does not take the identical rooms along, and the original keeps them', async () => {
    const b = (await (await call('POST', '/api/admin/rooms', { name: 'Twin B', capacity: 2, maxExtra: 0, extraFee: 0, rate: 1800 })).json() as any).id as string
    await call('PUT', '/api/admin/rooms/twin/units', { units: [b] })
    const c = await (await call('POST', '/api/admin/rooms/twin/duplicate')).json() as any
    const live = (await repo.livePrices()).settings.rooms
    expect(live.find((x) => x.id === c.id)!.units).toBeUndefined()
    expect(live.find((x) => x.id === 'twin')!.units).toEqual([b])
    expect(live.flatMap((x) => x.units ?? []).filter((u) => u === b)).toHaveLength(1)
  })
})

describe('adding several identical rooms by their spreadsheet names', () => {
  it('creates each one in the group, named and linked to its sheet name, in one request', async () => {
    const r = await call('POST', '/api/admin/rooms/twin/duplicate', { asUnit: true, sheetNames: ['B2', 'B3', 'B3', ' B4 '] })
    expect(r.status).toBe(201)
    const j = await r.json() as any
    expect(j.ids).toHaveLength(3)
    const live = (await repo.livePrices()).settings.rooms
    expect(live.find((x) => x.id === 'twin')!.units).toEqual(j.ids)
    const names = (await repo.setting<any>('sheet', {})).names
    expect(j.ids.map((id: string) => names[id])).toEqual(['B2', 'B3', 'B4'])
    expect(j.rooms.every((x: any) => x.visible === false)).toBe(true)
  })
  it('rejects an empty list of names', async () => {
    expect((await call('POST', '/api/admin/rooms/twin/duplicate', { asUnit: true, sheetNames: ['  ', ''] })).status).toBe(400)
  })
})

describe('staff-only room labels and categories', () => {
  it('a room turned off is taken for guests on every night, and saving its label keeps it off', async () => {
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: '', category: '', off: true })).status).toBe(200)
    const nights = async () => (await (await call('GET', '/api/availability?from=2026-12-20&to=2026-12-25', undefined, '')).json() as any).closed
    expect((await nights()).filter((c: any) => c.roomId === 'twin')).toHaveLength(1)
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: 'Back room', category: '' })).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/room-meta')).json() as any).meta.twin)).toEqual({ label: 'Back room', category: '', off: true })
    expect((await nights()).filter((c: any) => c.roomId === 'twin')).toHaveLength(1)
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: '', category: '', off: false })).status).toBe(200)
    expect((await nights()).filter((c: any) => c.roomId === 'twin')).toHaveLength(0)
  })
  it('stores a label and category per room, never shows them to guests, and drops them with the room', async () => {
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: 'Ground floor, left', category: 'Private' })).status).toBe(200)
    const got = await (await call('GET', '/api/admin/room-meta')).json() as any
    expect(got.meta.twin).toEqual({ label: 'Ground floor, left', category: 'Private' })
    for (const url of ['/api/site', '/api/rooms', '/api/prices']) expect(await (await call('GET', url, undefined, '')).text()).not.toContain('Ground floor, left')
    expect((await call('PUT', '/api/admin/room-meta/nope-room', { label: 'x', category: '' })).status).toBe(404)
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: 'x'.repeat(41), category: '' })).status).toBe(400)
    expect((await call('PUT', '/api/admin/room-meta/twin', { label: '', category: '' })).status).toBe(200)
    expect((await (await call('GET', '/api/admin/room-meta')).json() as any).meta.twin).toBeUndefined()
  })
})


describe('a copy is independent of its original in both spreadsheets', () => {
  it('the copy gets no link; the original keeps its own; deleting the copy never touches the original', async () => {
    await repo.putSetting('sheet', { ...DEFAULT_SHEET, names: { family: 'ROOM 5' } }, null)
    await repo.putSetting('grid', { url: '', lastDay: 'leave', aliases: { 'room 5': 'family', 'rm 9': '' }, close: false }, null)
    const { id } = await (await call('POST', '/api/admin/rooms/family/duplicate')).json() as any
    expect((await repo.setting<any>('sheet', {})).names).toEqual({ family: 'ROOM 5' })
    expect((await repo.setting<any>('grid', {})).aliases).toEqual({ 'room 5': 'family', 'rm 9': '' })
    // link the copy to its own texts, then delete it: its texts are freed, the original's stay
    await repo.putSetting('grid', { url: '', lastDay: 'leave', aliases: { 'room 5': 'family', 'room 6': id }, close: false }, null)
    await repo.putSetting('sheet', { ...DEFAULT_SHEET, names: { family: 'ROOM 5', [id]: 'ROOM 6' } }, null)
    expect((await call('DELETE', `/api/admin/rooms/${id}`)).status).toBe(200)
    expect((await repo.setting<any>('grid', {})).aliases).toEqual({ 'room 5': 'family' })
    expect((await repo.setting<any>('sheet', {})).names).toEqual({ family: 'ROOM 5' })
  })
})

describe('staff board connection route', () => {
  it('saves the link even when the settings table refuses empty values, and the route is for super admins', async () => {
    const real = repo.putSetting.bind(repo)
    repo.putSetting = (async (k: string, v: unknown, a: string | null) => { if (v === null || v === undefined) throw new Error('null value in column "value" violates not-null constraint'); return real(k, v, a) }) as never
    const url = 'https://script.google.com/macros/s/AKboard/exec?key=abcdef123456'
    const r = await call('PUT', '/api/admin/board', { url })
    expect(r.status).toBe(200)
    const got = await (await call('GET', '/api/admin/board')).json() as any
    expect(got.config.url).toBe(url)
    expect((await call('PUT', '/api/admin/board', { url: 'https://evil.example/x?key=abcdef123456' })).status).toBe(400)
  })
})

describe('moving a stay to another room (staff website)', () => {
  const one = { roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM 2 PAX' }
  it('lists the options, moves, refuses a taken room, and undoes by moving it back', async () => {
    await repo.putSetting('sheet_stays', [one], null)
    await repo.putSetting('sheet_status', { ok: true }, null)
    await repo.putSetting('grid_status', { ok: true }, null)
    await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-24', name: 'CY DEE', pax: 2 }], null)
    const rep = (await (await call('POST', '/api/admin/conflicts/check')).json() as any).report
    const side = [rep.collisions[0].a, rep.collisions[0].b].find((s: any) => s.src === 'grid')
    expect(side.options.map((o: any) => o.id)).toEqual(['family'])
    expect((await call('POST', '/api/admin/moves', { id: side.id, toRoom: 'ghost' })).status).toBe(400)
    expect((await call('POST', '/api/admin/moves', { id: 'grid|twin|2026-01-01|2026-01-02|nobody', toRoom: 'family' })).status).toBe(404)
    await repo.putSetting('sheet_stays', [one, { roomId: 'family', checkIn: '2026-12-23', checkOut: '2026-12-26', note: 'EVE 4 PAX' }], null)
    expect((await call('POST', '/api/admin/moves', { id: side.id, toRoom: 'family' })).status).toBe(409) // family is taken 23 to 26; the stay is 22 to 24
    await repo.putSetting('sheet_stays', [one], null)
    const r = await call('POST', '/api/admin/moves', { id: side.id, toRoom: 'family' })
    expect(r.status).toBe(200)
    const out = await r.json() as any
    expect(out.moves).toHaveLength(1); expect(out.report.collisions).toEqual([]); expect(out.log[0].text).toMatch(/moved from .* to /)
    const back = await (await call('POST', '/api/admin/moves', { id: side.id, toRoom: 'twin' })).json() as any
    expect(back.moves).toEqual([]); expect(back.log[0].text).toMatch(/is back in/)
  })
})

describe('moving a stay from the staff board sheet', () => {
  const one = { roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM 2 PAX' }
  const id = 'grid|twin|2026-12-22|2026-12-24|cy dee'
  const seed = async () => {
    await repo.putSetting('sheet_stays', [one], null); await repo.putSetting('sheet_status', { ok: true }, null); await repo.putSetting('grid_status', { ok: true }, null)
    await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-24', name: 'CY DEE', pax: 2 }], null)
  }
  it('is off until a super admin makes a key; the key only works for the sheet route; the move is logged under the editor', async () => {
    await seed()
    expect((await call('POST', '/api/staff/board-move', { key: 'whatever', id, toRoom: 'family', by: 'ana@example.com' }, '')).status).toBe(403) // off
    expect((await call('POST', '/api/admin/board/edit-key', { on: true }, await adminCookie())).status).toBe(403) // super admins only
    const key = ((await (await call('POST', '/api/admin/board/edit-key', { on: true })).json()) as any).key as string
    expect(key.length).toBeGreaterThanOrEqual(32)
    expect(((await (await call('GET', '/api/admin/board')).json()) as any).edit).toEqual({ on: true, key })
    expect((await call('POST', '/api/staff/board-move', { key: 'wrong', id, toRoom: 'family', by: 'x' }, '')).status).toBe(403)
    const r = await call('POST', '/api/staff/board-move', { key, id, toRoom: 'family', by: 'ana@example.com' }, '')
    expect(r.status).toBe(200)
    expect(((await r.json()) as any).text).toMatch(/moved from .* to /)
    expect((await repo.setting<any[]>('stay_moves_log', []))[0].by).toBe('ana@example.com (staff board)')
    expect(await repo.setting('stay_moves', [])).toHaveLength(1)
    // a room that is taken is refused with the reason the sheet will show
    expect((await call('POST', '/api/staff/board-move', { key, id: 'grid|nope|2026-12-22|2026-12-24|x', toRoom: 'family', by: 'x' }, '')).status).toBe(404)
    // switching it off stops the key
    await call('POST', '/api/admin/board/edit-key', { on: false })
    expect((await call('POST', '/api/staff/board-move', { key, id, toRoom: 'twin', by: 'x' }, '')).status).toBe(403)
  })
})

describe('typing in the staff board grid (route)', () => {
  it('needs the board key, adds a stay, shows it with an undo, and the undo works', async () => {
    const edit = (key: string, o: object) => call('POST', '/api/staff/board-edit', { key, date: '2026-12-20', room: 'Twin', lane: false, oldText: '', newText: 'ANA CRUZ >2', rows: 1, by: 'ana@example.com', ...o }, '')
    expect((await edit('nope', {})).status).toBe(403) // off
    const key = ((await (await call('POST', '/api/admin/board/edit-key', { on: true })).json()) as any).key as string
    expect((await edit('wrong', {})).status).toBe(403)
    expect((await edit(key, { newText: 'x'.repeat(500) })).status).toBe(400)
    const r = await edit(key, {})
    expect(r.status).toBe(200); expect(((await r.json()) as any).text).toMatch(/ANA CRUZ added in/)
    const list = (await (await call('GET', '/api/admin/moves')).json()) as any
    expect(list.edits).toHaveLength(1); expect(list.log[0].by).toBe('ana@example.com (staff board)')
    expect((await call('POST', '/api/admin/board-edits/undo', { id: list.edits[0].id })).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/moves')).json()) as any).edits).toEqual([])
    expect((await edit(key, { room: 'nowhere' })).status).toBe(422)
  })
})


describe('quotation and form formats', () => {
  it('guests read them; only a super admin saves them; unknown tokens are refused', async () => {
    const d = await (await call('GET', '/api/formats', undefined, '')).json()
    expect(d.transferBoth).toContain('{{lead_guest}}'); expect(d.quotation).toContain('{{total}}')
    expect((await call('PUT', '/api/admin/formats', { ...d, bookingForm: 'FORM {{lead_guest}} / {{pax}}' })).status).toBe(200)
    expect((await (await call('GET', '/api/formats', undefined, '')).json()).bookingForm).toBe('FORM {{lead_guest}} / {{pax}}')
    expect((await call('PUT', '/api/admin/formats', { ...d, quotation: 'x {{nope}}' })).status).toBe(400)
    expect((await call('PUT', '/api/admin/formats', { ...d, quotation: '  ' })).status).toBe(400)
    expect((await call('PUT', '/api/admin/formats', d, await adminCookie())).status).toBe(403)
    expect((await call('GET', '/api/admin/formats', undefined, await adminCookie())).status).toBe(403)
  })
})

describe('expenses ledger (super admins)', () => {
  const ex = (over: Record<string, unknown> = {}) => ({ date: '2026-12-14', scope: '', category: 'Electricity', description: 'Meralco Nov', amount: 4520.5, method: 'GCash', receipt: 'OR 1234', ...over })
  it('adds, lists, edits and deletes an expense, keeping the money in exact centavos', async () => {
    const add = await call('POST', '/api/admin/expenses', ex())
    expect(add.status).toBe(201)
    const { item } = await add.json() as any
    expect(item).toMatchObject({ cents: 452050, category: 'Electricity', method: 'GCash' })
    expect(((await (await call('GET', '/api/admin/expenses')).json()) as any).items).toHaveLength(1)
    expect((await call('PUT', `/api/admin/expenses/${item.id}`, ex({ amount: 100.1, description: 'fixed' }))).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/expenses')).json()) as any).items[0]).toMatchObject({ cents: 10010, description: 'fixed' })
    expect((await call('DELETE', `/api/admin/expenses/${item.id}`)).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/expenses')).json()) as any).items).toHaveLength(0)
    expect((await call('DELETE', `/api/admin/expenses/${item.id}`)).status).toBe(404)
  })
  it('learns a new category or payment method, lets the lists be edited, and refuses bad input', async () => {
    await call('POST', '/api/admin/expenses', ex({ category: 'Pest control', method: 'Maya' }))
    const book = await (await call('GET', '/api/admin/expenses')).json() as any
    expect(book.categories).toContain('Pest control'); expect(book.methods).toContain('Maya'); expect(book.categories).toContain('Water')
    expect((await call('PUT', '/api/admin/expenses/lists', { categories: ['Water', 'water', 'Fuel'], methods: ['Cash'] })).status).toBe(200)
    expect(((await (await call('GET', '/api/admin/expenses')).json()) as any).categories).toEqual(['Water', 'Fuel'])
    expect((await call('PUT', '/api/admin/expenses/lists', { categories: [], methods: ['Cash'] })).status).toBe(400)
    for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 'x' }, { date: '12/14/2026' }, { category: '' }, { oops: 1 }]) expect((await call('POST', '/api/admin/expenses', ex(bad))).status).toBe(400)
  })
  it('is for super admins only', async () => {
    expect((await call('GET', '/api/admin/expenses', undefined, '')).status).toBeGreaterThanOrEqual(401)
  })
})

describe('linens and stock', () => {
  it('adds an item, adjusts it in and out with a log, refuses taking out more than is there, edits and removes it', async () => {
    const add = await call('POST', '/api/staff/stock/items', { name: 'Bath towels', category: 'Linens', place: 'Linen closet', unit: 'pcs', qty: 24, par: 12 })
    expect(add.status).toBe(201)
    const { item } = await add.json() as any
    expect((await call('POST', `/api/staff/stock/items/${item.id}/adjust`, { mode: 'out', amount: 20, note: 'to laundry' })).status).toBe(200)
    let book = await (await call('GET', '/api/staff/stock')).json() as any
    expect(book.items[0].qty).toBe(4); expect(book.log[0]).toMatchObject({ from: 24, to: 4, note: 'to laundry' })
    const over = await call('POST', `/api/staff/stock/items/${item.id}/adjust`, { mode: 'out', amount: 9 })
    expect(over.status).toBe(400); expect(((await over.json()) as any).message).toContain('Only 4')
    expect((await call('POST', `/api/staff/stock/items/${item.id}/adjust`, { mode: 'set', amount: 30 })).status).toBe(200)
    expect((await call('PUT', `/api/staff/stock/items/${item.id}`, { par: 20, name: 'Bath towels (white)' })).status).toBe(200)
    book = await (await call('GET', '/api/staff/stock')).json() as any
    expect(book.items[0]).toMatchObject({ qty: 30, par: 20, name: 'Bath towels (white)' })
    expect((await call('POST', '/api/staff/stock/items', { name: '' })).status).toBe(400)
    expect((await call('POST', `/api/staff/stock/items/${item.id}/adjust`, { mode: 'in', amount: -1 })).status).toBe(400)
    expect((await call('DELETE', `/api/staff/stock/items/${item.id}`)).status).toBe(200)
    expect(((await (await call('GET', '/api/staff/stock')).json()) as any).items).toHaveLength(0)
  })
})

describe('housekeeping', () => {
  it('lists turnovers, remembers the cleaner and the status, and learns cleaner names', async () => {
    const got = await call('GET', '/api/staff/housekeeping')
    expect(got.status).toBe(200)
    expect(Array.isArray(((await got.json()) as any).turnovers)).toBe(true)
    const put = await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' })
    expect(put.status).toBe(200)
    expect(((await put.json()) as any)).toMatchObject({ state: { cleaner: 'Maria', status: 'cleaning' }, cleaners: ['Maria'] })
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: '2026-12-02', status: 'ready' })).status).toBe(200)
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: 'nope', status: 'ready' })).status).toBe(400)
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: '2026-12-02', status: 'dirty' })).status).toBe(400)
    expect((await call('GET', '/api/staff/housekeeping?from=2026-12-02&to=2026-01-01')).status).toBe(400)
  })
})

describe('housekeeping game', () => {
  const put = async (b: object) => (await (await call('PUT', '/api/staff/housekeeping', b)).json()) as any
  it('records the time, gives points once per room, and shows levels and the week', async () => {
    const a = await put({ roomId: 'twin', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' })
    expect(a.state.startedAt).toBeGreaterThan(0); expect(a.celebration).toBeNull()
    const r = await put({ roomId: 'twin', date: '2026-12-02', status: 'ready' })
    expect(r.celebration.award.xp).toBeGreaterThanOrEqual(10); expect(r.state).toMatchObject({ status: 'ready', scored: true }); expect(r.state.readyAt).toBeGreaterThan(0)
    expect(r.celebration.newBadges).toContain('rooms#1'); expect(r.profile).toMatchObject({ name: 'Maria', rooms: 1, level: 1 })
    // undoing the finish takes the points back too, so going back and forth cannot earn the same room twice
    const undone = await put({ roomId: 'twin', date: '2026-12-02', status: 'cleaning' })
    expect(undone.state).toMatchObject({ status: 'cleaning' }); expect(undone.state.scored).toBeUndefined(); expect(undone.state.undo).toBeUndefined()
    expect(((await (await call('GET', '/api/staff/housekeeping')).json()) as any).game.profiles.find((p: any) => p.name === 'Maria')?.rooms ?? 0).toBe(0)
    const again = await put({ roomId: 'twin', date: '2026-12-02', status: 'ready' })
    expect(again.celebration.award.xp).toBeGreaterThanOrEqual(10); expect(again.profile.rooms).toBe(1)
    const g = await (await call('GET', '/api/staff/housekeeping')).json() as any
    expect(g.game.profiles[0]).toMatchObject({ name: 'Maria', rooms: 1 }); expect(g.game.week[0]).toMatchObject({ name: 'Maria', rooms: 1 })
  })
  it('lets only the person who marked a room ready undo it', async () => {
    await put({ roomId: 'twin', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' })
    const done = await put({ roomId: 'twin', date: '2026-12-02', status: 'ready' })
    expect(done.canUndo).toBe(true); expect(done.state.undo).toBeUndefined()   // the points snapshot never leaves the server
    await repo.updateProfile(repo.profiles.find((p) => p.username === 'joy')!.id, { job: 'housekeeping' as never })   // a cleaner who is allowed to use housekeeping, but did not finish this room
    const other = await adminCookie()
    const no = await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: '2026-12-02', status: 'cleaning' }, other)
    expect(no.status).toBe(403); expect(((await no.json()) as any).message).toContain('marked this room ready')
    expect((await call('PUT', '/api/staff/housekeeping', { roomId: 'twin', date: '2026-12-02', status: 'cleaning' })).status).toBe(200)   // the person who finished it can
  })
  it('only the latest finished room of a cleaner keeps its points snapshot', async () => {
    await put({ roomId: 'twin', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' }); await put({ roomId: 'twin', date: '2026-12-02', status: 'ready' })
    await put({ roomId: 'single', date: '2026-12-02', cleaner: 'Maria', status: 'cleaning' }); await put({ roomId: 'single', date: '2026-12-02', status: 'ready' })
    const g = await (await call('GET', '/api/staff/housekeeping')).json() as any
    expect(g.game.profiles.find((p: any) => p.name === 'Maria').rooms).toBe(2)
    await put({ roomId: 'single', date: '2026-12-02', status: 'cleaning' })   // the last one: its points go back
    expect(((await (await call('GET', '/api/staff/housekeeping')).json()) as any).game.profiles.find((p: any) => p.name === 'Maria').rooms).toBe(1)
  })
  it('gives no points to a room nobody is assigned to', async () => {
    const r = await put({ roomId: 'twin', date: '2026-12-21', status: 'ready' })
    expect(r.celebration).toBeNull(); expect(r.profile).toBeNull()
  })
})

describe('payments received', () => {
  it('records payments against an inquiry, learns new methods, and keeps removal to super admins', async () => {
    const row = await repo.createInquiry({ idempotencyKey: 'pay1', refCode: 'BQ-PAY1', checkIn: '2026-12-20', checkOut: '2026-12-22', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote: { nights: 2, total: 5000 } as never, priceVersion: 3 } as never)
    const url = `/api/staff/inquiries/${row.id}/payments`
    const r = await call('POST', url, { date: '2026-12-14', amount: 1500.5, method: 'Maya', note: 'deposit' })
    expect(r.status).toBe(201)
    const j = await r.json() as any
    expect(j.payments[0]).toMatchObject({ cents: 150050, method: 'Maya', ref: 'BQ-PAY1' })
    expect(j.methods).toContain('Maya')
    expect((await call('POST', url, { date: '2026-12-14', amount: 0, method: 'Cash' })).status).toBe(400)
    const del = await call('DELETE', `${url}/${j.payments[0].id}`)
    expect(del.status).toBe(200)
    expect(((await del.json()) as any).payments).toHaveLength(0)
  })
  it('refuses bad payments and a payment on an unknown inquiry', async () => {
    const none = '00000000-0000-4000-8000-000000000000'
    expect((await call('GET', `/api/staff/inquiries/${none}/payments`)).status).toBe(404)
    expect((await call('POST', `/api/staff/inquiries/${none}/payments`, { date: '2026-12-14', amount: 100, method: 'Cash' })).status).toBe(404)
    expect((await call('POST', '/api/admin/zreadings', { date: '2026-12-14', float: 500, counted: 1200 })).status).toBe(201)
    const book = await (await call('GET', '/api/admin/payments')).json() as any
    expect(book.z[0]).toMatchObject({ float: 50000, counted: 120000, expected: 50000, diff: 70000 })
    expect((await call('POST', '/api/admin/zreadings', { date: 'x', float: 1, counted: 1 })).status).toBe(400)
  })
})

describe('owner books and calendar', () => {
  it('saves the capital and returns the books and the room calendar', async () => {
    expect((await call('PUT', '/api/admin/capital', { amount: 250000, since: '2026-01-01', note: 'build' })).status).toBe(200)
    expect((await call('PUT', '/api/admin/capital', { amount: -1 })).status).toBe(400)
    const f = await (await call('GET', '/api/admin/finance')).json() as any
    expect(f.capital).toEqual({ cents: 25000000, since: '2026-01-01', note: 'build' }); expect(f.payments.items).toEqual([]); expect(Array.isArray(f.expenses.items)).toBe(true)
    const c = await (await call('GET', '/api/staff/calendar')).json() as any
    expect(Array.isArray(c.rooms)).toBe(true); expect(Array.isArray(c.stays)).toBe(true)
  })
})

describe('books keep past months', () => {
  it('lists a booking from months ago on the calendar and lets a super admin verify its money', async () => {
    const row = await repo.createInquiry({ idempotencyKey: 'old1', refCode: 'BQ-OLD1', checkIn: '2026-03-10', checkOut: '2026-03-12', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote: { nights: 2, total: 5000 } as never, priceVersion: 3 } as never)
    await repo.setStatus(row.id, 'Booked', 'x')
    const c = await (await call('GET', '/api/staff/calendar')).json() as any
    expect(c.stays.some((s: any) => s.ref === 'BQ-OLD1' && s.from === '2026-03-10')).toBe(true)
    expect(c.months[0] <= '2026-03').toBe(true)
    const v = await call('PUT', '/api/admin/payments/verify', { inquiryId: row.id, on: true })
    expect(v.status).toBe(200); expect(Object.keys(((await v.json()) as any).verified)).toContain(row.id)
    const off = await (await call('PUT', '/api/admin/payments/verify', { inquiryId: row.id, on: false })).json() as any
    expect(off.verified[row.id]).toBeUndefined()
  })
})

describe('every source in the books', () => {
  it('lists sheet stays and hand-typed bookings, takes a price and a payment for them, and counts them as sales', async () => {
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-02-05', checkOut: '2026-02-08', note: 'Maria Santos\n2 PAX' }], null as never)
    const list = async () => await (await call('GET', '/api/admin/bookings')).json() as any
    let rows = (await list()).rows as any[]
    const sheet = rows.find((r) => r.guest === 'Maria Santos'); expect(sheet).toMatchObject({ kind: 'stay', source: 'sheet', totalCents: null })
    expect((await call('PUT', '/api/admin/bookings/price', { key: sheet.id, amount: 4500 })).status).toBe(200)
    expect((await call('POST', '/api/admin/bookings/payments', { key: sheet.id, date: '2026-02-05', amount: 1000, method: 'Cash', note: '' })).status).toBe(201)
    const man = await call('POST', '/api/admin/bookings/manual', { guest: 'Walk In', roomId: 'twin', from: '2026-01-10', to: '2026-01-12', amount: 3000, note: 'direct' })
    expect(man.status).toBe(201)
    const out = await list(); rows = out.rows
    expect(rows.find((r: any) => r.id === sheet.id).totalCents).toBe(450000); expect(rows.find((r: any) => r.guest === 'Walk In')).toMatchObject({ source: 'manual', totalCents: 300000 })
    expect(out.book.items.some((p: any) => p.inquiryId === sheet.id)).toBe(true)
    const f = await (await call('GET', '/api/admin/finance')).json() as any
    expect(f.sales['2026-02']).toBe(450000); expect(f.sales['2026-01']).toBe(300000)
    const cal = await (await call('GET', '/api/staff/calendar')).json() as any
    expect(cal.stays.some((s: any) => s.who === 'Walk In')).toBe(true)
    expect((await call('PUT', '/api/admin/bookings/payments/verify', {})).status).not.toBe(500)
    expect((await call('POST', '/api/admin/bookings/manual', { guest: 'X', roomId: 'nope', from: '2026-01-10', to: '2026-01-12', amount: 1, note: '' })).status).toBe(422)
  })
})

describe('finished stays from the sheets are kept', () => {
  it('keeps past stays from sheet 1 and sheet 2 and lists them in the books', async () => {
    const { parseSheet, keepPast } = await import('../src/sheet')
    const { buildGridStays } = await import('../src/grid')
    const rooms = [{ id: 'twin', name: 'Twin Room' }]
    const p = parseSheet('Room,Check-in,Check-out,Details\nTwin Room,2026-03-10,2026-03-12,Old Guest\nTwin Room,2026-12-20,2026-12-22,New Guest\n', rooms, { dateOrder: 'mdy', names: {} }, '2026-12-15')
    expect(p.past).toEqual([{ roomId: 'twin', checkIn: '2026-03-10', checkOut: '2026-03-12', note: 'Old Guest' }]); expect(p.stays).toHaveLength(1)
    const g = buildGridStays([{ date: '2026-03-10', text: 'Ana\n2 PAX\nTwin Room' }, { date: '2026-03-11', text: 'Ana\n2 PAX\nTwin Room' }], rooms, {}, { aliases: {}, lastDay: 'night' }, '2026-12-15')
    expect(g.stays).toHaveLength(0); expect(g.past.length).toBe(1)
    await keepPast(repo, 'sheet_past', p.past); await keepPast(repo, 'sheet_past', p.past)
    expect(((await repo.setting('sheet_past', [])) as unknown[]).length).toBe(1)
    const rows = (await (await call('GET', '/api/admin/bookings')).json() as any).rows as any[]
    expect(rows.some((r) => r.guest === 'Old Guest' && r.from === '2026-03-10')).toBe(true)
  })
})

describe('ghost bookings', () => {
  it('lets a super admin hide a wrong sheet booking, keeps it out of the totals and the calendar, and refuses when money is recorded', async () => {
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-09-29', checkOut: '2026-09-30', note: 'Lavinia\n2 PAX' }], null as never)
    const list = async () => (await (await call('GET', '/api/admin/bookings')).json() as any).rows as any[]
    const row = (await list()).find((r) => r.guest === 'Lavinia'); expect(row).toBeTruthy()
    await call('PUT', '/api/admin/bookings/price', { key: row.id, amount: 1000 })
    expect((await call('PUT', '/api/admin/bookings/hide', { key: row.id, hidden: true })).status).toBe(200)
    expect((await list()).find((r) => r.guest === 'Lavinia')).toMatchObject({ hidden: true })
    const f = await (await call('GET', '/api/admin/finance')).json() as any; expect(f.sales['2026-09'] ?? 0).toBe(0)
    const cal = await (await call('GET', '/api/staff/calendar')).json() as any; expect(cal.stays.some((s: any) => s.who === 'Lavinia')).toBe(false)
    expect((await call('PUT', '/api/admin/bookings/hide', { key: row.id, hidden: false })).status).toBe(200)
    expect((await list()).find((r) => r.guest === 'Lavinia').hidden).toBeUndefined()
    await call('POST', '/api/admin/bookings/payments', { key: row.id, date: '2026-09-29', amount: 100, method: 'Cash', note: '' })
    expect((await call('PUT', '/api/admin/bookings/hide', { key: row.id, hidden: true })).status).toBe(409)
  })
})

describe('room video', () => {
  const room = { id: 'twin', name: 'Twin', tagline: '', floor: '', floorNote: '', description: '', bed: '', size: '', amenities: [], photos: [], visible: true }
  it('keeps a playable link, shows it to guests, and clears it', async () => {
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, video: ' https://youtu.be/dQw4w9WgXcQ ' }] })).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json()) as any).rooms[0].video).toBe('https://youtu.be/dQw4w9WgXcQ')
    expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, video: '' }] })).status).toBe(200)
    expect(((await (await call('GET', '/api/site', undefined, '')).json()) as any).rooms[0].video).toBeUndefined()
  })
  it('refuses links that are not videos or not https', async () => {
    for (const video of ['https://example.com/page', 'http://youtu.be/dQw4w9WgXcQ', 'javascript:alert(1)']) expect((await call('PUT', '/api/admin/rooms', { rooms: [{ ...room, video }] })).status).toBe(400)
  })
})

describe('the master switch', () => {
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv', boardUrl = 'https://script.google.com/macros/s/AKboard/exec?key=abcdef123456'
  const opts = { checkout: 'night', textCounts: false, tabs: '', colors: '', parking: '' }
  it('needs the staff board first, freezes both sheets, and reads them again when switched off', async () => {
    await call('PUT', '/api/admin/sheet', { url: sheetUrl, dateOrder: 'dmy', names: { twin: 'Rm 1' }, ...opts })
    const refused = await call('PUT', '/api/admin/master', { on: true })
    expect(refused.status).toBe(409); expect(((await refused.json()) as any).error).toBe('no-board')
    await call('PUT', '/api/admin/board', { url: boardUrl })
    const on = await call('PUT', '/api/admin/master', { on: true })
    expect(on.status).toBe(200)
    const j = await on.json() as any
    expect(j.master.on).toBe(true); expect(j.master.since).toBe(NOW); expect(j.master.by).toBe('Mara')
    // frozen: a sync does not even ask Google, and the stays the site already holds are kept
    let asked = 0
    const { syncSheet } = await import('../src/sheet'), { syncGrid } = await import('../src/grid')
    const f = (async () => { asked++; return new Response('') }) as unknown as typeof fetch
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-22' }], null)
    expect(await syncSheet(repo, f, NOW, '2026-12-02')).toBeNull(); expect(await syncGrid(repo, f, NOW, '2026-12-02', true)).toBeNull()
    expect(asked).toBe(0); expect(await repo.setting('sheet_stays', [])).toHaveLength(1)
    expect(repo.auditLog.some((a) => a.action === 'master.on')).toBe(true)
    // off again: the sheet is read once more
    expect(((await (await call('PUT', '/api/admin/master', { on: false })).json()) as any).master.on).toBe(false)
    await syncSheet(repo, f, NOW, '2026-12-02'); expect(asked).toBe(1)
    expect(repo.auditLog.some((a) => a.action === 'master.off')).toBe(true)
  })
  it('is for owners only and refuses odd input', async () => {
    expect((await call('GET', '/api/admin/master', undefined, await adminCookie())).status).toBe(403)
    expect((await call('PUT', '/api/admin/master', { on: true }, await adminCookie())).status).toBe(403)
    expect((await call('PUT', '/api/admin/master', { on: 'yes' })).status).toBe(400)
    expect((await call('PUT', '/api/admin/master', {})).status).toBe(400)
  })
})

describe('room check', () => {
  const DAY = '2026-12-02'   // today in Manila at NOW
  let bookedId = ''
  const rows = async (day = DAY, c = cookie) => (await (await call('GET', `/api/admin/roomcheck?day=${day}`, undefined, c)).json() as any).rows as any[]
  const rowOf = async (room: string, day = DAY, c = cookie) => (await rows(day, c)).find((r) => r.room === room)
  const save = (roomId: string, manual: unknown, day = DAY, c = cookie) => call('PUT', '/api/admin/roomcheck', { day, roomId, manual }, c)
  const juan = { status: 'occupied', guest: 'JUAN dela cruz', pax: 2, checkIn: '2026-12-01', checkOut: '2026-12-04' }
  beforeEach(async () => {
    const quote = { ok: true, nights: 3, lines: [], subtotal: 4500, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 4500, settingsVersion: 3 } as never
    const i = await repo.createInquiry({ idempotencyKey: 'rc1', refCode: 'BQ-RC01', checkIn: '2026-12-01', checkOut: '2026-12-04', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3, contact: { name: 'Juan Dela Cruz', phone: '', email: '' } })
    await repo.setStatus(i.id, 'Booked', 'x'); bookedId = i.id
  })
  it('shows each room with what the system holds and says nobody has checked yet', async () => {
    const r = await rows()
    expect(r.map((x) => x.room)).toEqual(['Twin', 'Family'])
    expect(r[0]).toMatchObject({ state: 'unchecked', record: null, system: { status: 'occupied', guest: 'JUAN DELA CRUZ', pax: 2, checkIn: '2026-12-01', checkOut: '2026-12-04' } })
    expect(r[1]).toMatchObject({ state: 'unchecked', system: { status: 'vacant' } })
  })
  it('makes the manual record final when it agrees with the system, however the name is written', async () => {
    const ok = await (await save('twin', juan)).json() as any
    expect(ok.row.state).toBe('agreed'); expect(ok.row.record.final).toMatchObject({ how: 'agreed', mark: { status: 'occupied', pax: 2 }, by: 'Mara' })
    expect((await rowOf('Twin')).record.manual).toMatchObject({ by: 'Mara', mark: { guest: 'JUAN dela cruz' } })
    expect((await (await save('family', { status: 'vacant' })).json() as any).row.state).toBe('agreed')
    expect((await (await call('GET', '/api/admin/roomcheck/alerts')).json() as any).total).toBe(0)
  })
  it('keeps a disagreement open, tells staff about it, and clears it when either record is corrected', async () => {
    const bad = await (await save('twin', { status: 'vacant' })).json() as any   // the book says empty, the system says Juan is in
    expect(bad.row).toMatchObject({ state: 'mismatch', diff: ['status'] }); expect(bad.row.record.final).toBeNull()
    let a = await (await call('GET', '/api/admin/roomcheck/alerts')).json() as any
    expect(a.total).toBe(1); expect(a.days).toEqual([{ day: DAY, mismatches: [{ room: 'Twin', diff: ['status'] }] }]); expect(a.unchecked.today).toBe(1)   // family still unchecked
    // fixing the system record (the stay is cancelled) makes the two agree, and that becomes final without anyone saving again
    await repo.setStatus(bookedId, 'Cancelled', 'x')
    const fixed = await rowOf('Twin'); expect(fixed.state).toBe('agreed'); expect(fixed.record.final).toMatchObject({ how: 'fixed', mark: { status: 'vacant' } })
    a = await (await call('GET', '/api/admin/roomcheck/alerts')).json() as any; expect(a.total).toBe(0)
  })
  it('raises a flag when the system changes after a record was proofed, and again when the manual one is corrected', async () => {
    await save('twin', juan)
    await repo.setStatus(bookedId, 'Cancelled', 'x')    // someone removed the stay afterwards
    expect((await rowOf('Twin')).state).toBe('changed')
    expect((await (await call('GET', '/api/admin/roomcheck/alerts')).json() as any).total).toBe(1)
    const again = await (await save('twin', { status: 'vacant' })).json() as any; expect(again.row.state).toBe('agreed')
  })
  it('names what differs: the guest, the number of guests or the check-out', async () => {
    const r = await (await save('twin', { ...juan, guest: 'Maria', pax: 3, checkOut: '2026-12-05' })).json() as any
    expect(r.row.diff).toEqual(['guest', 'pax', 'checkOut'])
  })
  it('only takes a record for today or a day that has passed, for a room that exists, with a status', async () => {
    expect((await save('twin', juan, '2026-12-03')).status).toBe(400)
    expect((await save('nope', juan)).status).toBe(404)
    expect((await save('twin', { status: 'asleep' })).status).toBe(400)
    expect((await call('GET', '/api/admin/roomcheck?day=soon')).status).toBe(400)
    expect((await save('twin', juan, '2026-12-01')).status).toBe(200)    // a day gone by can still be recorded
  })
  it('lets Front desk and the Manager do it, the Auditor look only, and keeps out everyone else', async () => {
    const joy = repo.profiles.find((p) => p.username === 'joy')!, joyCookie = await adminCookie()
    expect((await save('twin', juan, DAY, joyCookie)).status).toBe(200)                 // no job yet counts as Front desk
    await repo.updateProfile(joy.id, { job: 'auditor' as never })
    expect((await call('GET', `/api/admin/roomcheck?day=${DAY}`, undefined, joyCookie)).status).toBe(200)
    expect((await save('twin', juan, DAY, joyCookie)).status).toBe(403)
    await repo.updateProfile(joy.id, { job: 'housekeeping' as never })
    expect((await call('GET', `/api/admin/roomcheck?day=${DAY}`, undefined, joyCookie)).status).toBe(403)
    expect((await call('GET', `/api/admin/roomcheck?day=${DAY}`, undefined, '')).status).toBe(401)
  })
  it('keeps the sheet connection for owners, and sends the sheet each day with the three records', async () => {
    await repo.updateProfile(repo.profiles.find((p) => p.username === 'joy')!.id, { job: 'manager' as never })
    const joyCookie = await adminCookie()
    const URL = 'https://script.google.com/macros/s/X/exec?key=secret-123456'
    expect((await call('PUT', '/api/admin/roomcheck/sheet', { url: URL }, joyCookie)).status).toBe(403)
    expect((await call('PUT', '/api/admin/roomcheck/sheet', { url: 'https://example.com/x' })).status).toBe(400)
    expect((await call('PUT', '/api/admin/roomcheck/sheet', { url: URL })).status).toBe(200)
    await save('twin', { status: 'vacant' })      // disagrees
    await save('family', { status: 'vacant' })    // agrees
    const sent: any[] = []
    const f = (async (_u: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return new Response('{"ok":true}') }) as never
    const { syncRoomChecks } = await import('../src')
    expect((await syncRoomChecks(repo, f, NOW, DAY, true))?.ok).toBe(true)
    const day = sent[0].days[0]; expect(sent[0].kind).toBe('roomcheck'); expect(day.day).toBe(DAY)
    const twin = day.rows.find((r: any) => r.room === 'Twin'), family = day.rows.find((r: any) => r.room === 'Family')
    expect(twin).toMatchObject({ state: 'mismatch', differs: ['status'], system: { status: 'occupied', guest: 'JUAN DELA CRUZ' }, manual: { status: 'vacant', by: 'Mara' }, final: null })
    expect(family).toMatchObject({ state: 'agreed', manual: { status: 'vacant' }, final: { status: 'vacant', how: 'agreed' } })
    // nothing changed: nothing is sent again; a change in the system's record is sent so the sheet shows it
    sent.length = 0
    await syncRoomChecks(repo, f, NOW + 120_000, DAY); expect(sent).toHaveLength(0)
    await repo.setStatus(bookedId, 'Cancelled', 'x')
    await syncRoomChecks(repo, f, NOW + 240_000, DAY); expect(sent[0].days[0].rows.find((r: any) => r.room === 'Twin').state).toBe('agreed')
    // a script that refuses is reported, not hidden
    const refuse = (async () => new Response('{"ok":false,"error":"bad key"}')) as never
    await save('twin', { status: 'closed' })
    expect(await syncRoomChecks(repo, refuse, NOW + 400_000, DAY)).toMatchObject({ ok: false, error: 'bad key' })
  })
})
