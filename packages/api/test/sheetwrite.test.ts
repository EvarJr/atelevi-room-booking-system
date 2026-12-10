import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, syncSheetWrites, collectEvents } from '../src'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }, { id: 'fam', capacity: 4, maxExtra: 0, extraFee: 0, rates: { 1: 2500, 4: 3500 } }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'fam', name: 'Family', floorNote: null, description: null, capacity: 4, maxExtra: 0 }]
const NOW = Date.parse('2026-12-06T04:00:00Z'), TODAY = '2026-12-06'
const quote = { ok: true, nights: 2, lines: [], total: 3600, settingsVersion: 3 } as never
let repo: MemoryRepository, sent: any[], reply: (b: any) => any
const fetcher = (async (u: string, init: RequestInit) => { const body = JSON.parse(String(init.body)); sent.push({ url: u, body }); return new Response(JSON.stringify(reply(body)), { status: 200 }) }) as unknown as typeof fetch
const book = async (key: string, ref: string, from: string, to: string, roomId = 'twin', contact: any = { name: 'Erika Mae', phone: '0917', email: 'e@x.com' }) => {
  const i = await repo.createInquiry({ idempotencyKey: key, refCode: ref, checkIn: from, checkOut: to, adults: 3, kids: [8], rooms: [{ roomId, adults: 3 }], quote, priceVersion: 3, contact })
  await repo.setStatus(i.id, 'Booked', 'x'); return i
}
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms); sent = []
  reply = (b) => ({ ok: true, results: b.bookings.map((x: any) => ({ ref: x.ref, room: x.room, status: 'written' })), removed: b.remove })
  await repo.putSetting('sheet', { url: 'https://script.google.com/macros/s/ABC/exec?key=K', checkout: 'night' }, null as never)
  await repo.putSetting('sheet_status', { sheetRooms: [{ name: 'ROOM 1 (2ND FLOOR)', roomId: 'twin' }, { name: 'ROOM 2', roomId: 'fam' }] }, null as never)
})

describe('bookings written into the staff spreadsheet', () => {
  it('does nothing until a super admin switches it on', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    expect(await syncSheetWrites(repo, fetcher, NOW, TODAY)).toBeNull(); expect(sent).toHaveLength(0)
  })
  it('sends booked rooms with the sheet\'s own room name and a cell text with name, pax and reference (no phone or email)', async () => {
    await repo.putSetting('sheet_write', { on: true }, null as never)
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22'); await repo.createInquiry({ idempotencyKey: 'n', refCode: 'BQ-NEW1', checkIn: '2026-12-25', checkOut: '2026-12-27', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], quote, priceVersion: 3 })
    const s = await syncSheetWrites(repo, fetcher, NOW, TODAY); expect(s!.ok).toBe(true)
    expect(sent[0].url).toContain('key=K'); expect(sent[0].body.bookings).toEqual([{ ref: 'BQ-AAAA', room: 'ROOM 1 (2ND FLOOR)', checkIn: '2026-12-20', checkOut: '2026-12-22', text: 'ERIKA MAE 4 PAX · BQ-AAAA' }]) // only Booked ones
    expect(JSON.stringify(sent[0])).not.toContain('0917')
    expect(s).toMatchObject({ written: 1, present: 0, problems: [] }); expect(await repo.setting('sheet_written', [])).toEqual(['BQ-AAAA'])
  })
  it('sends nothing again when nothing changed, and asks the sheet to take out a booking that was cancelled', async () => {
    await repo.putSetting('sheet_write', { on: true }, null as never)
    const i = await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    await syncSheetWrites(repo, fetcher, NOW, TODAY); expect(await syncSheetWrites(repo, fetcher, NOW + 60_000, TODAY)).toBeNull(); expect(sent).toHaveLength(1)
    await repo.setStatus(i.id, 'Replied', 'x')
    const s = await syncSheetWrites(repo, fetcher, NOW + 120_000, TODAY); expect(sent[1].body).toEqual({ bookings: [], remove: ['BQ-AAAA'] }); expect(s!.removed).toBe(1)
    expect(await repo.setting('sheet_written', ['x'])).toEqual([])
  })
  it('lists what could not be written, and a room the sheet does not have', async () => {
    await repo.putSetting('sheet_write', { on: true }, null as never)
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22'); await book('k2', 'BQ-BBBB', '2026-12-20', '2026-12-22', 'fam')
    await repo.putSetting('sheet_status', { sheetRooms: [{ name: 'ROOM 1 (2ND FLOOR)', roomId: 'twin' }] }, null as never) // Family is not in the sheet
    reply = (b) => ({ ok: true, results: b.bookings.map((x: any) => ({ ref: x.ref, room: x.room, status: 'conflict', detail: 'The sheet already has "Jomar" on 2026-12-20.' })) })
    const s = await syncSheetWrites(repo, fetcher, NOW, TODAY)
    expect(s!.problems.map((p) => [p.ref, p.detail.slice(0, 18)])).toEqual([['BQ-BBBB', 'This room is not l'], ['BQ-AAAA', 'The sheet already ']])
  })
  it('explains an old script, and a refused key', async () => {
    await repo.putSetting('sheet_write', { on: true }, null as never); await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    const old = (async () => new Response('<html>nope</html>', { status: 200 })) as unknown as typeof fetch
    expect((await syncSheetWrites(repo, old, NOW, TODAY))!.error).toContain('newest availability feed script')
    const no = (async () => new Response('forbidden', { status: 200 })) as unknown as typeof fetch
    expect((await syncSheetWrites(repo, no, NOW + 5000, TODAY, true))!.error).toContain('refused the key')
  })
  it('the calendar does not show a booking twice: a sheet entry that carries a booked reference is left out', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-22', note: 'ERIKA MAE 4 PAX · BQ-AAAA' }, { roomId: 'fam', checkIn: '2026-12-10', checkOut: '2026-12-12', note: 'DULCE 4 PAX' }], null as never)
    expect((await collectEvents(repo, TODAY)).events.map((e) => e.title).sort()).toEqual(['DULCE 4 PAX · Family', 'ERIKA MAE · 4 PAX · Twin'])
  })
})
