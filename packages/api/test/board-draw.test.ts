import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// A stand-in for Google's sheet that enforces the rule that broke the first real run:
// you cannot freeze through the middle of a merged cell.
const chain: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => chain) })
function fakeGoogle(failHeights = false) {
  const merges: Record<string, number[][]> = {}, props: Record<string, string> = {}, sheets: any[] = []
  const range = (n: string, r: number, c: number, nr = 1, nc = 1): any => { if (!(nr >= 1)) throw new Error('The number of rows in the range must be at least 1.'); if (!(nc >= 1)) throw new Error('The number of columns in the range must be at least 1.'); return new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'merge' ? () => { (merges[n] ??= []).push([r, c, nr, nc]); return range(n, r, c, nr, nc) } : () => range(n, r, c, nr, nc)) }) }
  const sheet = (n: string) => ({
    getName: () => n, getMaxRows: () => 100, getMaxColumns: () => 26, getLastRow: () => 0,
    getRange: (r: number, c: number, nr?: number, nc?: number) => range(n, r, c, nr, nc),
    clear: () => { merges[n] = [] },
    setFrozenColumns: (k: number) => { for (const [, c, , nc] of merges[n] ?? []) if (c <= k && c + nc - 1 > k) throw new Error("can't freeze columns through a merged cell") },
    setFrozenRows: (k: number) => { for (const [r, , nr] of merges[n] ?? []) if (r <= k && r + nr - 1 > k) throw new Error("can't freeze rows through a merged cell") },
    getFilter: () => null, getProtections: () => [], protect: () => chain, hideColumns: () => undefined,
    breakApart: () => undefined, clearNotes: () => undefined, insertColumnsAfter: () => undefined, insertRowsAfter: () => undefined,
    setRowHeight: () => undefined, setRowHeights: (_r: number, n: number) => { if (failHeights || !(n >= 1)) throw new Error('The number of rows in the range must be at least 1.') }, setColumnWidth: () => undefined, setColumnWidths: (_c: number, n: number) => { if (!(n >= 1)) throw new Error('The number of columns in the range must be at least 1.') },
  })
  sheets.push(sheet('Sheet1'))
  const ss = { getSheetByName: (n: string) => sheets.find((s) => s.getName() === n) ?? null, insertSheet: (n: string) => { const s = sheet(n); sheets.push(s); return s }, getSheets: () => sheets.slice(), deleteSheet: () => undefined, setActiveSheet: () => undefined, moveActiveSheet: () => undefined, getName: () => 'x' }
  return {
    sheets,
    ctx: {
      console, SpreadsheetApp: { getActiveSpreadsheet: () => ss, BorderStyle: { SOLID: 'SOLID' }, ProtectionType: { SHEET: 'SHEET' }, newDataValidation: () => chain, flush: () => undefined },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v } }) },
      LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
      Utilities: { formatDate: () => 'Mon 14 Dec, 05:40' },
      ContentService: { createTextOutput: (s: string) => ({ s, setMimeType() { return this } }), MimeType: { JSON: 'json' } },
    },
  }
}

