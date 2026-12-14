import { useState } from 'react'
import { Download, Eye } from 'lucide-react'
import { monthly, monthSpan, occupancy } from '@atelevi/domain/finance'
import { Button, Notice, toast } from '../ui'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { Card } from '../admin/kit'
import { useAccess } from './access'
import type { Sheet } from '../lib/xlsx'

const peso = (c: number) => Math.round(c) / 100
const stamp = (ms: number) => new Date(ms).toLocaleString('en-CA', { timeZone: 'Asia/Manila', hour12: false }).replace(',', '')
const nowMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 7)
const inRange = (d: string, from: string, to: string) => (!from || d >= from) && (!to || d <= to)

const PARTS = [
  { id: 'summary', label: 'Monthly summary', hint: 'Received, spent, net, running net and occupancy for each month' },
  { id: 'payments', label: 'Payments received', hint: 'Every payment recorded on booked inquiries' },
  { id: 'expenses', label: 'Expenses', hint: 'Every expense, with category, method and receipt' },
  { id: 'balances', label: 'Balances', hint: 'Every booking from every source: price, received, owed and who verified it' },
  { id: 'zreadings', label: 'Cash counts (Z-readings)', hint: 'Float, expected, counted and the difference' },
  { id: 'inquiries', label: 'All inquiries', hint: 'Every inquiry with status, dates, rooms and total quoted' },
  { id: 'calendar', label: 'Room calendars', hint: 'A grid per month and the list of stays' },
  { id: 'stock', label: 'Linens and stock', hint: 'What is on hand against the par level' },
] as const
type PartId = (typeof PARTS)[number]['id']

async function allInquiries(): Promise<InquiryRow[]> {
  const out: InquiryRow[] = []; let before: number | undefined
  for (let k = 0; k < 150; k++) { const r = await staffApi.inquiries({ before }); out.push(...r.inquiries); if (r.next == null) break; before = r.next }
  return out
}

