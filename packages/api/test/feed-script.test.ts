import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../src/sheet'

const { extractStays, feedLines_, writeBookings_, CONFIG } = createRequire(import.meta.url)('../../../docs/apps-script/availability-feed.gs') as { extractStays: (g: any, y: number, c: any) => { stays: { room: string; checkIn: string; checkOut: string; note: string }[]; blocks: any[] }; feedLines_: (r: any) => string[]; writeBookings_: (ss: any, body: any, cfg: any) => { ok: boolean; results: { ref: string; status: string; detail: string }[]; removed: string[] }; CONFIG: any }

// A small copy of the real calendar: floor labels on top, header row, then DEC. 1 ... DEC. 31 down the side.
// Orange cells are bookings. "ROOM 5" exists on two floors. Guest names sit in the first row of each orange block (merged).
const O = '#ff9900', W = '#ffffff', C = '#00ffff'
function calendar() {
  const rows = 40, cols = 8
  const values: string[][] = Array.from({ length: rows }, () => Array(cols).fill(''))
  const bgs: string[][] = Array.from({ length: rows }, () => Array(cols).fill(W))
  const merges: any[] = []
  values[1][2] = '2ND FLOOR'; values[1][4] = '4TH FLOOR'; merges.push({ row: 1, col: 2, rows: 1, cols: 2 }, { row: 1, col: 4, rows: 1, cols: 2 })
  const head = ['DATE', 'ROOM 1', 'room 5', 'ROOM 6', 'ROOM 5']; head.forEach((h, i) => { values[2][1 + i] = h; bgs[2][1 + i] = C })
  for (let d = 1; d <= 31; d++) values[2 + d][1] = `DEC. ${d}`
  values[2 + 32][1] = 'DEC. 32' // not a day
  const book = (col: number, from: number, to: number, who: string) => { // rows are dates
    values[2 + from][col] = who
    for (let d = from; d <= to; d++) bgs[2 + d][col] = O
    if (to > from) merges.push({ row: 2 + from, col, rows: to - from + 1, cols: 1 })
  }
  book(2, 7, 9, 'Jomar 2pax')      // ROOM 1, Dec 7-9 nights
  book(2, 20, 21, 'Rhiz')           // ROOM 1, Dec 20-21
  book(2, 22, 24, 'Belinda')        // ROOM 1, Dec 22-24 touches the one before
  book(3, 5, 5, 'single night')     // room 5 (2nd floor)
  book(5, 28, 31, 'Hazel')          // ROOM 5 (4th floor), to the end of the month
  values[2 + 12][4] = 'Need change hotel'  // ROOM 6: writing but no colour
  return { name: '2026', values, backgrounds: bgs, merges }
}

