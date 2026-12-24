import { describe, expect, it } from 'vitest'
import { MemoryRepository } from '../src/memory'
import { csvRows, DEFAULT_SHEET, feedUrl, makeMatcher, parseDate, parseSheet, scanColors, syncSheet } from '../src/sheet'
import { buildGridStays } from '../src/grid'

const rooms = [{ id: 'twin', name: 'Twin Room' }, { id: 'family', name: 'Family Room' }, { id: 'barkada', name: 'Barkada Room' }]
const cfg = { dateOrder: 'mdy' as const, names: { barkada: 'Rm 8' } }
const today = '2026-12-01'

describe('reading dates', () => {
  it('understands the usual spreadsheet formats', () => {
    expect(parseDate('2026-12-05', 'mdy')).toBe('2026-12-05')
    expect(parseDate('12/5/2026', 'mdy')).toBe('2026-12-05')
    expect(parseDate('12/5/2026', 'dmy')).toBe('2026-05-12')
    expect(parseDate('25/12/2026', 'mdy')).toBe('2026-12-25')
    expect(parseDate('Dec 5, 2026', 'mdy')).toBe('2026-12-05')
    expect(parseDate('5 December 2026', 'mdy')).toBe('2026-12-05')
    expect(parseDate('31/02/2026', 'dmy')).toBeNull()
    expect(parseDate('soon', 'mdy')).toBeNull()
  })
  it('reads quoted cells and line breaks', () => { expect(csvRows('a,"b, c",d\r\n"x ""y""",2\n')).toEqual([['a', 'b, c', 'd'], ['x "y"', '2']]) })
})

