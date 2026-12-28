import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, syncCalendar, collectEvents } from '../src'
import { staffRoomName } from '../src/calendar'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 }, units: ['twin-b'] }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'twin-b', name: 'Twin B', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const target = { url: 'https://script.google.com/macros/s/X/exec', secret: 'cal-secret-1' }
const NOW = Date.parse('2026-12-06T04:00:00Z'), TODAY = '2026-12-06'
const quote = { ok: true, nights: 2, lines: [], total: 3600, settingsVersion: 3 } as never

let repo: MemoryRepository, sent: any[], reply: () => Response
const fetcher = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return reply() }) as unknown as typeof fetch
const ok = (o = {}) => () => new Response(JSON.stringify({ ok: true, created: 1, updated: 0, removed: 0, pending: 0, ...o }), { status: 200 })
const book = async (key: string, ref: string, from: string, to: string, roomId = 'twin', name = 'Maria Cruz') => {
  const i = await repo.createInquiry({ idempotencyKey: key, refCode: ref, checkIn: from, checkOut: to, adults: 2, kids: [], rooms: [{ roomId, adults: 2 }], request: name, quote, priceVersion: 3 })
  await repo.setStatus(i.id, 'Booked', 'x'); return i
}
beforeEach(() => { repo = new MemoryRepository({ version: 3, settings }, rooms); sent = []; reply = ok() })

