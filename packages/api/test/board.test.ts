import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, syncBoard, boardMonths } from '../src'
import { boardBody } from '../src/validate'
import type { Settings } from '@atelevi/domain/types'

const script = createRequire(import.meta.url)('../../../docs/apps-script/board-sync.gs') as {
  layoutMonth_: (m: string, rooms: any[], stays: any[]) => { days: number; cols: any[]; blocks: any[] }
  layoutTables_: (today: string, rooms: any[], stays: any[]) => Record<string, { title: string; note: string; head: string[]; rows: any[][]; tone: string[] }[]>
}

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 }, units: ['twin-b'] }], seasons: [], kidRules: [], stayRules: [], promos: [], c: 0 } as unknown as Settings
const rooms = [{ id: 'twin', name: 'Twin', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'twin-b', name: 'Twin B', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const NOW = Date.parse('2026-12-14T04:00:00Z'), TODAY = '2026-12-14'
const URL = 'https://script.google.com/macros/s/X/exec?key=secret-123456'
let repo: MemoryRepository, sent: any[], reply: () => Response
const fetcher = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return reply() }) as unknown as typeof fetch
const ok = (o = {}) => () => new Response(JSON.stringify({ ok: true, rebuilt: 2, pending: 0, ...o }), { status: 200 })
beforeEach(async () => { repo = new MemoryRepository({ version: 3, settings }, rooms); sent = []; reply = ok(); await repo.putSetting('board', { url: URL }, null as never) })