describe('reading the sheet', () => {
  const csv = (rows: string[]) => ['Room,Check-in,Check-out,Notes', ...rows].join('\n')
  it('turns each room\'s rows into closed nights, matching by name, id or the sheet name', () => {
    const r = parseSheet(csv(['Twin Room,2026-12-10,2026-12-12,x', 'family,12/20/2026,12/23/2026,', 'Rm 8,2026-12-24,2026-12-26,']), rooms, cfg, today)
    expect(r.blocks).toEqual([{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-12' }, { roomId: 'family', checkIn: '2026-12-20', checkOut: '2026-12-23' }, { roomId: 'barkada', checkIn: '2026-12-24', checkOut: '2026-12-26' }])
  })
  it('a spare (parking) name holds a stay without blocking any room or being flagged', () => {
    const r = parseSheet(csv(['Spare,2026-12-10,2026-12-12,parked', 'spare ,2026-12-15,2026-12-16,', 'Twin Room,2026-12-20,2026-12-22,x', 'Spare']), rooms, { ...cfg, parking: 'Spare, Extra' }, today)
    expect(r.parked).toBe(2)
    expect(r.blocks).toEqual([{ roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-22' }])
    expect(r.unmatched).toEqual([])
    const off = parseSheet(csv(['Spare,2026-12-10,2026-12-12,x']), rooms, { ...cfg, parking: '' }, today)
    expect(off.parked).toBe(0); expect(off.unmatched).toEqual(['Spare'])
  })
  it('merges overlapping and touching stays so the database never sees an overlap', () => {
    const r = parseSheet(csv(['Twin Room,2026-12-10,2026-12-14,', 'Twin Room,2026-12-12,2026-12-16,', 'Twin Room,2026-12-16,2026-12-18,', 'Twin Room,2026-12-20,2026-12-21,']), rooms, cfg, today)
    expect(r.blocks).toEqual([{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-18' }, { roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-21' }])
  })
  it('reports rooms it does not know and dates it cannot read, and still uses the good rows', () => {
    const r = parseSheet(csv(['Penthouse,2026-12-10,2026-12-12,', 'Twin Room,someday,2026-12-12,', 'Twin Room,2026-12-12,2026-12-10,', 'Twin Room,2026-12-30,2027-01-02,']), rooms, cfg, today)
    expect(r.unmatched).toEqual(['Penthouse']); expect(r.bad.map((b) => b.line)).toEqual([3, 4]); expect(r.blocks).toHaveLength(1)
  })
  it('skips finished stays and blank lines; finds the header below a title row', () => {
    const r = parseSheet(['Atelevi bookings,,', 'Room,Check in,Check out', 'Twin Room,2026-01-01,2026-01-03', ',,', 'Twin Room,2026-12-10,2026-12-11'].join('\n'), rooms, cfg, today)
    expect(r.blocks).toEqual([{ roomId: 'twin', checkIn: '2026-12-10', checkOut: '2026-12-11' }])
  })
  it('refuses a sheet without the three columns', () => { expect(() => parseSheet('a,b\n1,2', rooms, cfg, today)).toThrow(/Room, Check-in and Check-out/) })
})

describe('rooms listed without dates', () => {
  it('counts as a room that exists, not a bad row', () => {
    const r = parseSheet('Room,Check-in,Check-out\nTwin Room,,\nPenthouse,,\nFamily Room,2026-12-10,2026-12-12', rooms, cfg, today)
    expect(r.bad).toEqual([]); expect(r.seen).toEqual([{ name: 'Twin Room', roomId: 'twin', also: [] }, { name: 'Penthouse', roomId: null, also: [] }, { name: 'Family Room', roomId: 'family', also: [] }])
    expect(r.unmatched).toEqual(['Penthouse']); expect(r.blocks).toHaveLength(1)
  })
})

describe('the same room written differently from month to month', () => {
  const sys = [{ id: 'r1', name: 'ROOM 1 (2ND FLOOR)' }, { id: 'b1', name: 'B1(2-3pax) (2ND FLOOR)' }, { id: 'r5a', name: 'ROOM 5 (2ND FLOOR)' }, { id: 'r5b', name: 'ROOM 5 (4TH FLOOR)' }]
  const csv = (labels: string[]) => ['Room,Check-in,Check-out', ...labels.map((l) => `"${l}",2026-12-10,2026-12-12`)].join('\n')
  const run = (labels: string[], rooms = sys) => parseSheet(csv(labels), rooms, { dateOrder: 'mdy', names: {} }, today)
  it('matches a name with another floor spelling, a building note, or no floor note', () => {
    const r = run(['ROOM 1 (2nd floor)', 'ROOM 1', 'B1(2-3pax) (2ND FLOOR(building 2))', 'B1(2-3pax)'])
    expect(r.unmatched).toEqual([]); expect(r.blocks.map((b) => b.roomId).sort()).toEqual(['b1', 'r1'])   // merged: the same room twice on one night is one block
    expect(r.seen.map((x) => x.roomId)).toEqual(['r1', 'b1'])
  })
  it('keeps two rooms that share a name apart, and will not guess when the floor is missing', () => {
    const r = run(['ROOM 5 (2ND FLOOR)', 'ROOM 5 (4TH FLOOR)', 'room 5'])
    expect(r.seen).toEqual([{ name: 'ROOM 5 (2ND FLOOR)', roomId: 'r5a', also: [] }, { name: 'ROOM 5 (4TH FLOOR)', roomId: 'r5b', also: [] }, { name: 'room 5', roomId: null, also: [] }])
  })
  it('lists the variants of a room that has no system room yet as one room', () => {
    const r = run(['B7 (Family 4-5) (3RD FLOOR)', 'B7 (Family 4-5)', 'B7 (Family 4-5) (3RD FLOOR(building 2))'], [])
    expect(r.seen).toEqual([{ name: 'B7 (Family 4-5) (3RD FLOOR)', roomId: null, also: ['B7 (Family 4-5)'] }])
  })
  it('does not ask for rooms that only appear in finished stays', () => {
    const r = parseSheet('Room,Check-in,Check-out\nROOM 9,2026-01-01,2026-01-03\nROOM 1 (2ND FLOOR),2026-12-10,2026-12-12', sys, { dateOrder: 'mdy', names: {} }, today)
    expect(r.seen.map((x) => x.name)).toEqual(['ROOM 1 (2ND FLOOR)'])
  })
  it('accepts several names for one room', () => {
    const r = parseSheet(csv(['Rm One', 'Room Uno']), sys, { dateOrder: 'mdy', names: { r1: 'Rm One; Room Uno' } }, today)
    expect(r.unmatched).toEqual([])
  })
})

describe('which months the calendar covers', () => {
  it('merges the covered months and keeps gaps between them', () => {
    const csv = 'Room,Check-in,Check-out\n@covered,2026-12-01,2027-01-01\n@covered,2027-01-01,2027-02-01\n@covered,2027-04-01,2027-05-01\nTwin Room,2026-12-10,2026-12-12'
    const r = parseSheet(csv, rooms, cfg, today)
    expect(r.coverage).toEqual([{ from: '2026-12-01', to: '2027-02-01' }, { from: '2027-04-01', to: '2027-05-01' }]); expect(r.bad).toEqual([]); expect(r.seen.map((x) => x.name)).toEqual(['Twin Room'])
  })
})

describe('the link sent to the calendar script', () => {
  const s = { ...DEFAULT_SHEET, url: 'https://script.google.com/macros/s/AK_1/exec?key=abc' }
  it('carries the choices made on the site', () => {
    const u = new URL(feedUrl({ ...s, checkout: 'leave', textCounts: true, tabs: '2026,Jan-Apr 2027', colors: 'ff9900,ffff00' }))
    expect(u.searchParams.get('key')).toBe('abc'); expect(u.searchParams.get('checkout')).toBe('leave'); expect(u.searchParams.get('text')).toBe('1')
    expect(u.searchParams.get('tabs')).toBe('2026,Jan-Apr 2027'); expect(u.searchParams.get('colors')).toBe('ff9900,ffff00')
  })
  it('leaves a published sheet link alone', () => { const p = 'https://docs.google.com/spreadsheets/d/e/X/pub?output=csv'; expect(feedUrl({ ...s, url: p })).toBe(p) })
})

describe('RM and ROOM mean the same', () => {
  it('matches a sheet label written RM 2 to a room named Room 2, and back', async () => {
    const { makeMatcher } = await import('../src/sheet')
    const m = makeMatcher([{ id: 'a', name: 'Room 2' }, { id: 'b', name: 'RM 3' }], {})
    expect(m('RM 2')).toBe('a'); expect(m('Rm2')).toBe('a'); expect(m('ROOM 2 (2nd floor)')).toBe('a'); expect(m('Room 3')).toBe('b'); expect(m('ROOM3')).toBe('b'); expect(m('Rooms 9')).toBeNull()
  })
})

describe('syncing', () => {
  const mk = () => { const repo = new MemoryRepository({ version: 1, settings: { version: 1, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as never }, rooms.map((r) => ({ ...r, floorNote: null, description: null, capacity: 2, maxExtra: 0 }))); return repo }
  const URL_OK = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv'
  const reply = (body: string, status = 200) => (async () => new Response(body, { status })) as unknown as typeof fetch
  it('closes the nights from the sheet, and reopens them when the sheet changes', async () => {
    const repo = mk(); await repo.putSetting('sheet', { ...DEFAULT_SHEET, url: URL_OK }, null)
    let s = await syncSheet(repo, reply('Room,Check-in,Check-out\nTwin Room,2026-12-10,2026-12-12\nFamily Room,2026-12-11,2026-12-13'), 0, today)
    expect(s?.ok).toBe(true); expect(s?.applied).toBe(2); expect((await repo.closedNights('2026-12-01', '2027-01-01')).map((b) => b.roomId).sort()).toEqual(['family', 'twin'])
    s = await syncSheet(repo, reply('Room,Check-in,Check-out\nFamily Room,2026-12-11,2026-12-13'), 0, today)
    expect((await repo.closedNights('2026-12-01', '2027-01-01')).map((b) => b.roomId)).toEqual(['family'])
  })
  it('also closes the dates of the second spreadsheet, merged with the sheet, only when switched on', async () => {
    const repo = mk(); await repo.putSetting('sheet', { ...DEFAULT_SHEET, url: URL_OK }, null)
    await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-11', checkOut: '2026-12-15', name: 'X', pax: 2 }, { roomId: 'family', checkIn: '2026-12-20', checkOut: '2026-12-22', name: 'Y', pax: 2 }], null)
    const feed = reply('Room,Check-in,Check-out\nTwin Room,2026-12-10,2026-12-12')
    await syncSheet(repo, feed, 0, today)
    expect((await repo.closedNights('2026-12-01', '2027-01-01')).map((b) => `${b.roomId}:${b.checkIn}`)).toEqual(['twin:2026-12-10']) // off: the second sheet only compares
    await repo.putSetting('grid', { close: true }, null)
    await syncSheet(repo, feed, 0, today)
    expect((await repo.closedNights('2026-12-01', '2027-01-01')).map((b) => `${b.roomId}:${b.checkIn}:${b.checkOut}`).sort()).toEqual(['family:2026-12-20:2026-12-22', 'twin:2026-12-10:2026-12-15']) // overlapping stays become one
  })
  it('keeps the last good dates when the sheet cannot be read', async () => {
    const repo = mk(); await repo.putSetting('sheet', { ...DEFAULT_SHEET, url: URL_OK }, null)
    await syncSheet(repo, reply('Room,Check-in,Check-out\nTwin Room,2026-12-10,2026-12-12'), 0, today)
    expect((await syncSheet(repo, reply('error: No access'), 0, today))?.error).toMatch(/could not open the calendar: No access/)
    for (const bad of [reply('', 500), reply('<!doctype html><html>sign in</html>'), reply('nothing useful')]) {
      const s = await syncSheet(repo, bad, 0, today); expect(s?.ok).toBe(false); expect(s?.error).toBeTruthy()
      expect(await repo.closedNights('2026-12-01', '2027-01-01')).toHaveLength(1)
    }
  })
  it('accepts the Apps Script web app link too', async () => {
    const { sheetUrlOk } = await import('../src/sheet')
    expect(sheetUrlOk('https://script.google.com/macros/s/AKfycbx_abc-123/exec?key=abc123')).toBe(true)
    expect(sheetUrlOk('https://script.google.com/macros/s/AKfycbx/evil')).toBe(false)
    expect(sheetUrlOk('https://script.google.com.evil.com/macros/s/A/exec')).toBe(false)
  })
  it('only ever fetches a Google Sheets link, and does nothing when none is set', async () => {
    const repo = mk(); let called = 0; const spy = (async () => { called++; return new Response('') }) as unknown as typeof fetch
    expect(await syncSheet(repo, spy, 0, today)).toBeNull()
    await repo.putSetting('sheet', { ...DEFAULT_SHEET, url: 'http://169.254.169.254/latest' }, null)
    expect((await syncSheet(repo, spy, 0, today))?.ok).toBe(false); expect(called).toBe(0)
  })
})

describe('a copied room is independent of its original', () => {
  const rooms = [{ id: 'family', name: 'Family Room' }, { id: 'family-b6', name: 'Family Room B6' }, { id: 'family-2', name: 'Family Room' }]
  it('a linked room is matched only by its links, never by its own name', () => {
    const m = makeMatcher(rooms, { family: 'ROOM 5', 'family-2': 'ROOM 6' })
    expect(m('ROOM 5')).toBe('family'); expect(m('ROOM 6')).toBe('family-2')
    expect(m('Family Room')).toBeNull() // both have links: the name belongs to neither
  })
  it('two unlinked rooms with the same name match neither by name; a unique name still matches', () => {
    const m = makeMatcher([{ id: 'a', name: 'Big Room' }, { id: 'b', name: 'Family Room' }, { id: 'c', name: 'Family Room' }], {})
    expect(m('Big Room')).toBe('a'); expect(m('Family Room')).toBeNull()
  })
  it('second sheet links keep a room off its own name too', () => {
    const days = [{ date: '2026-12-10', text: 'Ana\n2 PAX\nroom 6' }, { date: '2026-12-10', text: 'Bo\n2 PAX\nFamily Room' }]
    const r = buildGridStays(days, rooms, {}, { aliases: { 'room 6': 'family-2' }, lastDay: 'night' }, '2026-12-01')
    expect(r.stays.map((x) => [x.name, x.roomId])).toEqual([['ANA', 'family-2']]) // "Family Room" is two rooms' name: it belongs to neither
  })
})

describe('scanColors', () => {
  const cfg = { url: 'https://script.google.com/macros/s/AKfy/exec?key=abc', dateOrder: 'mdy', names: {}, checkout: 'night', textCounts: false, tabs: '', colors: 'ff9900', parking: '' } as const
  const reply = (body: string) => (async () => new Response(body)) as unknown as typeof fetch
  it('reads the colour list and asks the script with the key, never with the saved colours', async () => {
    let asked = ''
    const f = (async (u: string) => { asked = u; return new Response(JSON.stringify({ colors: [{ hex: '#ff9900', count: 12, room: 'B1', date: '2026-12-07', text: 'Jomar' }, { hex: 'bad', count: 1 }] })) }) as unknown as typeof fetch
    const r = await scanColors({ ...cfg }, f)
    expect(r).toEqual({ colors: [{ hex: '#ff9900', count: 12, room: 'B1', date: '2026-12-07', text: 'Jomar' }] })
    expect(asked).toContain('scan=colors'); expect(asked).toContain('key=abc'); expect(asked).not.toContain('colors=ff9900')
  })
  it('explains an old script, a refused key and a missing link', async () => {
    expect(await scanColors({ ...cfg }, reply('Room,Check-in\n'))).toMatchObject({ error: expect.stringContaining('older version') })
    expect(await scanColors({ ...cfg }, reply('forbidden'))).toMatchObject({ error: expect.stringContaining('refused') })
    expect(await scanColors({ ...cfg, url: '' }, reply('x'))).toMatchObject({ error: expect.stringContaining('Connect') })
  })
})