describe('Google Calendar sync', () => {
  it('sends booked rooms only; without a lead guest name the title has the room, pax and reference', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    const open = await repo.createInquiry({ idempotencyKey: 'k2', refCode: 'BQ-BBBB', checkIn: '2026-12-25', checkOut: '2026-12-27', adults: 2, kids: [], rooms: [{ roomId: 'twin', adults: 2 }], request: undefined, quote, priceVersion: 3 })
    expect(open.status).toBe('New')
    const s = await syncCalendar(repo, target, NOW, TODAY, fetcher)
    expect(s!.ok).toBe(true); expect(sent).toHaveLength(1)
    expect(sent[0].secret).toBe('cal-secret-1'); expect(sent[0].from).toBe(TODAY)
    expect(sent[0].rooms.map((r: any) => r.id)).toEqual(['twin', 'twin-b'])
    expect(sent[0].events).toEqual([expect.objectContaining({ roomId: 'twin', title: 'Twin · 2 PAX · BQ-AAAA', from: '2026-12-20', to: '2026-12-22' })])
    expect(JSON.stringify(sent[0])).not.toContain('Maria'); // the free-text request is never sent
    expect(JSON.stringify(await repo.setting('calendar_status', null))).not.toContain('cal-secret')
  })
  it('also sends the stays kept in the booking sheet, one event per family with the details written in the sheet', async () => {
    await repo.putSetting('sheet_stays', [
      { roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-14', note: 'ERIKA MAE CABANDA 10 PAX RM 1& 2' },
      { roomId: 'twin', checkIn: '2026-12-14', checkOut: '2026-12-16', note: 'DULCE ARPON 4 PAX' },
      { roomId: 'twin-b', checkIn: '2026-12-10', checkOut: '2026-12-14', note: 'ERIKA MAE CABANDA 10 PAX RM 1& 2' },
      { roomId: 'twin-b', checkIn: '2026-12-18', checkOut: '2026-12-19', note: '' },
      { roomId: 'twin-b', checkIn: '2026-11-01', checkOut: '2026-11-03', note: 'OLD' },
    ], null as never)
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    const ev = (await collectEvents(repo, TODAY)).events
    expect(ev.map((e) => e.title).sort()).toEqual(['DULCE ARPON 4 PAX · Twin', 'ERIKA MAE CABANDA 10 PAX RM 1& 2 · Twin', 'ERIKA MAE CABANDA 10 PAX RM 1& 2 · Twin B', 'Twin B · Sheet', 'Twin · 2 PAX · BQ-AAAA'])
    expect(new Set(ev.map((e) => e.key)).size).toBe(ev.length)
    expect(ev.find((e) => e.title.startsWith('DULCE'))!.description).toContain('Details: DULCE ARPON 4 PAX')
  })
  it('shows the lead guest, pax and rooms like the staff sheet, with the details in the description', async () => {
    const i = await repo.createInquiry({ idempotencyKey: 'n1', refCode: 'BQ-NAME', checkIn: '2026-12-20', checkOut: '2026-12-23', adults: 3, kids: [8], rooms: [{ roomId: 'twin', adults: 2 }, { roomId: 'twin-b', adults: 1 }], request: 'late arrival', quote, priceVersion: 3, contact: { name: 'Erika Mae Cabanda', phone: '0917', email: 'e@x.com' } })
    await repo.setStatus(i.id, 'Booked', 'x')
    const ev = (await collectEvents(repo, TODAY)).events
    expect(ev).toHaveLength(2)
    expect(ev[0].title).toBe('ERIKA MAE CABANDA · 4 PAX · Twin & Twin B')
    expect(ev[0].description).toBe('1. Guest: ERIKA MAE CABANDA\n\n2. Pax: 3 adults, 1 kid (age 8)\n\n3. Room: Twin & Twin B\n\n4. Stay: 2026-12-20 to 2026-12-23 (3 nights)\n\n5. Ref: BQ-NAME')
    expect(JSON.stringify(ev)).not.toContain('0917'); expect(JSON.stringify(ev)).not.toContain('late arrival') // phone, email and notes stay out
  })
  it('lists each day\'s check-outs and check-ins for housekeeping and the front office, marking a same-day turnover', async () => {
    await book('m1', 'BQ-M001', '2026-12-08', '2026-12-12', 'twin', 'Ana'); await book('m2', 'BQ-M002', '2026-12-12', '2026-12-14', 'twin'); await book('m3', 'BQ-M003', '2026-12-10', '2026-12-20', 'twin-b')
    await book('m4', 'BQ-M004', '2026-12-01', '2026-12-06', 'twin-b') // leaves today: still needs cleaning
    await book('m5', 'BQ-M005', '2026-11-01', '2026-11-03') // finished
    const { moves, events } = await collectEvents(repo, TODAY)
    expect(moves.map((m) => [m.from, m.title])).toEqual([['2026-12-06', '🔴 Check-out (1) · Twin B'], ['2026-12-08', '🔵 Check-in (1) · Twin'], ['2026-12-10', '🔵 Check-in (1) · Twin B'], ['2026-12-12', '🔴 Check-out (1) · Twin'], ['2026-12-12', '🔵 Check-in (1) · Twin'], ['2026-12-14', '🔴 Check-out (1) · Twin'], ['2026-12-20', '🔴 Check-out (1) · Twin B']])
    expect(moves.every((m) => m.to > m.from && m.roomId === '')).toBe(true); expect(moves.map((m) => m.color)).toEqual(['out', 'in', 'in', 'out', 'in', 'out', 'out']) // out and in get their own colour
    expect(moves.find((m) => m.key === 'move:out:2026-12-12')!.description).toMatch(/^URGENT, clean first \(new guest arrives today\): Twin\n\nRooms to clean on 2026-12-12:\n\n1. Twin · /); expect(moves.find((m) => m.key === 'move:in:2026-12-12')!.description).toContain('Guest leaves this room today')
    expect(events.every((e) => e.roomId !== '')).toBe(true) // the room calendars never get the arrival list
    await syncCalendar(repo, target, NOW, TODAY, fetcher); expect(sent[0].moves).toHaveLength(7)
  })
  it('names each room admin label + room name + floor, without saying anything twice', async () => {
    expect(staffRoomName('Ground floor, left', 'Twin Room', 'Ground floor')).toBe('Ground floor, left · Twin Room')
    expect(staffRoomName('Rm 1', 'Twin Room', '2nd floor')).toBe('Rm 1 · Twin Room · 2nd floor')
    expect(staffRoomName('Twin Room', 'Twin Room', '')).toBe('Twin Room')
    expect(staffRoomName('Rm 1', 'Twin Room', '2nd floor', 'ROOM 1 (4TH FLOOR)')).toBe('ROOM 1 (4TH FLOOR) · Rm 1 · Twin Room · 2nd floor')
    expect(staffRoomName('Rm 1', 'Twin Room', '2nd floor', 'ROOM 1 (2ND FLOOR)')).toBe('ROOM 1 (2ND FLOOR) · Rm 1 · Twin Room') // the sheet name already says the floor
    expect(staffRoomName(undefined, 'Family', undefined)).toBe('Family')
    await repo.putSetting('room_meta', { twin: { label: 'Rm 1' } }, null as never); await repo.putSetting('room_content', [{ id: 'twin', name: 'Twin Room', floorNote: '2nd floor' }], null as never)
    await book('n1', 'BQ-NM01', '2026-12-20', '2026-12-22')
    const c = await collectEvents(repo, TODAY)
    expect(c.rooms.map((r) => r.name)).toEqual(['Rm 1 · Twin Room · 2nd floor', 'Twin B']); expect(c.events[0].title).toBe('Rm 1 · Twin Room · 2nd floor · 2 PAX · BQ-NM01')
    expect(c.moves[0].title).toBe('🔵 Check-in (1) · Rm 1 · Twin Room · 2nd floor')
  })
  it('skips finished stays', async () => {
    await book('k1', 'BQ-OLD1', '2026-11-01', '2026-11-03'); await book('k2', 'BQ-LIVE', '2026-12-05', '2026-12-08', 'twin-b')
    expect((await collectEvents(repo, TODAY)).events.map((e) => e.title)).toEqual(['Twin B · 2 PAX · BQ-LIVE']) // a guest staying now is still shown
  })
  it('does nothing when nothing changed, and sends again when a booking changes or is cancelled', async () => {
    const i = await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    await syncCalendar(repo, target, NOW, TODAY, fetcher); expect(await syncCalendar(repo, target, NOW + 60_000, TODAY, fetcher)).toBeNull(); expect(sent).toHaveLength(1)
    await repo.setStatus(i.id, 'Replied', 'x')   // cancelled: it must disappear from the calendar
    await syncCalendar(repo, target, NOW + 120_000, TODAY, fetcher); expect(sent).toHaveLength(2); expect(sent[1].events).toEqual([])
    expect(await syncCalendar(repo, target, NOW + 6 * 3600_000 + 180_000, TODAY, fetcher)).toBeNull() // nothing changed: Google is not called, however long it has been
  })
  it('reports a refusal or failure, keeps the last state, and retries the next minute', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    reply = () => new Response(JSON.stringify({ ok: false, error: 'wrong secret' }), { status: 200 })
    const s = await syncCalendar(repo, target, NOW, TODAY, fetcher); expect(s!.ok).toBe(false); expect(s!.error).toContain('wrong secret')
    reply = ok(); expect((await syncCalendar(repo, target, NOW + 60_000, TODAY, fetcher))!.ok).toBe(true)
  })
  it('keeps going until the script says it is finished', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    reply = ok({ pending: 4 }); await syncCalendar(repo, target, NOW, TODAY, fetcher)
    expect((await syncCalendar(repo, target, NOW + 60_000, TODAY, fetcher))).not.toBeNull()
    reply = ok(); await syncCalendar(repo, target, NOW + 120_000, TODAY, fetcher); expect(await syncCalendar(repo, target, NOW + 180_000, TODAY, fetcher)).toBeNull()
  })
  it('once the script understands changes, only the changed stays are sent', async () => {
    const a = await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22'); await book('k2', 'BQ-BBBB', '2026-12-24', '2026-12-26')
    reply = ok({ v: 2 }); await syncCalendar(repo, target, NOW, TODAY, fetcher); expect(sent[0].events).toHaveLength(2)   // first time: everything is matched
    expect(await syncCalendar(repo, target, NOW + 60_000, TODAY, fetcher)).toBeNull()
    await book('k3', 'BQ-CCCC', '2026-12-28', '2026-12-30')
    reply = ok({ v: 2, applied: 9 }); const s = await syncCalendar(repo, target, NOW + 120_000, TODAY, fetcher)
    expect(sent[1].mode).toBe('changes'); const stays = (o: any[]) => o.filter((x) => x.op === 'put' && x.event.roomId); expect(stays(sent[1].ops)).toHaveLength(1); expect(stays(sent[1].ops)[0]).toMatchObject({ event: { from: '2026-12-28' } }); expect(sent[1].ops.length).toBeLessThanOrEqual(3)   // the new stay and its check-in and check-out days
    expect(s!.ok).toBe(true); expect(s!.mode).toBe('changes')
    expect(await syncCalendar(repo, target, NOW + 180_000, TODAY, fetcher)).toBeNull()
    await repo.setStatus(a.id, 'Replied', 'x')   // cancelled: one removal
    reply = ok({ v: 2, applied: 9 }); await syncCalendar(repo, target, NOW + 240_000, TODAY, fetcher)
    expect(sent[2].ops).toContainEqual(expect.objectContaining({ op: 'del', from: '2026-12-20', all: true }))
  })
  it('a run that stops early keeps what it did and sends the rest next time, with more time', async () => {
    await book('k1', 'BQ-AAAA', '2026-12-20', '2026-12-22')
    reply = ok({ v: 2 }); await syncCalendar(repo, target, NOW, TODAY, fetcher)
    await book('k2', 'BQ-BBBB', '2026-12-24', '2026-12-26'); await book('k3', 'BQ-CCCC', '2026-12-28', '2026-12-30')
    const total = () => sent[1].ops.length
    reply = ok({ v: 2, applied: 1, pending: 1 }); const s1 = await syncCalendar(repo, target, NOW + 60_000, TODAY, fetcher)
    expect(total()).toBeGreaterThan(2); expect(s1!.pending).toBe(total() - 1)
    reply = ok({ v: 2, applied: 0, pending: 1 }); const s2 = await syncCalendar(repo, target, NOW + 120_000, TODAY, fetcher)
    expect(sent[2].ops).toHaveLength(total() - 1); expect(s2!.tries).toBe(1); expect(sent[2].budgetMs).toBeGreaterThan(sent[1].budgetMs)
    reply = ok({ v: 2, applied: 99 }); const s3 = await syncCalendar(repo, target, NOW + 180_000, TODAY, fetcher)
    expect(sent[3].budgetMs).toBeGreaterThan(sent[2].budgetMs); expect(s3!.pending).toBe(0)
    expect(await syncCalendar(repo, target, NOW + 240_000, TODAY, fetcher)).toBeNull()
  })
  it('is off when no script is connected', async () => { expect(await syncCalendar(repo, undefined, NOW, TODAY, fetcher)).toBeNull(); expect(sent).toHaveLength(0) })
})
