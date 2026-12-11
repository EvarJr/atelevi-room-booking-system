import { gridBody } from '../src/validate'
import { createRequire } from 'node:module'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, collectEvents, buildGridStays, computeConflicts, findCollisions, parseDay, parseGridCsv, roomTokens, syncGrid } from '../src'
import type { Settings } from '@atelevi/domain/types'

const { extractDays, feedLines_, tabMonth_ } = createRequire(import.meta.url)('../../../docs/apps-script/month-grid-feed.gs') as { tabMonth_: (n: string) => { month: number; year: number } | null; extractDays: (g: any, forced?: { month: number; year: number } | null) => { days: { date: string; text: string }[]; months: { from: string; to: string }[] }; feedLines_: (r: any) => string[] }

const rooms = [{ id: 'r1', name: 'Room 1', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'r2', name: 'Room 2', floorNote: null, description: null, capacity: 2, maxExtra: 1 }, { id: 'b2', name: 'Standard Single', floorNote: null, description: null, capacity: 2, maxExtra: 1 }]
const R = rooms.map((r) => ({ id: r.id, name: r.name }))
const names = { b2: 'Standard Single B2(2-3pax) (2ND FLOOR)' }
const cfg = { aliases: {}, lastDay: 'leave' as const }

// a month page like the real one: title, weekday names, a row of day numbers, then the box of each day
function page() {
  const v: string[][] = Array.from({ length: 30 }, () => Array(9).fill(''))
  v[0][1] = 'December 2026'; ;['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].forEach((x, i) => { v[1][1 + i] = x })
  const weeks = [[29, 30, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11, 12], [13, 14, 15, 16, 17, 18, 19], [20, 21, 22, 23, 24, 25, 26], [27, 28, 29, 30, 31, 1, 2]]
  weeks.forEach((w, k) => w.forEach((d, i) => { v[2 + k * 2][1 + i] = String(d) }))
  const box = (d: number, text: string) => { const k = weeks.findIndex((w, j) => w.includes(d) && !(j === 0 && d > 20) && !(j === 4 && d < 8)); v[3 + k * 2][1 + weeks[k].indexOf(d)] = text }
  for (const d of [8, 9, 10]) box(d, 'Jomar Cikai\n2 PAX\nROOM 1')
  for (const d of [9, 10, 11, 12]) box(d, `${d === 9 ? '' : ''}Hanley Blanco\n4 PAX\nB2`)
  box(10, 'Jomar Cikai\n2 PAX\nROOM 1\n\nRiza Santos 3PAX\nRM 1 & 2')
  box(14, 'Karen M\n2 PAX\nROOM 5')
  v[13][1] = 'BOOKING STATUS'; v[14][1] = 'ARRIVAL'
  return { name: 'December', values: v, merges: [] }
}

describe('month-grid script', () => {
  it('finds the days with writing, only in the month of the page, and not the legend', () => {
    const r = extractDays(page())
    expect(r.months).toEqual([{ from: '2026-12-01', to: '2027-01-01' }])
    expect(r.days.map((d) => d.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14'])
    expect(r.days[0].text).toBe('Jomar Cikai\n2 PAX\nROOM 1')
    expect(r.days.some((d) => /BOOKING|ARRIVAL/.test(d.text))).toBe(false)
  })
  it('feeds Date,Text rows the site can read back', () => {
    const csv = feedLines_(extractDays(page())).join('\n'), p = parseGridCsv(csv)
    expect(p.days).toHaveLength(6); expect(p.days[0].text).toContain('ROOM 1'); expect(p.coverage).toEqual([{ from: '2026-12-01', to: '2027-01-01' }])
  })
})

describe('reading the writing in a day box', () => {
  it('splits guests: name, pax and room(s), whatever order pax and room come in', () => {
    const e = parseDay('Jomar Cikai\n2 PAX\nROOM 1\n\nRiza Santos 3PAX\nRM 1 & 2\n"Hanley Blanco"\nB2\n4 PAX', (l) => l === 'B2')
    expect(e.map((x) => [x.name, x.pax, x.rooms])).toEqual([['JOMAR CIKAI', 2, ['room 1']], ['RIZA SANTOS', 3, ['room 1', 'room 2']], ['HANLEY BLANCO', 4, ['b2']]])
  })
  it('writes rooms one way', () => { expect(roomTokens('ROOM 1 & 2')).toEqual(['room 1', 'room 2']); expect(roomTokens('Rm 3')).toEqual(['room 3']); expect(roomTokens('B2 / B3')).toEqual(['b2', 'b3']) })
})

describe('stays from the grid', () => {
  const days = [['2026-12-08', 'Jomar Cikai\n2 PAX\nROOM 1'], ['2026-12-09', 'Jomar Cikai\n2 PAX\nROOM 1'], ['2026-12-10', 'Jomar Cikai\n2 PAX\nROOM 1'], ['2026-12-09', 'Hanley Blanco\n4 PAX\nB2'], ['2026-12-10', 'Hanley Blanco\n4 PAX\nB2'], ['2026-12-14', 'Karen M\n2 PAX\nROOM 5']].map(([date, text]) => ({ date, text }))
  it('joins following days into one stay; the last listed day is the leaving day unless told otherwise', () => {
    const r = buildGridStays(days, R, names, cfg, '2026-12-01')
    expect(r.stays.map((s) => [s.roomId, s.checkIn, s.checkOut, s.name, s.pax])).toEqual([['r1', '2026-12-08', '2026-12-10', 'JOMAR CIKAI', 2], ['b2', '2026-12-09', '2026-12-10', 'HANLEY BLANCO', 4]])
    expect(buildGridStays(days, R, names, { aliases: {}, lastDay: 'night' }, '2026-12-01').stays[0]).toMatchObject({ checkIn: '2026-12-08', checkOut: '2026-12-11' })
  })
  it('lists room texts it cannot match, and lets staff say what they mean', () => {
    const r = buildGridStays(days, R, names, cfg, '2026-12-01')
    expect(r.unmatched).toEqual([{ token: 'room 5', count: 1, sample: 'Karen M / 2 PAX / ROOM 5' }].map((x) => expect.objectContaining({ token: x.token, count: 1 })))
    const a = buildGridStays(days, R, names, { aliases: { 'room 5': 'r2' }, lastDay: 'leave' }, '2026-12-01')
    expect(a.unmatched).toEqual([]); expect(a.stays.some((s) => s.roomId === 'r2' && s.name === 'KAREN M')).toBe(true)
    expect(buildGridStays(days, R, names, { aliases: { 'room 5': '' }, lastDay: 'leave' }, '2026-12-01').unmatched).toEqual([]) // "not a room"
  })
  it('drops finished stays', () => { expect(buildGridStays(days, R, names, cfg, '2026-12-11').stays).toEqual([]) })
})

describe('collisions', () => {
  const it_ = (src: 'site' | 'sheet' | 'grid', roomId: string, from: string, to: string, label: string) => ({ src, roomId, from, to, label })
  const rn = (id: string) => id
  it('flags two different guests in one room on the same night, not the same booking written in two places', () => {
    const c = findCollisions([it_('site', 'r1', '2026-12-10', '2026-12-13', 'Jomar Cikai BQ-AAAA'), it_('sheet', 'r1', '2026-12-10', '2026-12-13', 'JOMAR CIKAI 2 PAX'), it_('grid', 'r1', '2026-12-12', '2026-12-15', 'RIZA SANTOS 3 PAX')], rn)
    expect(c).toHaveLength(2) // Riza against Jomar's site entry and against Jomar's sheet entry; the two Jomar entries are one booking
    expect(c[0]).toMatchObject({ roomId: 'r1', from: '2026-12-12', to: '2026-12-13' })
  })
  it('back to back is fine; another room is fine; the same name with other dates is one booking', () => {
    expect(findCollisions([it_('site', 'r1', '2026-12-10', '2026-12-12', 'A Cruz'), it_('grid', 'r1', '2026-12-12', '2026-12-14', 'B Reyes'), it_('grid', 'r2', '2026-12-10', '2026-12-14', 'C Dela'), it_('sheet', 'r1', '2026-12-10', '2026-12-11', 'CRUZ')], rn)).toEqual([])
  })
  it('two unnamed entries collide unless their dates are the same', () => {
    expect(findCollisions([it_('sheet', 'r1', '2026-12-10', '2026-12-12', ''), it_('grid', 'r1', '2026-12-10', '2026-12-12', '')], rn)).toEqual([])
    expect(findCollisions([it_('sheet', 'r1', '2026-12-10', '2026-12-12', ''), it_('grid', 'r1', '2026-12-11', '2026-12-13', '')], rn)).toHaveLength(1)
  })
})

describe('the report and the sync', () => {
  const settings = { version: 1, rooms: [{ id: 'r1', capacity: 2, maxExtra: 1, extraFee: 0, rates: { 1: 1000, 2: 1500 }, units: [] }], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
  const quote = { ok: true, nights: 3, lines: [], total: 4500, settingsVersion: 1 } as never
  const NOW = Date.parse('2026-12-06T04:00:00Z'), TODAY = '2026-12-06', URL_ = 'https://script.google.com/macros/s/X/exec?key=k'
  let repo: MemoryRepository
  const feed = (text: string) => (async () => new Response(text, { status: 200 })) as unknown as typeof fetch
  const csv = 'Date,Text\n2026-12-12,"Riza Santos\n3 PAX\nROOM 1"\n2026-12-13,"Riza Santos\n3 PAX\nROOM 1"\n@covered,2026-12-01 2027-01-01\n'
  beforeEach(async () => {
    repo = new MemoryRepository({ version: 1, settings }, [rooms[0], rooms[1]])
    const i = await repo.createInquiry({ idempotencyKey: 'k', refCode: 'BQ-AAAA', checkIn: '2026-12-10', checkOut: '2026-12-14', adults: 2, kids: [], rooms: [{ roomId: 'r1', adults: 2 }], request: undefined, quote, priceVersion: 1, contact: { name: 'Jomar Cikai', phone: '0917', email: 'j@x.com' } })
    await repo.setStatus(i.id, 'Booked', 'x')
  })
  it('reads the feed, keeps the stays, and the report shows the collision with the site booking', async () => {
    await repo.putSetting('grid', { url: URL_, lastDay: 'leave', aliases: {} }, null as never)
    const s = await syncGrid(repo, feed(csv), NOW, TODAY)
    expect(s).toMatchObject({ ok: true, days: 2, stays: 1 })
    const rep = await computeConflicts(repo, NOW, TODAY)
    expect(rep.collisions).toHaveLength(1); expect(rep.collisions[0]).toMatchObject({ roomId: 'r1', from: '2026-12-12', to: '2026-12-13' })
    expect(rep.differences.some((d) => d.kind === 'missing' && d.found === 'site' && d.other === 'grid')).toBe(true) // Jomar is not on the second sheet
    expect(rep.sources).toEqual({ site: 1, sheet: 0, grid: 1 })
  })
  it('explains a bad link or script, and waits between reads', async () => {
    await repo.putSetting('grid', { url: URL_, lastDay: 'leave', aliases: {} }, null as never)
    expect((await syncGrid(repo, feed('forbidden'), NOW, TODAY))!.error).toContain('refused the key')
    expect(await syncGrid(repo, feed(csv), NOW + 30_000, TODAY)).toBeNull() // read again only after about a minute
    expect((await syncGrid(repo, feed('Room,Check-in\nx'), NOW + 60_000, TODAY, true))!.error).toContain('month-grid')
    await repo.putSetting('grid', { url: 'https://example.com/x', lastDay: 'leave', aliases: {} }, null as never)
    expect((await syncGrid(repo, feed(csv), NOW + 300_000, TODAY, true))!.error).toContain('Apps Script')
  })
})

describe('the Google Calendar merges the three places', () => {
  const settings = { version: 1, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as unknown as Settings
  const quote = { ok: true, nights: 3, lines: [], total: 4500, settingsVersion: 1 } as never
  const TODAY = '2026-12-06'
  let repo: MemoryRepository
  beforeEach(async () => {
    repo = new MemoryRepository({ version: 1, settings }, [rooms[0], rooms[1]])
    const i = await repo.createInquiry({ idempotencyKey: 'k', refCode: 'BQ-AAAA', checkIn: '2026-12-10', checkOut: '2026-12-14', adults: 2, kids: [], rooms: [{ roomId: 'r1', adults: 2 }], request: undefined, quote, priceVersion: 1, contact: { name: 'Jomar Cikai', phone: '0917', email: 'j@x.com' } })
    await repo.setStatus(i.id, 'Booked', 'x')
    await repo.putSetting('grid_status', { ok: true } as never, null)
  })
  it('shows one booking once even when all three places have it, and adds what only the second sheet has', async () => {
    await repo.putSetting('sheet_stays', [{ roomId: 'r1', checkIn: '2026-12-10', checkOut: '2026-12-14', note: 'JOMAR CIKAI 2 PAX' }], null)
    await repo.putSetting('grid_stays', [{ roomId: 'r1', checkIn: '2026-12-10', checkOut: '2026-12-14', name: 'JOMAR CIKAI', pax: 2 }, { roomId: 'r2', checkIn: '2026-12-20', checkOut: '2026-12-22', name: 'KAREN M', pax: 2 }], null)
    const { events, moves } = await collectEvents(repo, TODAY)
    expect(events.map((e) => e.title)).toEqual(['JOMAR CIKAI · 2 PAX · Room 1', 'KAREN M · 2 PAX · Room 2'])
    expect(events[1].description).toContain('From the second spreadsheet')
    expect(moves.some((m) => /Room 2/.test(m.title))).toBe(true) // its arrival and departure reach housekeeping and the front office too
  })
  it('marks different guests in one room as a collision on both events and on the check-in list', async () => {
    await repo.putSetting('grid_stays', [{ roomId: 'r1', checkIn: '2026-12-12', checkOut: '2026-12-15', name: 'RIZA SANTOS', pax: 3 }], null)
    const { events, moves } = await collectEvents(repo, TODAY)
    expect(events.map((e) => e.title)).toEqual(['⚠ COLLISION · JOMAR CIKAI · 2 PAX · Room 1', '⚠ COLLISION · RIZA SANTOS · 3 PAX · Room 1'])
    expect(events[0].description).toMatch(/^⚠ COLLISION: the second sheet has RIZA SANTOS 3 PAX in this room \(2026-12-12 to 2026-12-15\)/)
    expect(events[1].description).toContain('the site has JOMAR CIKAI BQ-AAAA')
    expect(moves.find((m) => m.key === 'move:in:2026-12-12')!.title).toContain('⚠'); expect(moves.find((m) => m.key === 'move:in:2026-12-12')!.description).toContain('COLLISION')
  })
  it('ignores the second sheet while it is not connected', async () => {
    await repo.putSetting('grid_status', { ok: false } as never, null); await repo.putSetting('grid_stays', [{ roomId: 'r1', checkIn: '2026-12-12', checkOut: '2026-12-15', name: 'RIZA', pax: 3 }], null)
    expect((await collectEvents(repo, TODAY)).events).toHaveLength(1)
  })
})

describe('the real February 2027 page (several guests per box, "3+1", AVAILABLE, BIGROOM, a month that ends on a Sunday)', () => {
  const rms = [{ id: 'r1', name: 'Room 1' }, { id: 'r2', name: 'Room 2' }, { id: 'r3', name: 'Room 3' }, { id: 'r4', name: 'Room 4' }, { id: 'b1', name: 'Standard Single B1' }, { id: 'big', name: 'Big Room' }]
  const nm = { b1: 'Standard Single B1 (2ND FLOOR)', big: 'BIG ROOM' }
  function feb() {
    const v: string[][] = Array.from({ length: 14 }, () => Array(10).fill(''))
    v[0][0] = 'February 2027'; ;['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'].forEach((x, i) => { v[1][i] = x })
    const put = (row: number, first: number, days: number[]) => days.forEach((d, i) => { v[row][first + i] = String(d) })
    put(2, 1, [1, 2, 3, 4, 5, 6]); put(4, 0, [7, 8, 9, 10, 11, 12, 13]); put(6, 0, [14, 15, 16, 17, 18, 19, 20]); put(8, 0, [21, 22, 23, 24, 25, 26, 27]); put(10, 0, [28])
    v[3][1] = 'MYLENE DE LUNA\n3 PAX\nRM 3\n\nSHERYL MELGAR\n3 PAX\nRM 2'; v[3][2] = 'MYLENE DE LUNA\n3 PAX\nRM 3\nRon Carlos Salvador\n3+1\nRM 4'; v[3][3] = 'MYLENE DE LUNA\n3 PAX\nRM 3\nRon Carlos Salvador\n3+1\nRM 4'
    v[5].fill('AVAILABLE', 0, 7); v[5][5] = 'Jochelle Claridades Ramos\n4 pax\nROOM 3'; v[5][6] = 'Jochelle Claridades Ramos\n4 pax\nROOM 3'; v[5][9] = '16-19'
    v[9][5] = 'Leigh Aubrey Alarde\n2 pax\nB1'; v[9][6] = 'Leigh Aubrey Alarde\n2 pax\nB1\n\nRIZALYN SERRANO\n13+2 PAX\nBIGROOM'
    v[11][0] = 'Leigh Aubrey Alarde\n2 pax\nRM 3\n\nRIZALYN SERRANO\n13+2 PAX\nBIGROOM'
    return { name: 'February 2027', values: v, merges: [] }
  }
  it('reads every day including the lone 28, and ignores AVAILABLE and the stray 16-19', () => {
    const r = extractDays(feb())
    expect(r.months).toEqual([{ from: '2027-02-01', to: '2027-03-01' }])
    expect(r.days.map((d) => d.date)).toEqual(['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-12', '2027-02-13', '2027-02-26', '2027-02-27', '2027-02-28'])
    expect(r.days.find((d) => d.date === '2027-02-28')!.text).toContain('RIZALYN SERRANO')
  })
  it('turns them into stays in the right rooms, with the pax counted as adults plus kids', () => {
    const csv = feedLines_(extractDays(feb())).join('\n'), { days } = parseGridCsv(csv)
    const r = buildGridStays(days, rms, nm, cfg, '2026-12-12')
    const brief = r.stays.map((s) => `${s.roomId} ${s.name} ${s.pax} ${s.checkIn}>${s.checkOut}`)
    expect(brief).toContain('r3 MYLENE DE LUNA 3 2027-02-01>2027-02-03')
    expect(brief).toContain('r2 SHERYL MELGAR 3 2027-02-01>2027-02-02')
    expect(brief).toContain('r4 RON CARLOS SALVADOR 4 2027-02-02>2027-02-03')
    expect(brief).toContain('r3 JOCHELLE CLARIDADES RAMOS 4 2027-02-12>2027-02-13')
    expect(brief).toContain('b1 LEIGH AUBREY ALARDE 2 2027-02-26>2027-02-27') // listed on the 26th and 27th in B1; on the 28th she is in Room 3
    expect(brief.some((b) => b.startsWith('big RIZALYN SERRANO 15 2027-02-27'))).toBe(true)
    expect(r.unmatched).toEqual([]); expect(r.noRoom).toBe(0)
  })
})

describe('a tab that keeps the wrong title', () => {
  it('uses the month in the tab name, so a copied December page named September 2027 is read as September', () => {
    const g = page() // its title says December 2026
    expect(tabMonth_('September 2027')).toEqual({ month: 9, year: 2027 }); expect(tabMonth_('DECEMBER 2026')).toEqual({ month: 12, year: 2026 }); expect(tabMonth_('Notes')).toBeNull()
    const r = extractDays(g, tabMonth_('September 2027'))
    expect(r.months).toEqual([{ from: '2027-09-01', to: '2027-10-01' }]); expect(r.days[0].date).toBe('2027-09-08')
    expect(extractDays(g, null).days[0].date).toBe('2026-12-08') // no month in the name: the title is used
  })
})

describe('RM 2, Rm2, ROOM2 and Room 2 are one room', () => {
  it('reads every way of writing it', () => {
    expect(roomTokens('RM 2')).toEqual(['room 2']); expect(roomTokens('Rm2')).toEqual(['room 2']); expect(roomTokens('ROOM2')).toEqual(['room 2']); expect(roomTokens('Rooms 3 & 4')).toEqual(['room 3', 'room 4']); expect(roomTokens('RM. 5')).toEqual(['room 5'])
  })
  it('matches them to rooms however the booking sheet or the system spells them', () => {
    const rs = [{ id: 'a', name: 'Room 2' }, { id: 'b', name: 'Twin' }], nm = { b: 'RM 3 (2ND FLOOR)' }
    const days = [{ date: '2027-02-01', text: 'ANA\n2 PAX\nRM2\n\nBEN\n2 PAX\nRoom 3' }, { date: '2027-02-02', text: 'ANA\n2 PAX\nROOM 2' }]
    const r = buildGridStays(days, rs, nm, cfg, '2026-12-12')
    expect(r.unmatched).toEqual([]); expect(r.stays.map((x) => [x.roomId, x.name])).toEqual([['a', 'ANA'], ['b', 'BEN']])
  })
})

describe('hand-typed room texts', () => {
  it('are read the same as the sheet: RM-2 and Room 2 are one text', () => {
    const b = gridBody({ url: '', lastDay: 'leave', aliases: { 'RM-2': 'r1', 'Room 3': 'r2', 'B 5': '' }, close: false })
    expect(b.aliases).toEqual({ 'room 2': 'r1', 'room 3': 'r2', 'b 5': '' })
  })
})

describe('a room added to the second sheet later', () => {
  it('is listed as not matched, even when it is written like a code (B12, Suite 2)', () => {
    const e = parseDay('Ana Cruz\n2 PAX\nB12\n\nBo Lim\n3 PAX\nSuite 2')
    expect(e.map((x) => [x.name, x.rooms])).toEqual([['ANA CRUZ', ['b12']], ['BO LIM', ['suite 2']]])
    const r = buildGridStays([{ date: '2026-12-10', text: 'Ana Cruz\n2 PAX\nB12' }], [{ id: 'r1', name: 'Big Room' }], {}, { aliases: {}, lastDay: 'night' }, '2026-12-01')
    expect(r.unmatched.map((u) => u.token)).toEqual(['b12']); expect(r.stays).toEqual([])
  })
})

describe('nothing is hidden', () => {
  it('a text marked "not a room" is still listed, flagged, and its stays stay out', () => {
    const days = [{ date: '2026-12-10', text: 'Ana\n2 PAX\nRM 4' }]
    const r = buildGridStays(days, [{ id: 'r4', name: 'Family Room' }], { r4: 'ROOM 4(4TH FLOOR)' }, { aliases: { 'room 4': '' }, lastDay: 'night' }, '2026-12-01')
    expect(r.seen).toEqual([{ token: 'room 4', count: 1, roomId: null, ignored: true }]); expect(r.stays).toEqual([])
    expect(buildGridStays(days, [{ id: 'r4', name: 'Family Room' }], { r4: 'ROOM 4(4TH FLOOR)' }, { aliases: {}, lastDay: 'night' }, '2026-12-01').seen[0]).toMatchObject({ token: 'room 4', roomId: 'r4' })
  })
})

describe('entries with no room are shown, so an unknown way of writing a room can be added', () => {
  it('lists them, and an added text turns the line into a room', () => {
    const days = [{ date: '2026-12-10', text: 'Ana Cruz\n2 PAX\nATH FLOOR' }]
    const rooms = [{ id: 'r4', name: 'Family Room' }]
    const a = buildGridStays(days, rooms, {}, { aliases: {}, lastDay: 'night' }, '2026-12-01')
    expect(a.noRoom).toBe(2); expect(a.noRoomList.map((x) => x.line)).toContain('ATH FLOOR'); expect(a.noRoomList[0]).toMatchObject({ date: '2026-12-10' }); expect(a.stays).toEqual([])
    const b = buildGridStays(days, rooms, {}, { aliases: { 'ath floor': 'r4' }, lastDay: 'night' }, '2026-12-01')
    expect(b.stays.map((x) => [x.name, x.roomId])).toEqual([['ANA CRUZ', 'r4']])
  })
})

describe('what the second sheet really writes', () => {
  it('BIGROOM still means Big Room after Big Room was linked by hand; "B4- 2ND BLDG" is read as a room text', () => {
    const rooms = [{ id: 'big', name: 'Big Room' }, { id: 'b4', name: 'Twin Room' }]
    const days = [{ date: '2026-12-17', text: 'MARIEL KIM\n4 PAX\nBIGROOM' }, { date: '2026-12-17', text: 'Ana Cruz\n2 PAX\nB4- 2ND BLDG' }]
    const r = buildGridStays(days, rooms, {}, { aliases: { 'big room': 'big' }, lastDay: 'night' }, '2026-12-01')
    expect(r.stays.map((x) => [x.name, x.roomId])).toEqual([['MARIEL KIM', 'big']])
    expect(r.unmatched.map((u) => u.token)).toEqual(['b4 2nd bldg'])
    const fixed = buildGridStays(days, rooms, {}, { aliases: { 'big room': 'big', 'b4 2nd bldg': 'b4' }, lastDay: 'night' }, '2026-12-01')
    expect(fixed.stays.map((x) => x.roomId).sort()).toEqual(['b4', 'big'])
  })
})

describe('one text for several rooms', () => {
  const rooms = [{ id: 'r2', name: 'Room Two' }, { id: 'r3', name: 'Room Three' }, { id: 'big', name: 'Big Room' }]
  it('a text linked to two rooms makes the stay in both', () => {
    const days = [{ date: '2026-12-10', text: 'Ana Cruz\n8 PAX\nALL IN' }, { date: '2026-12-11', text: 'Ana Cruz\n8 PAX\nALL IN' }]
    const r = buildGridStays(days, rooms, {}, { aliases: { 'all in': 'r2,r3' }, lastDay: 'leave' }, '2026-12-01')
    expect(r.stays.map((x) => x.roomId).sort()).toEqual(['r2', 'r3'])
    expect(r.seen[0]).toMatchObject({ token: 'all in', roomId: 'r2', roomIds: ['r2', 'r3'] })
  })
  it('a deleted room drops out of the list; the rest stay', () => {
    const days = [{ date: '2026-12-10', text: 'Ana Cruz\n8 PAX\nALL IN' }]
    const r = buildGridStays(days, [rooms[0]], {}, { aliases: { 'all in': 'r2,gone' }, lastDay: 'night' }, '2026-12-01')
    expect(r.stays.map((x) => x.roomId)).toEqual(['r2'])
  })
  it('the save checks every room in the list', () => {
    expect(gridBody({ url: '', lastDay: 'leave', aliases: { 'all in': 'r2,r3' }, close: false }).aliases).toEqual({ 'all in': 'r2,r3' })
    expect(() => gridBody({ url: '', lastDay: 'leave', aliases: { 'all in': 'r2,r2' }, close: false })).toThrow()
    expect(() => gridBody({ url: '', lastDay: 'leave', aliases: { 'all in': 'r2,BAD ID' }, close: false })).toThrow()
  })
})
