import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// The room check script, run against a stand-in for Google's sheet that enforces the rules that broke other scripts:
// no freezing columns through a merged cell, no range past the end of the grid.
const chain: any = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => chain) })
function fakeGoogle() {
  const grid: Record<string, any[][]> = {}, merges: Record<string, number[][]> = {}, maxRows = 1000
  const sheets: any[] = []
  const sheet = (n: string) => {
    grid[n] = []; merges[n] = []
    const cells = (r: number, c: number, nr: number, nc: number) => { if (nr < 1 || nc < 1) throw new Error('range must be at least 1'); if (r + nr - 1 > maxRows) throw new Error('range past the end of the grid') }
    const rangeOf = (r: number, c: number, nr = 1, nc = 1): any => {
      cells(r, c, nr, nc)
      const rg: any = new Proxy({}, { get: (_t, k) => {
        if (k === 'merge') return () => { merges[n].push([r, c, nr, nc]); return rg }
        if (k === 'breakApart') return () => { merges[n] = merges[n].filter((m) => m[0] !== r); return rg }
        if (k === 'setValues') return (v: any[][]) => { v.forEach((row, i) => { grid[n][r - 1 + i] = row }); return rg }
        if (k === 'setValue') return (v: any) => { grid[n][r - 1] = grid[n][r - 1] ?? []; grid[n][r - 1][c - 1] = v; return rg }
        if (k === 'getValues') return () => Array.from({ length: nr }, (_x, i) => Array.from({ length: nc }, (_y, j) => (grid[n][r - 1 + i] ?? [])[c - 1 + j] ?? ''))
        if (k === 'then') return undefined
        return () => rg
      } })
      return rg
    }
    const s: any = {
      getName: () => n, getMaxRows: () => maxRows, getLastRow: () => grid[n].filter((x) => x !== undefined).length ? grid[n].length : 0,
      getRange: rangeOf, setFrozenRows: (k: number) => { for (const [r, , nr] of merges[n]) if (r <= k && r + nr - 1 > k) throw new Error("can't freeze rows through a merged cell") },
      setFrozenColumns: (k: number) => { for (const [, c, , nc] of merges[n]) if (c <= k && c + nc - 1 > k) throw new Error("can't freeze columns through a merged cell") },
      insertRowsAfter: () => undefined, setColumnWidth: () => undefined, hideColumns: () => undefined, protect: () => chain,
    }
    sheets.push(s); return s
  }
  const ss = { getSheetByName: (n: string) => sheets.find((s) => s.getName() === n) ?? null, insertSheet: (n: string) => sheet(n), getSheets: () => sheets.slice(), setActiveSheet: () => undefined, moveActiveSheet: () => undefined, deleteSheet: () => undefined, getName: () => 'Room check' }
  const ctx: any = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, BorderStyle: { SOLID_MEDIUM: 1 } },
    ContentService: { createTextOutput: (t: string) => ({ text: t, setMimeType() { return this } }), MimeType: { JSON: 'json' } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ') },
    JSON, Date, String, Math, Array, Object, parseInt, isNaN,
  }
  return { ctx, grid, sheets }
}
function load() {
  const g = fakeGoogle()
  runInNewContext(readFileSync(new URL('../../../docs/apps-script/room-check.gs', import.meta.url), 'utf8'), g.ctx)
  g.ctx.CONFIG.SECRET = 'k'
  return g
}
const post = (g: ReturnType<typeof load>, body: unknown, key = 'k') => JSON.parse(g.ctx.doPost({ parameter: { key }, postData: { contents: JSON.stringify(body) } }).text)
const mk = (status: string, guest = '', pax: number | null = null, checkIn = '', checkOut = '') => ({ status, guest, pax, checkIn, checkOut })
const day = (rows: unknown[], d = '2026-12-02') => ({ kind: 'roomcheck', days: [{ day: d, rows }] })
const rowA = { roomId: 'twin', room: 'Twin', state: 'mismatch', differs: ['status'], system: mk('occupied', 'JUAN', 2, '2026-12-01', '2026-12-04'), manual: { ...mk('vacant'), by: 'Ana', at: Date.parse('2026-12-02T01:00:00Z'), note: 'door open' }, final: null }
const rowB = { roomId: 'family', room: 'Family', state: 'agreed', differs: [], system: mk('vacant'), manual: { ...mk('vacant'), by: 'Ana', at: 1_000_000, note: '' }, final: { ...mk('vacant'), by: 'Ana', at: 1_000_000, how: 'agreed' } }

describe('room check script', () => {
  it('refuses a wrong key and anything that is not a room check', () => {
    const g = load()
    expect(post(g, day([rowA]), 'wrong').ok).toBe(false)
    expect(post(g, { kind: 'other' }).ok).toBe(false)
    expect(g.ctx.doGet({ parameter: { key: 'nope' } }).text).toBe('forbidden')
    expect(JSON.parse(g.ctx.doGet({ parameter: { key: 'k' } }).text)).toMatchObject({ ok: true, roomcheck: true })
  })
  it('writes one row per room with the system, manual and final records side by side', () => {
    const g = load()
    expect(post(g, day([rowA, rowB]))).toEqual({ ok: true, rows: 2 })
    const sheet = g.sheets.find((s: any) => s.getName() === 'ROOM CHECK DECEMBER 2026')
    expect(sheet).toBeTruthy()
    const [a, b] = [g.grid['ROOM CHECK DECEMBER 2026'][4], g.grid['ROOM CHECK DECEMBER 2026'][5]]
    expect(a.slice(0, 5)).toEqual(['2026-12-02|twin', '2026-12-02', 'Twin', '✗ Does not match', 'status'])
    expect(a.slice(5, 10)).toEqual(['Occupied', 'JUAN', 2, '2026-12-01', '2026-12-04'])    // system verified
    expect(a.slice(10, 15)).toEqual(['Vacant', '', '', '', '']); expect(a[15]).toBe('Ana'); expect(a[17]).toBe('door open')   // manual verified
    expect(a.slice(18, 26)).toEqual(['', '', '', '', '', '', '', ''])   // no final record yet
    expect(b[3]).toBe('✓ Agreed'); expect(b.slice(18, 20)).toEqual(['Vacant', '']); expect(b[25]).toBe('Agreed')
  })
  it('updates a row in place when it is sent again, and adds the rest of the day without duplicating', () => {
    const g = load()
    post(g, day([rowA])); post(g, day([{ ...rowA, state: 'agreed', differs: [], system: mk('vacant'), final: { ...mk('vacant'), by: 'Mara', at: 2_000_000, how: 'fixed' } }, rowB]))
    const t = g.grid['ROOM CHECK DECEMBER 2026']
    expect(t[4][3]).toBe('✓ Agreed'); expect(t[4][25]).toBe('Corrected'); expect(t[5][2]).toBe('Family'); expect(t[6]).toBeUndefined()
    post(g, day([rowA], '2026-12-03')); expect(g.grid['ROOM CHECK DECEMBER 2026'][6][1]).toBe('2026-12-03')   // another day goes below
    post(g, day([rowA], '2027-01-05')); expect(g.sheets.map((s: any) => s.getName())).toContain('ROOM CHECK JANUARY 2027')
  })
  it('skips rows with a bad date instead of failing the whole update', () => {
    const g = load()
    expect(post(g, { kind: 'roomcheck', days: [{ day: 'soon', rows: [rowA] }, { day: '2026-12-02', rows: [rowA] }] })).toEqual({ ok: true, rows: 1 })
  })
})