/** Tick what you want, get one Excel file with a sheet for each. */
export function ExportData() {
  const acc = useAccess(), allowedPart: Record<string, boolean> = { inquiries: acc.can('inquiries'), stock: acc.can('stock') }
  const [on, setOn] = useState<Record<PartId, boolean>>({ summary: true, payments: true, expenses: true, balances: true, zreadings: true, inquiries: false, calendar: false, stock: false })
  const [sheets, setSheets] = useState<Sheet[] | null>(null), [sel, setSel] = useState(0), [from, setFrom] = useState(''), [to, setTo] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  const picked = PARTS.filter((p) => on[p.id] && allowedPart[p.id] !== false), stale = () => setSheets(null)
  const download = async () => { if (!sheets) return; const { buildXlsx, saveBlob } = await import('../lib/xlsx'); saveBlob(await buildXlsx(sheets), `atelevi-audit-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })}.xlsx`); toast('Excel file downloaded') }
  const build = async () => {
    setBusy(true); setBad(''); setSheets(null)
    try {
      const [{ payments, expenses, capital }, cal] = await Promise.all([staffApi.finance(), staffApi.roomCalendar()])
      const sheets: Sheet[] = [], names = new Map(cal.rooms.map((r) => [r.id, r.name]))
      const pays = payments.items.filter((p) => inRange(p.date, from, to)).sort((a, b) => (a.date < b.date ? -1 : 1)), exps = expenses.items.filter((e) => inRange(e.date, from, to)).sort((a, b) => (a.date < b.date ? -1 : 1))
      const inq = on.inquiries ? await allInquiries() : []
      const totalOf = (i: InquiryRow) => i.total + (i.quote.extras?.total ?? 0)
      if (on.summary) {
        const rows = monthly(payments.items, expenses.items, monthSpan(payments.items, expenses.items, capital.since, nowMonth())).filter((r) => inRange(r.month + '-15', from, to) || (!from && !to))
        sheets.push({ name: 'Monthly summary', rows: [['Month', 'Received', 'Spent', 'Net', 'Running net', 'Occupancy %'], ...rows.map((r) => [r.month, peso(r.income), peso(r.expense), peso(r.net), peso(r.cumNet), cal.months.includes(r.month) ? occupancy(cal.stays, cal.rooms.length, r.month).pct : null]),
          [], ['Starting capital', peso(capital.cents), capital.since ? `from ${capital.since}` : '', capital.note], ['Total net', '', '', peso(rows.reduce((n, r) => n + r.net, 0))]] })
      }
      if (on.payments) sheets.push({ name: 'Payments', rows: [['Date', 'Reference', 'Method', 'Amount', 'Note', 'Recorded by', 'Recorded at'], ...pays.map((p) => [p.date, p.ref, p.method, peso(p.cents), p.note, p.by, stamp(p.at)])] })
      if (on.expenses) sheets.push({ name: 'Expenses', rows: [['Date', 'Room or scope', 'Category', 'Description', 'Amount', 'Method', 'Receipt', 'Recorded by'], ...exps.map((e) => [e.date, e.scope ? names.get(e.scope) ?? e.scope : 'Whole guest house', e.category, e.description, peso(e.cents), e.method, e.receipt, e.by])] })
      if (on.balances) {
        const { rows, book } = await staffApi.bookings(), src = { site: 'Site', sheet: 'Sheet 1', grid: 'Sheet 2', board: 'Board', manual: 'Typed in' }
        sheets.push({ name: 'Balances', rows: [['Reference', 'Guest', 'Source', 'Rooms', 'Booked by', 'Check-in', 'Check-out', 'Total', 'Received', 'Balance', 'Status', 'Verified by', 'Verified on'], ...rows.filter((r) => !r.hidden && inRange(r.from, from, to)).sort((a, b) => (a.from < b.from ? -1 : 1)).map((r) => {
          const got = book.items.filter((p) => p.inquiryId === r.id).reduce((n, p) => n + p.cents, 0) / 100, v = book.verified[r.id], tot = r.totalCents == null ? null : r.totalCents / 100
          return [r.ref, r.guest, src[r.source], r.rooms.join(', '), r.staff, r.from, r.to, tot, got, tot == null ? null : Math.max(0, tot - got), tot == null ? 'No price entered' : got <= 0 ? 'Unpaid' : got < tot ? 'Partly paid' : got === tot ? 'Paid in full' : 'Overpaid', v?.by ?? '', v ? stamp(v.at) : '']
        })] })
      }
      if (on.zreadings) sheets.push({ name: 'Cash counts', rows: [['Date', 'Opening float', 'Expected', 'Counted', 'Difference', 'Note', 'By'], ...payments.z.filter((z) => inRange(z.date, from, to)).map((z) => [z.date, peso(z.float), peso(z.expected), peso(z.counted), peso(z.diff), z.note, z.by])] })
      if (on.inquiries) sheets.push({ name: 'Inquiries', rows: [['Reference', 'Status', 'Received', 'Check-in', 'Check-out', 'Adults', 'Kids', 'Rooms', 'Total quoted', 'Guest (Messenger name)', 'Promo code'], ...inq.filter((i) => inRange(i.checkIn, from, to)).map((i) => [i.refCode, i.status, stamp(i.createdAt), i.checkIn, i.checkOut, i.adults, i.kids.length, i.rooms.map((r) => names.get(r.roomId) ?? r.roomId).join(', '), totalOf(i), i.messengerName ?? '', i.promoCode ?? ''])] })
      if (on.calendar) {
        for (const m of cal.months) {
          const [y, mo] = m.split('-').map(Number), n = new Date(y, mo, 0).getDate(), days = Array.from({ length: n }, (_, k) => `${m}-${String(k + 1).padStart(2, '0')}`)
          sheets.push({ name: `Calendar ${m}`, widths: [22, ...days.map(() => 11)], rows: [['Room', ...days.map((d) => String(Number(d.slice(8))))], ...cal.rooms.map((r) => [r.name, ...days.map((d) => { const s = cal.stays.find((x) => x.roomId === r.id && x.from <= d && d < x.to); return s ? (s.who || 'Booked') : '' })])] })
        }
        sheets.push({ name: 'Stays', rows: [['Room', 'Check-in', 'Check-out', 'Nights', 'Guest', 'Guests', 'Reference'], ...cal.stays.map((s) => [names.get(s.roomId) ?? s.roomId, s.from, s.to, Math.round((Date.parse(s.to) - Date.parse(s.from)) / 86_400_000), s.who, s.pax, s.ref])] })
      }
      if (on.stock) { const st = await staffApi.stock(); sheets.push({ name: 'Stock', rows: [['Item', 'Category', 'Kept at', 'Unit', 'On hand', 'Par level', 'Level'], ...st.items.map((i) => [i.name, i.category, i.place, i.unit, i.qty, i.par, i.qty <= 0 ? 'Out' : i.qty < i.par ? 'Low' : 'OK'])] }) }
      setSheets(sheets); setSel(0)
    } catch (e) { setBad(e instanceof ApiError ? e.text : 'Could not prepare the preview. Check your connection and try again.') } finally { setBusy(false) }
  }
  return (
    <Card title="Download for the audit" sub="Tick what to include. You get one Excel file with a sheet for each.">
      <fieldset className="exp-checks"><legend className="sr-only">What to include</legend>
        {PARTS.map((p) => <label key={p.id} className="exp-check"><input type="checkbox" disabled={allowedPart[p.id] === false} checked={on[p.id] && allowedPart[p.id] !== false} onChange={(e) => { setOn({ ...on, [p.id]: e.target.checked }); stale() }} /><span><strong>{p.label}</strong><small>{allowedPart[p.id] === false ? 'Your job does not include this.' : p.hint}</small></span></label>)}
      </fieldset>
      <div className="pay-form">
        <label className="field"><span>From</span><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); stale() }} aria-label="From date" /></label>
        <label className="field"><span>To</span><input type="date" value={to} onChange={(e) => { setTo(e.target.value); stale() }} aria-label="To date" /></label>
        <Button disabled={busy || picked.length === 0} onClick={() => void build()}><Eye size={15} /> {busy ? 'Preparing…' : sheets ? 'Refresh preview' : 'Preview'}</Button>
      </div>
      <p className="muted-note">Press Preview to see the sheets before downloading. Leave the dates empty for everything. Amounts are in pesos. The file has guest names from Messenger, so keep it private.</p>
      {sheets && (
        <div className="xl-preview" aria-label="Preview of the Excel file">
          <div className="xl-head"><div><strong>This is what the file will contain</strong><small>{sheets.length} sheet{sheets.length === 1 ? '' : 's'}. Nothing has been downloaded yet.</small></div><Button onClick={() => void download()}><Download size={15} /> Download Excel</Button></div>
          <div className="xl-tabs" role="tablist" aria-label="Sheets">{sheets.map((sh, i) => <button key={sh.name} type="button" role="tab" aria-selected={sel === i} className={sel === i ? 'on' : ''} onClick={() => setSel(i)}>{sh.name}<small>{Math.max(0, sh.rows.length - 1)}</small></button>)}</div>
          {sheets[sel] && (
            <div className="xl-scroll">
              <table className="xl-table" aria-label={`${sheets[sel].name} preview`}>
                <thead><tr><th className="xl-n" />{(sheets[sel].rows[0] ?? []).map((_, c) => <th key={c} className="xl-n">{String.fromCharCode(65 + (c % 26))}</th>)}</tr></thead>
                <tbody>{sheets[sel].rows.slice(0, 201).map((r, y) => <tr key={y} className={y === 0 ? 'xl-hdr' : ''}><th className="xl-n">{y + 1}</th>{(sheets[sel].rows[0] ?? []).map((_, c) => <td key={c} className={typeof r[c] === 'number' ? 'num' : ''}>{typeof r[c] === 'number' ? (r[c] as number).toLocaleString('en-PH') : r[c] ?? ''}</td>)}</tr>)}</tbody>
              </table>
              {sheets[sel].rows.length === 1 && <p className="muted-note">This sheet has no rows for the chosen dates. It will still be in the file with its headings.</p>}
              {sheets[sel].rows.length > 201 && <p className="muted-note">Showing the first 200 rows here. The file has all {sheets[sel].rows.length - 1}.</p>}
            </div>
          )}
        </div>
      )}
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
    </Card>
  )
}
