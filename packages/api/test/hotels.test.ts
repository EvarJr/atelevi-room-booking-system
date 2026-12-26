import { describe, expect, it } from 'vitest'
import { MemoryRepository, SupabaseRepository } from '../src'
import { DEFAULT_HOTEL, defaultHotel } from '@atelevi/domain/hotels'

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const fake = (handler: (url: string, init?: RequestInit) => Response) => {
  const calls: { url: string; init?: RequestInit }[] = []
  return { f: (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return handler(url, init) }) as unknown as typeof fetch, calls }
}
const prices = { version: 3, settings: { version: 3, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [] } }
const room = { id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 0 }
const stay = (code: string, key: string) => ({ refCode: code, idempotencyKey: key, checkIn: '2027-01-10', checkOut: '2027-01-12', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote: { ok: true, total: 1 } as never, priceVersion: 3 })

describe('more than one hotel (memory)', () => {
  it('the first hotel is the repository itself, so nothing that exists changes', () => {
    const repo = new MemoryRepository(prices, [room])
    expect(repo.hotelId).toBe(DEFAULT_HOTEL); expect(repo.forHotel(DEFAULT_HOTEL)).toBe(repo)
  })
  it('another hotel has its own rooms, settings, prices, inquiries and closed nights', async () => {
    const repo = new MemoryRepository(prices, [room])
    await repo.saveHotel({ ...defaultHotel(), id: 'sunset', name: 'Sunset Palms' }, null)
    const b = repo.forHotel('sunset')
    await b.addRoom({ id: 'sunset--twin', name: 'Sunset Twin', capacity: 2, maxExtra: 0 })
    await b.putSetting('services', { x: 1 }, null); await repo.putSetting('services', { x: 2 }, null)
    await b.createInquiry(stay('BQ-HOT1', 'k1')); await repo.createInquiry(stay('BQ-ATE1', 'k2'))
    expect((await b.rooms()).map((r) => r.id)).toEqual(['sunset--twin']); expect((await repo.rooms()).map((r) => r.id)).toEqual(['twin'])
    expect(await b.setting('services', null)).toEqual({ x: 1 }); expect(await repo.setting('services', null)).toEqual({ x: 2 })
    expect((await b.listInquiries({ limit: 10 })).map((i) => i.refCode)).toEqual(['BQ-HOT1']); expect((await repo.listInquiries({ limit: 10 })).map((i) => i.refCode)).toEqual(['BQ-ATE1'])
    expect((await b.listInquiries({ limit: 10 }))[0].hotelId).toBe('sunset')
    expect((await b.livePrices()).settings.rooms).toEqual([]); expect((await repo.livePrices()).version).toBe(3)
    await b.publishPrices({ ...prices.settings, version: 0 }, 'x', 'nobody'); expect((await repo.livePrices()).version).toBe(3)
  })
  it('staff, sessions and the log are shared by every hotel', async () => {
    const repo = new MemoryRepository(prices, [room])
    await repo.saveHotel({ ...defaultHotel(), id: 'sunset', name: 'Sunset' }, null)
    const b = repo.forHotel('sunset')
    const p = await repo.createProfile({ username: 'mara', displayName: 'Mara', email: 'm@x.ph', role: 'super', authUserId: null, mustChangePassword: false })
    expect((await b.profileById(p.id))?.username).toBe('mara')
    await b.createSession({ tokenHash: 'a'.repeat(64), profileId: p.id, createdAt: 1, expiresAt: 2, lastSeen: 1 }, 'ip', 'ua')
    expect(await repo.sessionByHash('a'.repeat(64))).not.toBeNull()
    await b.deleteSession('a'.repeat(64)); expect(await repo.sessionByHash('a'.repeat(64))).toBeNull()
  })
  it('lists every hotel, the first one first', async () => {
    const repo = new MemoryRepository(prices, [room])
    await repo.saveHotel({ ...defaultHotel(), id: 'sunset', name: 'Sunset', mode: 'request', markupPct: 10 }, null)
    const all = await repo.forHotel('sunset').hotels()
    expect(all.map((h) => h.id)).toEqual([DEFAULT_HOTEL, 'sunset']); expect(all[1].mode).toBe('request')
  })
})

describe('more than one hotel (Supabase)', () => {
  it('limits every query to the hotel, and keeps its settings under its own keys', async () => {
    const { f, calls } = fake(() => reply([]))
    const repo = new SupabaseRepository('https://hotels-a', 'k', f).forHotel('sunset')
    await repo.rooms(); await repo.closedNights('2027-01-01', '2027-01-31'); await repo.setting('services', null); await repo.putSetting('bundles', [], null); await repo.setting('maintenance', null)
    expect(calls[0].url).toContain('public_rooms?') ; expect(calls[0].url).toContain('hotel_id=eq.sunset')
    expect(calls[1].url).toContain('hotel_id=eq.sunset')
    expect(calls[2].url).toContain('key=eq.h%3Asunset%3Aservices')
    expect(JSON.parse(String(calls[3].init!.body)).key).toBe('h:sunset:bundles')
    expect(calls[4].url).toContain('key=eq.maintenance') // shared by every hotel
  })
  it('the first hotel keeps its plain keys', async () => {
    const { f, calls } = fake(() => reply([]))
    const repo = new SupabaseRepository('https://hotels-b', 'k', f)
    await repo.setting('services', null); expect(calls[0].url).toContain('key=eq.services')
  })
  it('before the migration the first hotel works as always, and any other hotel is refused', async () => {
    const { f, calls } = fake((url) => (url.includes('hotel_id') ? reply({ code: '42703', message: 'column public_rooms.hotel_id does not exist' }, 400) : reply([{ id: 'twin', name: 'Twin', floor_note: null, description: null, capacity: 2, max_extra: 0 }])))
    const repo = new SupabaseRepository('https://hotels-c', 'k', f)
    expect((await repo.rooms()).map((r) => r.id)).toEqual(['twin'])
    expect(calls.length).toBe(2); expect(calls[1].url).not.toContain('hotel_id')
    await repo.rooms(); expect(calls.length).toBe(3) // learned: no more failing first tries
    await expect(repo.forHotel('sunset').rooms()).rejects.toThrow(/migration 0016/)
    expect((await repo.hotels()).map((h) => h.id)).toEqual([DEFAULT_HOTEL])
  })
  it('a sheet sync names the hotel, so it replaces only that hotel\'s blocks', async () => {
    const { f, calls } = fake(() => reply(2))
    expect(await new SupabaseRepository('https://hotels-d', 'k', f).forHotel('sunset').replaceSheetBlocks([{ roomId: 'sunset--twin', checkIn: '2027-01-01', checkOut: '2027-01-03' }])).toBe(2)
    expect(JSON.parse(String(calls[0].init!.body)).p_hotel).toBe('sunset')
  })
})