describe('staff board: what the site sends', () => {
  it('sends every booking from the site and both sheets for the months shown, one copy of a booking written twice, with collision notes', async () => {
    await repo.putSetting('sheet_stays', [
      { roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-13', note: 'ANA CRUZ 2 PAX' },   // this month, already finished: still on the board
      { roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM 3 PAX' },
      { roomId: 'twin-b', checkIn: '2026-11-01', checkOut: '2026-11-03', note: 'LAST MONTH' },    // before the first month shown
    ], null as never)
    await repo.putSetting('grid_status', { ok: true }, null as never)
    await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-24', name: 'CY DEE', pax: 2 }], null as never)
    const s = await syncBoard(repo, fetcher, NOW, TODAY)
    expect(s!.ok).toBe(true); expect(sent).toHaveLength(1)
    const p = sent[0]
    expect(p.months[0]).toBe('2026-12'); expect(p.months).toHaveLength(12); expect(p.today).toBe(TODAY)
    expect(p.stays.map((x: any) => x.text.split('\n')[0])).toEqual(['ANA CRUZ 2 PAX', 'BO LIM 3 PAX', 'CY DEE'])
    const bo = p.stays.find((x: any) => x.text.startsWith('BO LIM')), cy = p.stays.find((x: any) => x.text.startsWith('CY DEE'))
    expect(bo.notes[0]).toMatch(/the second sheet has CY DEE/); expect(bo.notes[1]).toMatch(/^To fix: move this stay \(Dec 20 to Dec 23\) to .*twin/i); expect(cy.notes[0]).toMatch(/the booking sheet has BO LIM/)
    expect(p.stays.find((x: any) => x.text.startsWith('ANA')).notes).toEqual([])
    expect(JSON.stringify(p)).not.toContain('secret')
  })
  it('does nothing when nothing changed, sends again when a booking changes, and finishes a big first run', async () => {
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-22', note: 'BO LIM' }], null as never)
    await syncBoard(repo, fetcher, NOW, TODAY); expect(sent).toHaveLength(1)
    expect(await syncBoard(repo, fetcher, NOW + 120_000, TODAY)).toBeNull(); expect(sent).toHaveLength(1)
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM' }], null as never)
    await syncBoard(repo, fetcher, NOW + 180_000, TODAY); expect(sent).toHaveLength(2)
    reply = ok({ pending: 3 }); await syncBoard(repo, fetcher, NOW + 300_000, TODAY, true); sent.length = 0
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM' }], null as never)
    await syncBoard(repo, fetcher, NOW + 420_000, TODAY); expect(sent).toHaveLength(1) // pending: tried again
  })
  it('does nothing without a link, and says what went wrong', async () => {
    await repo.putSetting('board', { url: '' }, null as never)
    expect(await syncBoard(repo, fetcher, NOW, TODAY)).toBeNull()
    await repo.putSetting('board', { url: URL }, null as never)
    reply = () => new Response(JSON.stringify({ ok: false, error: 'The script refused the key.' }), { status: 200 })
    expect((await syncBoard(repo, fetcher, NOW, TODAY))!.error).toMatch(/refused the key/)
    reply = () => new Response('<!DOCTYPE html><html>', { status: 200 })
    expect((await syncBoard(repo, fetcher, NOW + 60_000, TODAY, true))!.error).toMatch(/web page/)
  })
  it('the link is checked, and the months start with this one', () => {
    expect(boardBody({ url: URL })).toEqual({ url: URL }); expect(boardBody({ url: '' })).toEqual({ url: '' })
    expect(() => boardBody({ url: 'https://evil.example/x?key=abc12345' })).toThrow()
    expect(boardMonths('2026-11-30').slice(0, 3)).toEqual(['2026-11', '2026-12', '2027-01'])
  })
})

describe('staff board: how the script lays a month out', () => {
  const R = [{ id: 'a', name: 'Room A' }, { id: 'b', name: 'Room B' }]
  it('merges the nights of one stay, last night = the night before the guest leaves, and puts a room after its neighbour', () => {
    const l = script.layoutMonth_('2026-12', R, [{ key: '1', roomId: 'b', from: '2026-12-10', to: '2026-12-13', text: 'ANA\n2 PAX', src: 'site', notes: [] }])
    expect(l.days).toBe(31); expect(l.cols.map((c) => c.header)).toEqual(['Room A', 'Room B'])
    expect(l.blocks).toEqual([expect.objectContaining({ col: 1, row: 9, len: 3, collision: false, text: 'ANA\n2 PAX' })]) // 10, 11, 12 Dec; the 13th is the check-out day
  })
  it('a stay across two months is cut at the month and says it continues', () => {
    const s = [{ key: '1', roomId: 'a', from: '2026-12-30', to: '2027-01-03', text: 'ANA', src: 'sheet', notes: [] }]
    const dec = script.layoutMonth_('2026-12', R, s).blocks[0], jan = script.layoutMonth_('2027-01', R, s).blocks[0]
    expect(dec).toMatchObject({ row: 29, len: 2 }); expect(dec.text).toMatch(/continues/)
    expect(jan).toMatchObject({ row: 0, len: 2 }); expect(jan.text).toMatch(/^↑ from 30\/12/)
    expect(script.layoutMonth_('2027-02', R, s).blocks).toEqual([])
  })
  it('two guests on the same night get their own columns, both red, nothing is drawn over another', () => {
    const l = script.layoutMonth_('2026-12', R, [
      { key: '1', roomId: 'a', from: '2026-12-15', to: '2026-12-17', text: 'ANA', src: 'sheet', notes: ['the second sheet has BO (Dec 15 to Dec 16)'] },
      { key: '2', roomId: 'a', from: '2026-12-15', to: '2026-12-16', text: 'BO', src: 'grid', notes: ['the booking sheet has ANA'] },
      { key: '3', roomId: 'a', from: '2026-12-17', to: '2026-12-19', text: 'CY', src: 'site', notes: [] },
    ])
    expect(l.cols.map((c) => c.header)).toEqual(['Room A', 'Room A (also booked)', 'Room B'])
    const by = Object.fromEntries(l.blocks.map((b: any) => [b.text, b]))
    expect(by.BO).toMatchObject({ col: 0, collision: true }); expect(by.ANA).toMatchObject({ col: 1, collision: true }); expect(by.CY).toMatchObject({ col: 0, collision: false, row: 16 })
  })
})

describe('staff board: days that already passed are kept', () => {
  it('a stay that the sheets stopped listing once it ended is still drawn for the rest of the month, and no longer sent to the board once the month is over (it stays in the books)', async () => {
    await repo.putSetting('grid_status', { ok: true }, null as never)
    await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-14', name: 'CY DEE', pax: 2 }], null as never)
    await syncBoard(repo, fetcher, NOW, '2026-12-14'); expect(sent[0].stays.map((x: any) => x.text.split('\n')[0])).toEqual(['CY DEE'])
    await repo.putSetting('grid_stays', [], null as never) // the second sheet no longer lists it
    sent.length = 0; await syncBoard(repo, fetcher, NOW + 3 * 86_400_000, '2026-12-17', true)
    expect(sent[0].stays.map((x: any) => x.text.split('\n')[0])).toEqual(['CY DEE'])
    sent.length = 0; await syncBoard(repo, fetcher, NOW + 20 * 86_400_000, '2027-01-03', true)
    expect(sent[0].stays).toEqual([]); expect(((await repo.setting('board_hist', [])) as unknown[]).length).toBe(1)
  })
})

describe('staff board: the table tabs', () => {
  const R = [{ id: 'a', name: 'Room A' }, { id: 'b', name: 'Room B' }, { id: 'c', name: 'Room C' }]
  const st = (o: any) => ({ key: o.who, src: 'site', text: o.who, who: o.who, pax: '2 PAX', ref: '', notes: [], ...o })
  const stays = [
    st({ roomId: 'a', from: '2026-12-10', to: '2026-12-14', who: 'LEAVING' }),        // leaves today, someone arrives in the same room today
    st({ roomId: 'a', from: '2026-12-14', to: '2026-12-16', who: 'ARRIVING' }),
    st({ roomId: 'b', from: '2026-12-12', to: '2026-12-16', who: 'STAYING' }),
    st({ roomId: 'b', from: '2026-12-20', to: '2026-12-22', who: 'LATER', src: 'grid', notes: ['the booking sheet has OTHER', 'To fix: move this stay (Dec 20 to Dec 22) to Room C, free for the whole stay.'] }),
    st({ roomId: 'c', from: '2026-12-01', to: '2026-12-03', who: 'OLD' }),
  ]
  const T = script.layoutTables_('2026-12-14', R, stays)
  it('Today: rooms to clean (urgent first), who arrives and whether the room is ready, who stays on, which rooms are empty', () => {
    const [clean, arrive, staying, free] = T['TODAY']
    expect(clean.rows).toEqual([['Room A', 'LEAVING', '2 PAX', 'Thu 10 Dec', 'Mon 14 Dec', 'URGENT: ARRIVING arrives today']])
    expect(arrive.rows[0]).toEqual(['Room A', 'ARRIVING', '2 PAX', 'Mon 14 Dec', 'Wed 16 Dec', 2, 'Wait: LEAVING leaves today'])
    expect(staying.rows.map((r) => [r[1], r[5]])).toEqual([['STAYING', 2]])
    expect(free.rows).toEqual([['Room C']]) // A and B have guests tonight
  })
  it('All bookings: one row per stay in date order with its status, and the collision text', () => {
    const rows = T['ALL BOOKINGS'][0].rows
    expect(rows.map((r) => [r[1], r[8]])).toEqual([['OLD', 'Checked out'], ['LEAVING', 'Leaves today'], ['STAYING', 'Staying now'], ['ARRIVING', 'Arrives today'], ['LATER', 'Upcoming']])
    expect(rows[4][6]).toBe('Second sheet'); expect(rows[4][9]).toMatch(/OTHER/); expect(T['ALL BOOKINGS'][0].tone[4]).toMatch(/^#/)
  })
  it('Collisions lists only stays that still matter, or says there are none', () => {
    expect(T['COLLISIONS'][0].rows.map((r) => r[1])).toEqual(['LATER'])
    const row = T['COLLISIONS'][0].rows[0]; expect(row[5]).toBe('the booking sheet has OTHER'); expect(row[6]).toBe('move this stay (Dec 20 to Dec 22) to Room C, free for the whole stay.')
    expect(T['ALL BOOKINGS'][0].rows[4][9]).not.toMatch(/To fix/) // the list shows the clash; the fix has its own column
    expect(script.layoutTables_('2026-12-14', R, [])['COLLISIONS'][0].note).toBe('No collisions.')
  })
})

describe('staff board: saving the link', () => {
  it('never writes an empty value into the settings table (the real table refuses it)', async () => {
    const written: [string, unknown][] = []
    const real = repo.putSetting.bind(repo); repo.putSetting = (async (k: string, v: unknown, a: string | null) => { written.push([k, v]); return real(k, v, a) }) as never
    // the same writes the save route makes
    await repo.putSetting('board', { url: URL }, 'me'); await repo.putSetting('board_status', { at: 0, ok: false, stays: 0, months: 0, rebuilt: 0, pending: 0, error: null, hash: null }, 'me')
    expect(written.every(([, v]) => v !== null && v !== undefined)).toBe(true)
    expect((await syncBoard(repo, fetcher, NOW, TODAY))!.ok).toBe(true) // a "never run" status does not hold the first run back
  })
})
