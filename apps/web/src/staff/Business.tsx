import { useEffect, useMemo, useState } from 'react'
import type { Capital } from '@atelevi/domain/finance'
import { health, monthly, monthSpan, occupancy, totalsBy, VERDICT_TEXT, type MonthRow } from '@atelevi/domain/finance'
import type { ExpenseBook } from '@atelevi/domain/expenses'
import type { PaymentBook } from '@atelevi/domain/payments'
import { Button, Notice, toast } from '../ui'
import { ApiError, staffApi } from '../lib/staffApi'
import { Card, Field } from '../admin/kit'
import { useAccess } from './access'

export const money = (c: number) => (c < 0 ? '−' : '') + '₱' + (Math.abs(c) / 100).toLocaleString('en-PH', { maximumFractionDigits: 0 })
const monthName = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'short', year: '2-digit' })
const nowMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 7)

/** Money in against money out, month by month. */
export function InOut({ rows }: { rows: MonthRow[] }) {
  const W = 640, H = 220, P = { l: 8, r: 8, t: 12, b: 28 }, max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expense])), bw = (W - P.l - P.r) / rows.length
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="fin-chart" role="img" aria-label="Money received and money spent each month">
      <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} stroke="var(--line)" />
      {rows.map((r, i) => { const x = P.l + i * bw, w = Math.max(4, bw * 0.34); return (
        <g key={r.month}>
          <rect x={x + bw / 2 - w - 1} y={y(r.income)} width={w} height={y(0) - y(r.income)} rx="3" fill="var(--success)"><title>{`${monthName(r.month)} received ${money(r.income)}`}</title></rect>
          <rect x={x + bw / 2 + 1} y={y(r.expense)} width={w} height={y(0) - y(r.expense)} rx="3" fill="var(--coral-500)"><title>{`${monthName(r.month)} spent ${money(r.expense)}`}</title></rect>
          <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-600)">{rows.length > 12 && i % 2 ? '' : monthName(r.month)}</text>
        </g>) })}
    </svg>
  )
}

/** The running net since the books began, with the capital as a dashed line to reach. */
export function Climb({ rows, capital }: { rows: MonthRow[]; capital: number }) {
  const W = 640, H = 220, P = { l: 8, r: 8, t: 12, b: 28 }, vals = rows.map((r) => r.cumNet), hi = Math.max(1, capital, ...vals), lo = Math.min(0, ...vals)
  const x = (i: number) => P.l + (rows.length === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (rows.length - 1)), y = (v: number) => P.t + ((hi - v) / (hi - lo || 1)) * (H - P.t - P.b)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="fin-chart" role="img" aria-label="Running net since the books began, against the capital">
      <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} stroke="var(--line)" />
      {capital > 0 && <><line x1={P.l} x2={W - P.r} y1={y(capital)} y2={y(capital)} stroke="var(--sun-600)" strokeDasharray="6 5" /><text x={W - P.r} y={y(capital) - 5} textAnchor="end" fontSize="11" fill="var(--sun-700)">Capital {money(capital)}</text></>}
      <polyline fill="none" stroke="var(--ocean-600)" strokeWidth="2.5" strokeLinejoin="round" points={rows.map((r, i) => `${x(i)},${y(r.cumNet)}`).join(' ')} />
      {rows.map((r, i) => <circle key={r.month} cx={x(i)} cy={y(r.cumNet)} r="3.5" fill={r.cumNet < 0 ? 'var(--coral-500)' : 'var(--ocean-600)'}><title>{`${monthName(r.month)} running net ${money(r.cumNet)}`}</title></circle>)}
      {rows.map((r, i) => <text key={'l' + r.month} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--ink-600)">{rows.length > 12 && i % 2 ? '' : monthName(r.month)}</text>)}
    </svg>
  )
}
export const Rank = ({ rows }: { rows: { name: string; cents: number }[] }) => {
  const max = Math.max(1, ...rows.map((r) => r.cents))
  return rows.length ? <div className="hbars">{rows.map((r) => <div key={r.name}><span>{r.name}</span><i style={{ width: `${(r.cents / max) * 100}%` }} /><b>{money(r.cents)}</b></div>)}</div> : <p className="muted-note">Nothing recorded yet.</p>
}