describe('staff board: the script draws without Google refusing it', () => {
  const code = readFileSync(new URL('../../../docs/apps-script/board-sync.gs', import.meta.url), 'utf8')
  const body = {
    today: '2026-12-14', months: ['2026-12', '2027-01'], rooms: [{ id: 'a', name: 'Room A' }, { id: 'b', name: 'Room B' }],
    stays: [
      { key: '1', roomId: 'a', from: '2026-12-15', to: '2026-12-18', text: 'ANA\n2 PAX', who: 'ANA', pax: '2 PAX', ref: '', src: 'site', notes: ['x'] },
      { key: '2', roomId: 'a', from: '2026-12-16', to: '2026-12-17', text: 'BO', who: 'BO', pax: '', ref: '', src: 'grid', notes: ['y'] },
      { key: '3', roomId: 'b', from: '2026-12-30', to: '2027-01-02', text: 'CY', who: 'CY', pax: '', ref: '', src: 'sheet', notes: [] },
    ],
  }
  const post = (ctx: any, k = 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT') => JSON.parse(ctx.doPost({ parameter: { key: k }, postData: { contents: JSON.stringify(body) } }).s)
  it('draws the table tabs and the month tabs, and does nothing the second time', () => {
    const g = fakeGoogle(); runInNewContext(code, g.ctx, { filename: 'board-sync.gs' }); const c: any = g.ctx
    // the safety nets are not what keeps it working: take them away
    const strict = code.replace(/try \{ sheet\.setFrozen(Columns|Rows)\(([^;]*)\); \} catch \(err\) \{[^}]*\}/g, 'sheet.setFrozen$1($2);')
    expect(strict).not.toMatch(/try \{ sheet\.setFrozen/)
    const s = fakeGoogle(); runInNewContext(strict, s.ctx, { filename: 'strict.gs' })
    expect(post(s.ctx)).toMatchObject({ ok: true, rebuilt: 5, pending: 0 })
    expect(s.sheets.map((x) => x.getName())).toEqual(['Sheet1', 'TODAY', 'ALL BOOKINGS', 'COLLISIONS', 'DECEMBER 2026', 'JANUARY 2027'])
    expect(post(s.ctx)).toMatchObject({ ok: true, rebuilt: 0 })
    expect(post(c, 'wrong')).toMatchObject({ ok: false })
  })
  it('survives every pattern of bookings: none, one night, month ends, a room with nothing, today on the last day', () => {
    const strict = code.replace(/try \{ sheet\.setFrozen(Columns|Rows)\(([^;]*)\); \} catch \(err\) \{[^}]*\}/g, 'sheet.setFrozen$1($2);')
    const mk = (over: any) => ({ ...body, ...over })
    const cases: any[] = [
      mk({ stays: [] }),
      mk({ stays: [body.stays[0]] }),
      mk({ today: '2026-12-31' }),
      mk({ today: '2027-01-01' }),
      mk({ rooms: [{ id: 'a', name: 'Room A' }] }),
      mk({ stays: [{ key: '9', roomId: 'a', from: '2026-12-31', to: '2027-01-01', text: 'ONE NIGHT', who: 'ONE NIGHT', pax: '', ref: '', src: 'site', notes: [] }] }),
      mk({ stays: [{ key: '9', roomId: 'zz', from: '2026-12-10', to: '2026-12-12', text: 'GONE ROOM', who: 'GONE ROOM', pax: '', ref: '', src: 'site', notes: [] }] }),
      mk({ months: ['2026-02', '2027-02'] }),
    ]
    for (const c of cases) {
      const g = fakeGoogle(); runInNewContext(strict, g.ctx, { filename: 'strict.gs' })
      const out = JSON.parse((g.ctx as any).doPost({ parameter: { key: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT' }, postData: { contents: JSON.stringify(c) } }).s)
      expect(out, JSON.stringify(c).slice(0, 120)).toMatchObject({ ok: true })
    }
  })
  it('when Google refuses a step it says which tab and which step, and still draws the other tabs', () => {
    const g = fakeGoogle(true); runInNewContext(code, g.ctx, { filename: 'board-sync.gs' })
    const out = JSON.parse((g.ctx as any).doPost({ parameter: { key: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT' }, postData: { contents: JSON.stringify(body) } }).s)
    expect(out.ok).toBe(false); expect(out.error).toMatch(/DECEMBER 2026 \(sizes and borders\)/); expect(out.error).toMatch(/JANUARY 2027/); expect(out.rebuilt).toBe(3) // the three table tabs were drawn
  })
  it('a booking with a broken date is left out instead of stopping the board', () => {
    const g = fakeGoogle(); runInNewContext(code, g.ctx, { filename: 'board-sync.gs' })
    const bad = { ...body, stays: [...body.stays, { key: 'x', roomId: 'a', from: '2026-12-5', to: '2026-12-9', text: 'BAD', notes: [] }, { key: 'y', roomId: 'a', from: '2026-12-09', to: 'soon', text: 'BAD', notes: [] }] }
    expect(JSON.parse((g.ctx as any).doPost({ parameter: { key: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT' }, postData: { contents: JSON.stringify(bad) } }).s)).toMatchObject({ ok: true })
  })
  it('draws the MOVE A STAY tab only when the site sends moves, and never lets typed text become a formula', () => {
    expect(code.match(/setValues\(/g)!.length).toBe(code.match(/setNumberFormat\('@'\)\.setValues\(/g)!.length) // every write is plain text
    const g = fakeGoogle(); runInNewContext(code, g.ctx, { filename: 'board-sync.gs' })
    const call = (b: any) => JSON.parse((g.ctx as any).doPost({ parameter: { key: 'CHANGE-THIS-TO-A-LONG-RANDOM-TEXT' }, postData: { contents: JSON.stringify(b) } }).s)
    expect(call(body)).toMatchObject({ ok: true }); expect(g.sheets.map((x) => x.getName())).not.toContain('MOVE A STAY')
    const withMoves = { ...body, movable: [{ id: 'grid|a|2026-12-16|2026-12-17|bo', room: 'Room A', label: 'BO', from: '2026-12-16', to: '2026-12-17', src: 'grid', clash: true, options: [{ id: 'b', name: 'Room B' }] }, { id: 'bad', from: 'x', to: 'y' }] }
    expect(call(withMoves)).toMatchObject({ ok: true }); expect(g.sheets.map((x) => x.getName())).toContain('MOVE A STAY')
    expect(call(withMoves)).toMatchObject({ ok: true, rebuilt: 0 })
  })
})

describe('staff board: picking a room in the sheet', () => {
  const code = readFileSync(new URL('../../../docs/apps-script/board-sync.gs', import.meta.url), 'utf8')
  const setup = (reply: { code: number; body: unknown } | Error) => {
    const cells: Record<string, any> = { '4,6': 'Room B', '4,8': 'grid|a|2026-12-16|2026-12-17|bo', '4,9': JSON.stringify([{ id: 'b', name: 'Room B' }]) }
    const sent: any[] = []
    const cell = (r: number, c: number) => ({ getValue: () => cells[`${r},${c}`] ?? '', setValue: (v: any) => { cells[`${r},${c}`] = v }, clearContent: () => { delete cells[`${r},${c}`] } })
    const sh = { getName: () => 'MOVE A STAY', getRange: cell }
    const ctx: any = {
      console, JSON, String, Math, SpreadsheetApp: { flush: () => undefined }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
      UrlFetchApp: { fetch: (url: string, o: any) => { sent.push({ url, ...JSON.parse(o.payload) }); if (reply instanceof Error) throw reply; return { getResponseCode: () => reply.code, getContentText: () => JSON.stringify(reply.body) } } },
    }
    runInNewContext(code.replace("EDIT_KEY: ''", "EDIT_KEY: 'k-123'"), ctx, { filename: 'board-sync.gs' })
    const e = { range: { getSheet: () => sh, getRow: () => 4, getLastRow: () => 4, getColumn: () => 6, getLastColumn: () => 6 }, user: { getEmail: () => 'ana@example.com' } }
    return { ctx, cells, sent, e }
  }
  it('sends the stay and the room to the site with the key, writes the answer, and clears the pick', () => {
    const t = setup({ code: 200, body: { ok: true, text: 'BO moved from Room A to Room B.' } }); t.ctx.onBoardEdit(t.e)
    expect(t.sent).toEqual([{ url: 'https://atelevi.com/api/staff/board-move', key: 'k-123', id: 'grid|a|2026-12-16|2026-12-17|bo', toRoom: 'b', by: 'ana@example.com' }])
    expect(t.cells['4,7']).toMatch(/^✓ BO moved from Room A to Room B\./); expect(t.cells['4,6']).toBeUndefined()
  })
  it('shows the site\'s reason when it refuses, or that the site cannot be reached', () => {
    const a = setup({ code: 409, body: { message: 'Room B already has a guest on those nights.' } }); a.ctx.onBoardEdit(a.e)
    expect(a.cells['4,7']).toBe('✗ Room B already has a guest on those nights.')
    const b = setup(new Error('Address unavailable')); b.ctx.onBoardEdit(b.e)
    expect(b.cells['4,7']).toMatch(/^✗ Could not reach the site/)
  })
  it('ignores edits on other tabs and in other columns', () => {
    const t = setup({ code: 200, body: { ok: true } }); t.e.range.getColumn = () => 2; t.e.range.getLastColumn = () => 2; t.ctx.onBoardEdit(t.e)
    expect(t.sent).toEqual([])
  })
})

describe('staff board: typing in a month tab', () => {
  const code = readFileSync(new URL('../../../docs/apps-script/board-sync.gs', import.meta.url), 'utf8')
  const setup = (reply: { code: number; body: unknown } | Error, over: { row?: number; col?: number; cols?: number; value?: string; old?: string | undefined; rows?: number } = {}) => {
    const row = over.row ?? 6, col = over.col ?? 3
    const cells: Record<string, any> = { '3,3': 'Room A (also booked)', '3,2': 'Room A', [`${row},${col}`]: over.value ?? 'ANA CRUZ 2 PAX >2' }
    const sent: any[] = [], toasts: string[] = []
    const cell = (r: number, c: number) => ({ getValue: () => cells[`${r},${c}`] ?? '', setValue: (v: any) => { cells[`${r},${c}`] = v }, clearContent: () => { delete cells[`${r},${c}`] } })
    const sh = { getName: () => 'DECEMBER 2026', getRange: cell }
    const ctx: any = {
      console, JSON, String, Math, Date, SpreadsheetApp: { flush: () => undefined, getActive: () => ({ toast: (m: string) => toasts.push(m) }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
      UrlFetchApp: { fetch: (url: string, o: any) => { sent.push({ url, ...JSON.parse(o.payload) }); if (reply instanceof Error) throw reply; return { getResponseCode: () => reply.code, getContentText: () => JSON.stringify(reply.body) } } },
    }
    runInNewContext(code.replace("EDIT_KEY: ''", "EDIT_KEY: 'k-123'"), ctx, { filename: 'board-sync.gs' })
    const e = { range: { getSheet: () => sh, getRow: () => row, getColumn: () => col, getNumRows: () => over.rows ?? 1, getNumColumns: () => over.cols ?? 1 }, oldValue: over.old, user: { getEmail: () => 'ana@example.com' } }
    return { ctx, cells, sent, toasts, e, row, col }
  }
  it('sends the day, the room (without "also booked"), what it was and what it is now', () => {
    const t = setup({ code: 200, body: { ok: true, text: 'ANA CRUZ 2 PAX added in Room A.' } }); t.ctx.onBoardEdit(t.e)
    expect(t.sent).toEqual([{ url: 'https://atelevi.com/api/staff/board-edit', key: 'k-123', date: '2026-12-03', room: 'Room A', lane: true, oldText: '', newText: 'ANA CRUZ 2 PAX >2', rows: 1, by: 'ana@example.com' }])
    expect(t.toasts[0]).toMatch(/added in Room A/); expect(t.cells['6,3']).toBe('ANA CRUZ 2 PAX >2')
  })
  it('puts the cell back as it was when the site refuses, and clears a refused new entry', () => {
    const a = setup({ code: 409, body: { message: 'Room A already has a guest.' } }, { old: 'BO LIM', value: 'BO LIM 9' }); a.ctx.onBoardEdit(a.e)
    expect(a.cells['6,3']).toBe('BO LIM'); expect(a.toasts[0]).toMatch(/already has a guest/)
    const b = setup({ code: 409, body: { message: 'no' } }); b.ctx.onBoardEdit(b.e)
    expect(b.cells['6,3']).toBeUndefined()
  })
  it('ignores the header rows, the date column, wide pastes and days after the month ends', () => {
    for (const over of [{ row: 3 }, { col: 1 }, { cols: 2 }, { row: 40 }]) { const t = setup({ code: 200, body: { ok: true } }, over); t.ctx.onBoardEdit(t.e); expect(t.sent, JSON.stringify(over)).toEqual([]) }
  })
  it('deleting a stay that spans several nights (a merged range with no old value) is still sent', () => {
    const t = setup({ code: 200, body: { ok: true, text: 'removed' } }, { value: '', rows: 3 }); t.ctx.onBoardEdit(t.e)
    expect(t.sent).toHaveLength(1); expect(t.sent[0]).toMatchObject({ oldText: '', newText: '', rows: 3 })
    const one = setup({ code: 200, body: { ok: true } }, { value: '' }); one.ctx.onBoardEdit(one.e); expect(one.sent).toEqual([]) // an empty single cell stays quiet
  })
  it('a cleared cell is sent with the old text', () => {
    const t = setup({ code: 200, body: { ok: true, text: 'removed' } }, { value: '', old: 'BO LIM' }); t.ctx.onBoardEdit(t.e)
    expect(t.sent[0]).toMatchObject({ oldText: 'BO LIM', newText: '' })
  })
})