describe('the booking-calendar script', () => {
  const r = extractStays(calendar(), 2026, CONFIG)
  const of = (room: string) => r.stays.filter((s) => s.room === room).map((s) => [s.checkIn, s.checkOut])
  const noted = (room: string) => r.stays.filter((s) => s.room === room).map((s) => [s.checkIn, s.checkOut, s.note])
  it('finds the block, its rooms and their floors', () => {
    expect(r.blocks).toHaveLength(1); expect(r.blocks[0].firstDate).toBe('2026-12-01'); expect(r.blocks[0].lastDate).toBe('2026-12-31')
    expect(r.blocks[0].rooms).toEqual(['ROOM 1 (2ND FLOOR)', 'room 5 (2ND FLOOR)', 'ROOM 6 (4TH FLOOR)', 'ROOM 5 (4TH FLOOR)'])
  })
  it('turns coloured rows into stays; the last coloured row is the last night', () => {
    expect(of('ROOM 1 (2ND FLOOR)')).toEqual([['2026-12-07', '2026-12-10'], ['2026-12-20', '2026-12-22'], ['2026-12-22', '2026-12-25']]) // back to back, but two families: Rhiz and Belinda stay apart
    expect(noted('ROOM 1 (2ND FLOOR)').map((x) => x[2])).toEqual(['Jomar 2pax', 'Rhiz', 'Belinda']) // the guest details written in the cells
    expect(of('room 5 (2ND FLOOR)')).toEqual([['2026-12-05', '2026-12-06']])
  })
  it('keeps two rooms called ROOM 5 apart, and runs to the end of the month', () => {
    expect(of('ROOM 5 (4TH FLOOR)')).toEqual([['2026-12-28', '2027-01-01']])
  })
  it('ignores writing without colour unless asked', () => {
    expect(of('ROOM 6 (4TH FLOOR)')).toEqual([])
    const t = extractStays(calendar(), 2026, { ...CONFIG, TEXT_WITHOUT_COLOR_COUNTS: true }).stays.filter((s) => s.room === 'ROOM 6 (4TH FLOOR)')
    expect(t).toEqual([{ room: 'ROOM 6 (4TH FLOOR)', checkIn: '2026-12-12', checkOut: '2026-12-13', note: 'Need change hotel' }])
  })
  it('can treat the last coloured row as the leaving day', () => {
    const o = extractStays(calendar(), 2026, { ...CONFIG, CHECKOUT_ROW_INCLUDED: true }).stays.filter((s) => s.room === 'ROOM 1 (2ND FLOOR)')
    expect(o[0]).toEqual({ room: 'ROOM 1 (2ND FLOOR)', checkIn: '2026-12-07', checkOut: '2026-12-09', note: 'Jomar 2pax' })
  })
  it('can count only the colours you name', () => {
    const only = extractStays(calendar(), 2026, { ...CONFIG, BOOKED_COLORS: ['#00ffff'] })
    expect(only.stays).toEqual([]) // nothing in the calendar is cyan below the header
    const orange = extractStays(calendar(), 2026, { ...CONFIG, BOOKED_COLORS: ['#ff9900'] })
    expect(orange.stays).toHaveLength(r.stays.length)
  })
  it('skips a label for a day the month does not have', () => {
    const g = calendar(); for (let d = 1; d <= 31; d++) g.values[2 + d][1] = d <= 30 ? `SEP. ${d}` : 'SEP. 31'
    const b = extractStays(g, 2026, CONFIG).blocks[0]; expect(b.lastDate).toBe('2026-09-30')
  })
  it('leaves out a month that is already over', () => {
    const out = extractStays(calendar(), 2026, { ...CONFIG, TODAY: '2027-01-05' })
    expect(out.stays).toEqual([]); expect(out.blocks[0].past).toBe(true); expect(out.blocks[0].rooms).toEqual([])
    expect(extractStays(calendar(), 2026, { ...CONFIG, TODAY: '2026-12-05' }).stays.length).toBeGreaterThan(0)
  })
  it('lists rooms with no bookings, and the dates the calendar has been prepared for', () => {
    const res = extractStays(calendar(), 2026, { ...CONFIG, TODAY: '2026-12-05' }); const lines = feedLines_(res)
    expect(lines[0]).toBe('Room,Check-in,Check-out,Details'); expect(lines).toContain('ROOM 6 (4TH FLOOR),,,') // no bookings: blank dates
    expect(lines).toContain('@covered,2026-12-01,2027-01-01,')
    expect(lines).toContain('ROOM 1 (2ND FLOOR),2026-12-07,2026-12-10,Jomar 2pax')
  })
  it('adapts when a new month is filled in: it is found with no change to the script', () => {
    const g = calendar(); const g2 = { ...g, values: g.values.map((r: string[]) => [...r, '', '', '', '', '', '', '', '']), backgrounds: g.backgrounds.map((r: string[]) => [...r, ...Array(8).fill(W)]) }
    // next month's block, 10 columns to the right, same layout
    for (let d = 1; d <= 28; d++) g2.values[2 + d][10] = `FEB. ${d}`
    ;['ROOM 1', 'ROOM 2'].forEach((h, i) => { g2.values[2][11 + i] = h; g2.backgrounds[2][11 + i] = C })
    g2.backgrounds[2 + 10][11] = O; g2.backgrounds[2 + 11][11] = O
    const out = extractStays(g2, 2027, { ...CONFIG, TODAY: '2027-01-15' })
    const feb = out.blocks.find((b: any) => b.firstDate === '2027-02-01'); expect(feb.lastDate).toBe('2027-02-28'); expect(feb.rooms).toEqual(['ROOM 1', 'ROOM 2'])
    expect(out.stays.filter((x) => x.room === 'ROOM 1')).toEqual([{ room: 'ROOM 1', checkIn: '2027-02-10', checkOut: '2027-02-12', note: '' }])
  })
  it('hands the site a list it can read, matched by the room names above', () => {
    const csv = ['Room,Check-in,Check-out', ...r.stays.map((s) => `"${s.room}",${s.checkIn},${s.checkOut}`)].join('\n')
    const rooms = [{ id: 'r1', name: 'ROOM 1 (2ND FLOOR)' }, { id: 'r5a', name: 'room 5 (2ND FLOOR)' }, { id: 'r5b', name: 'ROOM 5 (4TH FLOOR)' }]
    const p = parseSheet(csv, rooms, { dateOrder: 'mdy', names: {} }, '2026-12-01')
    expect(p.unmatched).toEqual([]); expect(p.blocks.map((b) => b.roomId).sort()).toEqual(['r1', 'r1', 'r5a', 'r5b'])
  })
})