/** Is the business prospering? Money received against money spent, and the climb back to the capital. Super admins only. */
export function BusinessHealth() {
  const { owner } = useAccess()
  const [d, setD] = useState<{ payments: PaymentBook; expenses: ExpenseBook; capital: Capital; sales: Record<string, number> } | null>(null), [cal, setCal] = useState<Awaited<ReturnType<typeof staffApi.roomCalendar>> | null>(null), [bad, setBad] = useState('')
  const [amt, setAmt] = useState(''), [since, setSince] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    staffApi.finance().then((r) => { setD(r); setAmt(r.capital.cents ? String(r.capital.cents / 100) : ''); setSince(r.capital.since); setNote(r.capital.note) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the books.'))
    staffApi.roomCalendar().then(setCal).catch(() => undefined)
  }, [])
  const pays = d?.payments.items, exps = d?.expenses.items
  const rows = useMemo(() => (pays && exps && d ? monthly(pays, exps, monthSpan(pays, exps, d.capital.since, nowMonth())) : []), [pays, exps, d])
  if (bad) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!d) return <p className="muted-note" aria-busy="true">Loading…</p>
  const h = health(rows, d.capital.cents), cap = d.capital.cents
  const saveCap = async () => {
    const n = Number(amt.replace(/,/g, '') || '0'); if (!(n >= 0)) { toast('Enter the capital as a number'); return }
    setBusy(true); try { const r = await staffApi.setCapital({ amount: n, since, note: note.trim() }); setD({ ...d, capital: r.capital }); toast('Capital saved') } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save') } finally { setBusy(false) }
  }
  const sales = Object.values(d.sales).reduce((n, c) => n + c, 0)
  const occ = (m: string) => cal && cal.months.includes(m) ? occupancy(cal.stays, cal.rooms.length, m).pct + '%' : '–'
  const tone = h.verdict === 'negative' ? 'danger' : h.verdict === 'recovered' ? 'success' : 'info'
  return (
    <div className="fin">
      <Notice tone={tone} title={VERDICT_TEXT[h.verdict]}>
        {h.verdict === 'recovering' && `${h.recoveredPct}% of the capital is paid back. ${money(h.remaining)} to go.`}
        {h.verdict === 'negative' && `Net so far ${money(h.net)}. Received ${money(h.income)}, spent ${money(h.expense)}.`}
        {h.verdict === 'recovered' && `Net so far ${money(h.net)}, which is ${money(h.net - cap)} past the capital.`}
        {h.verdict === 'start' && 'Record payments on booked inquiries and expenses to see the picture here.'}
        {h.trend !== 'unknown' && ` The last 3 months are ${h.trend === 'growing' ? 'better than' : h.trend === 'slipping' ? 'worse than' : 'about the same as'} the 3 before.`}
      </Notice>
      <div className="stats-grid">
        <article className="stat-card"><span>Money received</span><strong>{money(h.income)}</strong><small>All payments recorded</small></article>
        <article className="stat-card"><span>Booked sales</span><strong>{money(sales)}</strong><small>{sales > h.income ? `${money(sales - h.income)} not yet collected` : 'Price of every priced booking'}</small></article>
        <article className="stat-card"><span>Money spent</span><strong>{money(h.expense)}</strong><small>All expenses recorded</small></article>
        <article className="stat-card"><span>Net profit</span><strong style={{ color: h.net < 0 ? 'var(--danger)' : undefined }}>{money(h.net)}</strong><small>{h.income ? `${h.margin}% of what came in` : 'Received minus spent'}</small></article>
        <article className="stat-card"><span>Capital paid back</span><strong>{cap ? `${h.recoveredPct}%` : '–'}</strong><small>{cap ? `${money(h.remaining)} still to recover` : 'Set the capital below'}</small></article>
      </div>
      {cap > 0 && <div className="fin-progress" role="progressbar" aria-valuenow={h.recoveredPct} aria-valuemin={0} aria-valuemax={100} aria-label="Capital paid back"><i style={{ width: `${h.recoveredPct}%` }} /></div>}
      <div className="dash-grid dash-grid--even">
        <Card className="chart-card" title="Money in and out" sub="Green is received, red is spent, each month"><InOut rows={rows} /></Card>
        <Card className="chart-card" title="Climbing to the capital" sub="Net since the books began. Above the dashed line the capital is back."><Climb rows={rows} capital={cap} /></Card>
      </div>
      <Card className="report-gap" title="Month by month" sub="Booked sales are by check-in month. Occupancy is nights sold against nights the rooms could sell, for the months on the staff board.">
        <div className="table-card fin-table">
          <div className="table-head"><span>Month</span><span>Booked sales</span><span>Received</span><span>Spent</span><span>Net</span><span>Running net</span><span>Occupancy</span></div>
          {[...rows].reverse().map((r) => <div className="table-row" key={r.month}><span><strong>{monthName(r.month)}</strong></span><span>{money(d.sales[r.month] ?? 0)}</span><span>{money(r.income)}</span><span>{money(r.expense)}</span><span style={{ color: r.net < 0 ? 'var(--danger)' : undefined }}>{money(r.net)}</span><span style={{ color: r.cumNet < 0 ? 'var(--danger)' : undefined }}>{money(r.cumNet)}</span><span>{occ(r.month)}</span></div>)}
        </div>
      </Card>
      <div className="dash-grid dash-grid--even">
        <Card title="Where the money goes" sub="Spending by category"><Rank rows={totalsBy(d.expenses.items, (e) => e.category, (e) => e.cents)} /></Card>
        <Card title="How guests pay" sub="Received by method"><Rank rows={totalsBy(d.payments.items, (p) => p.method, (p) => p.cents)} /></Card>
      </div>
      {owner && <Card className="report-gap" title="Starting capital" sub="What was put in to start the business. The page compares the running net against it.">
        <div className="pay-form">
          <Field label="Capital (₱)"><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" /></Field>
          <Field label="Books start on" hint="Optional. Months before this day are not shown."><input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></Field>
          <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Build, furniture, licences" /></Field>
          <Button disabled={busy} onClick={() => void saveCap()}>Save capital</Button>
        </div>
      </Card>}
    </div>
  )
}
