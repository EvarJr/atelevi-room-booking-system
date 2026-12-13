import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// A stand-in for Google's sheet that enforces the rule that broke the first real run:
// you cannot freeze through the middle of a merged cell.
function fakeGoogle() {
  const merges: Record<string, number[][]> = {}, props: Record<string, string> = {}, sheets: any[] = []
  const range = (n: string, r: number, c: number, nr = 1, nc = 1): any => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'merge' ? () => { (merges[n] ??= []).push([r, c, nr, nc]); return range(n, r, c, nr, nc) } : () => range(n, r, c, nr, nc)) })
  const sheet = (n: string) => ({
    getName: () => n, getMaxRows: () => 100, getMaxColumns: () => 26, getLastRow: () => 0,
    getRange: (r: number, c: number, nr?: number, nc?: number) => range(n, r, c, nr, nc),
    clear: () => { merges[n] = [] },
    setFrozenColumns: (k: number) => { for (const [, c, , nc] of merges[n] ?? []) if (c <= k && c + nc - 1 > k) throw new Error("can't freeze columns through a merged cell") },
    setFrozenRows: (k: number) => { for (const [r, , nr] of merges[n] ?? []) if (r <= k && r + nr - 1 > k) throw new Error("can't freeze rows through a merged cell") },
    getFilter: () => null,
    breakApart: () => undefined, clearNotes: () => undefined, insertColumnsAfter: () => undefined, insertRowsAfter: () => undefined,
    setRowHeight: () => undefined, setRowHeights: () => undefined, setColumnWidth: () => undefined, setColumnWidths: () => undefined,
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
})