describe('a spacer column between rooms', () => {
  // like the real calendar: ROOM 1, a red column with no name, then BIG ROOM and B1. The rooms after the spacer must still be read.
  it('keeps reading the rooms after a coloured column that has no name', () => {
    const rows = 40, cols = 8
    const values: string[][] = Array.from({ length: rows }, () => Array(cols).fill(''))
    const bgs: string[][] = Array.from({ length: rows }, () => Array(cols).fill(W))
    ;['DATE', 'ROOM 1', '', 'BIG ROOM', 'B1(2-3pax)'].forEach((h, i) => { values[2][1 + i] = h })
    for (let d = 1; d <= 31; d++) { values[2 + d][1] = `DEC. ${d}`; bgs[2 + d][3] = '#ff0000' } // the red spacer is coloured all month
    for (let d = 3; d <= 5; d++) bgs[2 + d][4] = O   // BIG ROOM nights 3 to 5
    for (let d = 11; d <= 12; d++) bgs[2 + d][5] = O // B1 nights 11 and 12
    const r = extractStays({ name: '2026', values, backgrounds: bgs, merges: [] }, 2026, CONFIG)
    expect(r.stays.filter((s) => s.room === 'BIG ROOM')).toEqual([{ room: 'BIG ROOM', checkIn: '2026-12-03', checkOut: '2026-12-06', note: '' }])
    expect(r.stays.filter((s) => s.room === 'B1(2-3pax)')).toEqual([{ room: 'B1(2-3pax)', checkIn: '2026-12-11', checkOut: '2026-12-13', note: '' }])
    expect(r.stays.some((s) => s.room === '')).toBe(false) // the unnamed spacer is never a room
  })
})


