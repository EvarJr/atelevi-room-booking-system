import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// A stand-in for Google's sheet that enforces the rule that broke the first real run:
// you cannot freeze through the middle of a merged cell.
function fakeGoogle(failHeights = false) {
  const merges: Record<string, number[][]> = {}, props: Record<string, string> = {}, sheets: any[] = []
  const range = (n: string, r: number, c: number, nr = 1, nc = 1): any => { if (!(nr >= 1)) throw new Error('The number of rows in the range must be at least 1.'); if (!(nc >= 1)) throw new Error('The number of columns in the range must be at least 1.'); return new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'merge' ? () => { (merges[n] ??= []).push([r, c, nr, nc]); return range(n, r, c, nr, nc) } : () => range(n, r, c, nr, nc)) }) }
  const sheet = (n: string) => ({
    getName: () => n, getMaxRows: () => 100, getMaxColumns: () => 26, getLastRow: () => 0,
    getRange: (r: number, c: number, nr?: number, nc?: number) => range(n, r, c, nr, nc),
    clear: () => { merges[n] = [] },
    setFrozenColumns: (k: number) => { for (const [, c, , nc] of merges[n] ?? []) if (c <= k && c + nc - 1 > k) throw new Error("can't freeze columns through a merged cell") },
    setFrozenRows: (k: number) => { for (const [r, , nr] of merges[n] ?? []) if (r <= k && r + nr - 1 > k) throw new Error("can't freeze rows through a merged cell") },
    getFilter: () => null,
    breakApart: () => undefined, clearNotes: () => undefined, insertColumnsAfter: () => undefined, insertRowsAfter: () => undefined,
    setRowHeight: () => undefined, setRowHeights: (_r: number, n: number) => { if (failHeights || !(n >= 1)) throw new Error('The number of rows in the range must be at least 1.') }, setColumnWidth: () => undefined, setColumnWidths: (_c: number, n: number) => { if (!(n >= 1)) throw new Error('The number of columns in the range must be at least 1.') },
  })
  sheets.push(sheet('Sheet1'))
  const ss = { getSheetByName: (n: string) => sheets.find((s) => s.getName() === n) ?? null, insertSheet: (n: string) => { const s = sheet(n); sheets.push(s); return s }, getSheets: () => sheets.slice(), deleteSheet: () => undefined, setActiveSheet: () => undefined, moveActiveSheet: () => undefined, getName: () => 'x' }
  return {
    sheets,
    ctx: {
      console, SpreadsheetApp: { getActiveSpreadsheet: () => ss, BorderStyle: { SOLID: 'SOLID' } },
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
})