describe('writing bookings into the sheet', () => {
  // a pretend spreadsheet: `real` is what Google holds; the script reads copies and edits it only through ranges
  const make = () => {
    const real = calendar(), copy = () => JSON.parse(JSON.stringify(real))
    const sheet = {
      getName: () => '2026',
      getDataRange: () => { const c = copy(); return { getDisplayValues: () => c.values, getBackgrounds: () => c.backgrounds, getMergedRanges: () => c.merges.map((m: any) => ({ getRow: () => m.row + 1, getColumn: () => m.col + 1, getNumRows: () => m.rows, getNumColumns: () => m.cols })) } },
      getRange: (r: number, c: number, nr: number) => {
        const rows = Array.from({ length: nr }, (_, i) => r - 1 + i), col = c - 1
        const self: any = {
          merge: () => { real.merges.push({ row: rows[0], col, rows: nr, cols: 1 }); return self },
          breakApart: () => { real.merges = real.merges.filter((m: any) => !(m.col === col && rows.some((x) => x >= m.row && x < m.row + m.rows))); return self },
          clearContent: () => { rows.forEach((x) => { real.values[x][col] = '' }); return self },
          setValue: (v: string) => { real.values[rows[0]][col] = v; return self },
          setBackground: (b: string | null) => { rows.forEach((x) => { real.backgrounds[x][col] = b ?? '#ffffff' }); return self },
          setHorizontalAlignment: () => self, setVerticalAlignment: () => self, setWrap: () => self,
        }
        return self
      },
    }
    return { real, ss: { getSheets: () => [sheet] } }
  }
  const send = (ss: any, bookings: any[], remove: string[] = []) => writeBookings_(ss, { bookings, remove }, CONFIG)
  const dec = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
  const bk = (o: object = {}) => ({ ref: 'BQ-AB12', room: 'ROOM 6 (4TH FLOOR)', checkIn: dec(2), checkOut: dec(5), text: 'ERIKA MAE 3 PAX · BQ-AB12', ...o })

  it('fills the room\'s cells for the nights: one merged, coloured block with the name, pax and reference', () => {
    const { real, ss } = make()
    expect(send(ss, [bk()]).results).toEqual([{ ref: 'BQ-AB12', room: 'ROOM 6 (4TH FLOOR)', status: 'written', detail: '' }])
    expect(real.values[2 + 2][4]).toBe('ERIKA MAE 3 PAX · BQ-AB12'); expect(real.backgrounds[2 + 2][4]).toBe('#ff9900'); expect(real.backgrounds[2 + 4][4]).toBe('#ff9900'); expect(real.backgrounds[2 + 5][4]).toBe('#ffffff')
    expect(real.merges.some((m: any) => m.row === 2 + 2 && m.col === 4 && m.rows === 3)).toBe(true)
    // and the site reads it back as a stay with that note
    const again = extractStays(real, 2026, CONFIG).stays.filter((s) => s.room === 'ROOM 6 (4TH FLOOR)')
    expect(again).toEqual([{ room: 'ROOM 6 (4TH FLOOR)', checkIn: dec(2), checkOut: dec(5), note: 'ERIKA MAE 3 PAX · BQ-AB12' }])
  })
  it('never overwrites: a room that is already filled in is reported and left alone', () => {
    const { real, ss } = make(); const before = JSON.stringify(real)
    const r = send(ss, [bk({ room: 'ROOM 1 (2ND FLOOR)', checkIn: dec(6), checkOut: dec(9) })]).results[0]
    expect(r.status).toBe('conflict'); expect(r.detail).toContain('Jomar'); expect(JSON.stringify(real)).toBe(before)
  })
  it('does nothing the second time, and moves the entry when the dates change', () => {
    const { real, ss } = make(); send(ss, [bk()])
    expect(send(ss, [bk()]).results[0].status).toBe('present')
    expect(send(ss, [bk({ checkIn: dec(10), checkOut: dec(12) })]).results[0].status).toBe('written')
    expect(real.backgrounds[2 + 2][4]).toBe('#ffffff'); expect(real.values[2 + 2][4]).toBe('')   // the old nights are free again
    expect(real.values[2 + 10][4]).toContain('BQ-AB12')
  })
  it('takes a cancelled booking out, and only ever clears BQ- references (never staff writing)', () => {
    const { real, ss } = make(); send(ss, [bk()])
    const r = send(ss, [], ['BQ-AB12', 'Jomar 2pax'])
    expect(r.removed).toEqual(['BQ-AB12']); expect(real.values[2 + 2][4]).toBe(''); expect(real.values[2 + 7][2]).toBe('Jomar 2pax')
  })
  it('says so when the room or the dates are not in the sheet', () => {
    const { ss } = make()
    expect(send(ss, [bk({ room: 'ROOM 99' })]).results[0].status).toBe('no-room')
    expect(send(ss, [bk({ checkIn: '2027-02-02', checkOut: '2027-02-04' })]).results[0].status).toBe('no-dates')
    expect(send(ss, [bk({ ref: 'not a ref' })]).results[0].status).toBe('bad')
  })
  it('keeps two bookings in one room apart, back to back', () => {
    const { real, ss } = make()
    send(ss, [bk(), bk({ ref: 'BQ-ZZ99', checkIn: dec(5), checkOut: dec(8), text: 'DULCE 4 PAX · BQ-ZZ99' })])
    const s = extractStays(real, 2026, CONFIG).stays.filter((x) => x.room === 'ROOM 6 (4TH FLOOR)')
    expect(s.map((x) => [x.checkIn, x.checkOut, x.note.slice(0, 5)])).toEqual([[dec(2), dec(5), 'ERIKA'], [dec(5), dec(8), 'DULCE']])
  })
  it('lists the colours the room cells use, most used first, with an example (white and header colours left out)', () => {
    const seen: Record<string, any> = {}
    const g = calendar(); g.backgrounds[2 + 3][2] = '#00ff00'; g.values[2 + 3][2] = 'Paid'
    extractStays(g, 2026, { ...CONFIG, _seen: seen })
    expect(Object.keys(seen).sort()).toEqual(['#00ff00', '#ff9900'])
    expect(seen['#ff9900'].count).toBeGreaterThan(seen['#00ff00'].count)
    expect(seen['#00ff00']).toMatchObject({ count: 1, room: 'ROOM 1 (2ND FLOOR)', text: 'Paid' })
  })
  it('only the ticked colours count as booked', () => {
    const only = extractStays(calendar(), 2026, { ...CONFIG, BOOKED_COLORS: ['#00ff00'] })
    expect(only.stays.length).toBe(0)
  })
})
