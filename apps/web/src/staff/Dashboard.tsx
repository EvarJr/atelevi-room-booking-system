import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { metrics, periodOf, watchlist, type Inputs, type PeriodId } from '@atelevi/domain/dashboard'
import { paidCents } from '@atelevi/domain/payments'
import { ApiError, staffApi } from '../lib/staffApi'
import { Donut, GOLD, GREEN, GroupBars, HBars, PALETTE, RED, short } from './ExecCharts'

const p2 = (c: number) => (c < 0 ? '−' : '') + '₱' + (Math.abs(c) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const SOURCE = { site: 'Site (Messenger / WhatsApp)', sheet: 'Sheet 1', grid: 'Sheet 2', board: 'Staff board', manual: 'Typed in' } as const
const PERIODS: [PeriodId | 'custom', string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['d7', 'Last 7 Days'], ['d30', 'Last 30 Days'], ['all', 'All Time'], ['custom', 'Custom Date']]
type Slice = { name: string; cents: number }
const rank = <T,>(items: T[], key: (t: T) => string, cents: (t: T) => number): Slice[] => { const m = new Map<string, number>(); for (const i of items) m.set(key(i) || 'Other', (m.get(key(i) || 'Other') ?? 0) + cents(i)); return [...m].map(([name, c]) => ({ name, cents: c })).sort((a, b) => b.cents - a.cents) }

function Tile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: 'gold' | 'red' | 'green' | 'blue' | 'orange' | 'violet' }) {
  return <article className={`ex-tile ex-tile--${tone}`}><span>{label}</span><strong>{value}</strong><small>{sub}</small></article>
}
const Panel = ({ title, badge, children, wide }: { title: string; badge?: ReactNode; children: ReactNode; wide?: boolean }) => <section className={`ex-panel ${wide ? 'ex-panel--wide' : ''}`}><header><h2>{title}</h2>{badge}</header>{children}</section>
const Table = ({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) => (
  <div className="ex-tablewrap"><table className="ex-table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>) : <tr><td colSpan={head.length} className="ex-empty">{empty}</td></tr>}</tbody></table></div>
)

/** The owner's executive view. Every figure comes from the books (priced bookings, payments, expenses, the calendar) and the page says how each is worked out. Super admins only. */
export function StaffDashboard() {
  const [data, setData] = useState<{ inp: Inputs & { verified: Record<string, unknown>; zDates: string[] }; rooms: { id: string; name: string }[]; cancelled: { from: string; to: string; cents: number }[]; moved: number; redated: number; at: number } | null>(null)
  const [bad, setBad] = useState(''), [busy, setBusy] = useState(false), [pid, setPid] = useState<PeriodId | 'custom'>('all'), [cFrom, setCFrom] = useState(addDays(today(), -6)), [cTo, setCTo] = useState(today()), [clock, setClock] = useState(Date.now())
  const load = async () => {
    setBusy(true)
    try {
      const [b, f, c] = await Promise.all([staffApi.bookings(), staffApi.finance(), staffApi.roomCalendar()])
      setData({ inp: { rows: b.rows, payments: f.payments.items, expenses: f.expenses.items, stays: c.stays, roomCount: c.rooms.length, today: today(), verified: b.book.verified, zDates: f.payments.z.map((z) => z.date) }, rooms: c.rooms, cancelled: b.cancelled, moved: b.moved, redated: b.redated, at: Date.now() }); setBad('')
    } catch (e) { setBad(e instanceof ApiError ? e.text : 'Could not load the dashboard. Check your connection.') } finally { setBusy(false) }
  }
  useEffect(() => { void load(); const t = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t) }, [])
  const t = today(), inp = data?.inp
  const range = useMemo(() => (pid === 'custom' ? { from: cFrom <= cTo ? cFrom : cTo, to: addDays(cFrom <= cTo ? cTo : cFrom, 1), label: `${cFrom} to ${cTo}` } : (() => { const p = periodOf(pid, t); return { from: p.from, to: p.to, label: PERIODS.find(([i]) => i === pid)?.[1] ?? p.label } })()), [pid, cFrom, cTo, t])
  const m = useMemo(() => (inp ? metrics(inp, range.from, range.to) : null), [inp, range])
  if (bad && !data) return <div className="exec"><p className="ex-err">{bad}</p></div>
  if (!data || !inp || !m) return <div className="exec" aria-busy="true"><p className="ex-muted">Loading…</p></div>

  const live = inp.rows.filter((r) => !r.hidden), inP = (d: string) => d >= range.from && d < range.to
  const roomName = new Map(data.rooms.map((r) => [r.id, r.name]))
  const sold = live.filter((r) => r.totalCents != null && inP(r.from)), exps = inp.expenses.filter((e) => inP(e.date)), pays = inp.payments.filter((x) => inP(x.date))
  const owed = live.reduce((n, r) => (r.totalCents == null ? n : n + Math.max(0, r.totalCents - paidCents(inp.payments, r.id))), 0)
  const net = m.sales - m.spent
  // per room: a booking's price is shared equally between its rooms; an expense belongs to the room it was entered for
  const roomSales = new Map<string, number>(), roomSpend = new Map<string, number>(), roomStays = new Map<string, number>()
  for (const r of sold) for (const n of r.rooms) { roomSales.set(n, (roomSales.get(n) ?? 0) + (r.totalCents ?? 0) / Math.max(1, r.rooms.length)); roomStays.set(n, (roomStays.get(n) ?? 0) + 1) }
  for (const e of exps) if (e.scope) { const n = roomName.get(e.scope) ?? e.scope; roomSpend.set(n, (roomSpend.get(n) ?? 0) + e.cents) }
  const generalSpend = exps.filter((e) => !e.scope).reduce((n, e) => n + e.cents, 0)
  const roomNames = data.rooms.map((r) => r.name).filter((n) => roomSales.has(n) || roomSpend.has(n))
  const topRooms = [...roomSales].map(([name, cents]) => ({ name, cents: Math.round(cents) })).sort((a, b) => b.cents - a.cents)
  const occupiedNow = new Map(inp.stays.filter((s) => s.from <= t && t < s.to).map((s) => [s.roomId, s])), leavingToday = new Set(inp.stays.filter((s) => s.to === t).map((s) => s.roomId)), arrivingToday = new Set(inp.stays.filter((s) => s.from === t).map((s) => s.roomId))
  const status = (id: string) => (occupiedNow.has(id) ? 'Occupied' : arrivingToday.has(id) ? 'Arriving' : leavingToday.has(id) ? 'Leaving today' : 'Available')
  const free = data.rooms.filter((r) => !occupiedNow.has(r.id)).length
  const upcoming = live.filter((r) => r.from > t).length, cancelled = data.cancelled.filter((c) => inP(c.from)).length
  const staffRank = rank(pays, (x) => x.by, (x) => x.cents), channels = rank(sold, (r) => SOURCE[r.source], (r) => r.totalCents ?? 0)
  const years = [...new Set([...live.map((r) => r.from.slice(0, 4)), ...inp.payments.map((x) => x.date.slice(0, 4)), ...inp.expenses.map((e) => e.date.slice(0, 4))])].sort()
  const yearly = years.map((y) => { const rs = live.filter((r) => r.from.startsWith(y)), s = rs.reduce((n, r) => n + (r.totalCents ?? 0), 0), x = inp.expenses.filter((e) => e.date.startsWith(y)).reduce((n, e) => n + e.cents, 0); return { y, bookings: rs.length, s, x, n: s - x } })
  const best = [...yearly].sort((a, b) => b.n - a.n)[0]
  const methods = [...new Set([...pays.map((x) => x.method), ...exps.map((e) => e.method)])], inflow = (k: string) => pays.filter((x) => x.method === k).reduce((n, x) => n + x.cents, 0), outflow = (k: string) => exps.filter((e) => e.method === k).reduce((n, e) => n + e.cents, 0)
  const watch = watchlist(inp).filter((w) => w.count > 0)
  const stamp = (ms: number) => new Date(ms).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Manila' })

  return (
    <div className="exec">
      <header className="ex-head">
        <div><h1>Executive Dashboard</h1><p>Money booked and received, spending, stays and rooms, with the year-by-year picture, all from your own books.</p></div>
        <div className="ex-head__right"><span className="ex-pill ex-pill--ok">Synced: {stamp(data.at)}</span><span className="ex-pill">{new Date(clock).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })} • {stamp(clock)}</span><button type="button" className="ex-btn" disabled={busy} onClick={() => void load()}><RefreshCw size={13} /> {busy ? 'Syncing…' : 'Refresh Sync'}</button></div>
      </header>
      <div className="ex-filter" role="group" aria-label="Period">
        {PERIODS.map(([id, l]) => <button key={id} type="button" className={pid === id ? 'on' : ''} aria-pressed={pid === id} onClick={() => setPid(id)}>{l}</button>)}
        {pid === 'custom' && <span className="ex-custom"><input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} aria-label="From date" /> to <input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} aria-label="To date" /></span>}
        <b>Showing: {range.label}</b>
      </div>
      {bad && <p className="ex-err">{bad}</p>}
      <div className="ex-tiles">
        <Tile tone="gold" label="Net sales" value={p2(m.sales)} sub={`${sold.length} booked ${sold.length === 1 ? 'stay' : 'stays'}${m.unpriced ? ` · ${m.unpriced} not priced` : ''}`} />
        <Tile tone="red" label="Operating expenses" value={p2(m.spent)} sub={`${exps.length} ${exps.length === 1 ? 'entry' : 'entries'}`} />
        <Tile tone="green" label="Net profit" value={p2(net)} sub={`AR balance: ${p2(owed)}`} />
        <Tile tone="blue" label="Money collected" value={p2(m.collected)} sub={`${pays.length} ${pays.length === 1 ? 'payment' : 'payments'} · net cash ${p2(m.net)}`} />
        <Tile tone="green" label="Available rooms today" value={`${free} / ${data.rooms.length}`} sub={`${data.rooms.length - free} occupied`} />
        <Tile tone="blue" label="Upcoming bookings" value={String(upcoming)} sub="Future check-ins" />
        <Tile tone="orange" label="Rescheduled / moved" value={String(data.moved + data.redated)} sub="Room or date changes on the board" />
        <Tile tone="violet" label="Cancelled bookings" value={String(cancelled)} sub="Cancelled reservations" />
        <Tile tone="gold" label="Occupancy" value={m.occupancy == null ? '–' : `${m.occupancy}%`} sub="Nights sold over nights open, to today" />
        <Tile tone="gold" label="Average daily rate" value={m.adr == null ? '–' : p2(m.adr)} sub="Sales per room-night sold" />
        <Tile tone="gold" label="Revenue per available room" value={m.revpar == null ? '–' : p2(m.revpar)} sub="Sales per room-night open" />
        <Tile tone="red" label="Still owed by guests" value={p2(owed)} sub="All priced bookings, all time" />
      </div>
      <Panel wide title="Yearly Performance Comparison (Sales, Expenses & Net Profit)" badge={best && best.n > 0 ? <span className="ex-pill ex-pill--gold">Best Performing Year: {best.y} ({p2(best.n)} Profit)</span> : undefined}>
        <div className="ex-split">
          {yearly.length ? <GroupBars label="Sales, expenses and net profit by year" cats={yearly.map((y) => y.y)} series={[{ name: 'Yearly Sales', color: GOLD, values: yearly.map((y) => y.s) }, { name: 'Yearly Expenses', color: RED, values: yearly.map((y) => y.x) }, { name: 'Yearly Net Profit', color: GREEN, values: yearly.map((y) => y.n) }]} /> : <p className="ex-muted">Nothing recorded yet.</p>}
          <Table head={['Year', 'Bookings', 'Net Sales', 'Expenses', 'Net Profit']} empty="Nothing recorded yet." rows={yearly.map((y) => [<b key="y">{y.y}</b>, y.bookings, <span key="s" className="gold">{p2(y.s)}</span>, <span key="x" className="red">{p2(y.x)}</span>, <span key="n" className="green">{p2(y.n)}</span>])} />
        </div>
      </Panel>
      <div className="ex-two">
        <Panel title="Sales, Expenses & Net Profit per Room" badge={generalSpend ? <span className="ex-pill">General spending not shown: {p2(generalSpend)}</span> : undefined}>
          {roomNames.length ? <GroupBars label="Sales, expenses and profit per room" cats={roomNames} series={[{ name: 'Sales', color: GOLD, values: roomNames.map((n) => Math.round(roomSales.get(n) ?? 0)) }, { name: 'Expenses', color: RED, values: roomNames.map((n) => roomSpend.get(n) ?? 0) }, { name: 'Profit', color: GREEN, values: roomNames.map((n) => Math.round((roomSales.get(n) ?? 0) - (roomSpend.get(n) ?? 0))) }]} /> : <p className="ex-muted">No room sales in this period.</p>}
        </Panel>
        <Panel title="Live Room Availability" badge={<span className="ex-pill ex-pill--ok">{data.rooms.length - free} Occupied • {free} Available</span>}>
          <div className="ex-avail">
            <Donut label="Rooms in use" slices={[{ name: 'Occupied', value: data.rooms.length - free, color: RED }, { name: 'Available', value: free, color: GREEN }]} center={`${free}`} />
            <div className="ex-rooms">{data.rooms.map((r) => { const s = status(r.id); return <div key={r.id}><span>{r.name}</span><em className={`s-${s.split(' ')[0].toLowerCase()}`}>{s}</em></div> })}</div>
          </div>
        </Panel>
      </div>
      <div className="ex-two">
        <Panel title="Collections per Staff Member">
          <Donut label="Collections per staff member" slices={staffRank.map((s, i) => ({ name: s.name, value: s.cents, color: PALETTE[i % PALETTE.length] }))} center={short(m.collected)} />
          <Table head={['Staff', 'Payments', 'Total Collected', 'Share']} empty="No payments in this period." rows={staffRank.map((s) => [<b key="n">{s.name}</b>, pays.filter((x) => x.by === s.name).length, <span key="t" className="gold">{p2(s.cents)}</span>, <span key="p" className="ex-share">{m.collected ? ((s.cents / m.collected) * 100).toFixed(1) : '0.0'}%</span>])} />
        </Panel>
        <Panel title="Top Rooms Sales (Most Salable Rooms)">
          {topRooms.length ? <HBars label="Sales by room" rows={topRooms.slice(0, 8)} /> : <p className="ex-muted">No room sales in this period.</p>}
          <Table head={['Rank', 'Room / Suite', 'Stays', 'Net Sales']} empty="No room sales in this period." rows={topRooms.slice(0, 8).map((r, i) => [`#${i + 1}`, <b key="n">{r.name}</b>, roomStays.get(r.name) ?? 0, <span key="s" className="green">{p2(r.cents)}</span>])} />
        </Panel>
      </div>
      <div className="ex-three">
        <Panel title="Top Sales by Booking Channel">{channels.length ? <HBars label="Sales by booking channel" color={GOLD} rows={channels} /> : <p className="ex-muted">No sales in this period.</p>}</Panel>
        <Panel title="Booking Channel Share"><Donut label="Booking channel share" slices={channels.map((c, i) => ({ name: c.name, value: c.cents, color: PALETTE[i % PALETTE.length] }))} center={String(sold.length)} /></Panel>
        <Panel title="Payment Methods Breakdown">
          {methods.length ? <GroupBars label="Money in and out by method" cats={methods} series={[{ name: 'Inflow', color: GREEN, values: methods.map(inflow) }, { name: 'Outflow', color: RED, values: methods.map(outflow) }]} /> : <p className="ex-muted">No payments or expenses in this period.</p>}
        </Panel>
      </div>
      <div className="ex-three">
        <Panel title="Top 10 Highest Expenses"><Table head={['#', 'Expense', 'Amount']} empty="No expenses" rows={[...exps].sort((a, b) => b.cents - a.cents).slice(0, 10).map((e, i) => [i + 1, <span key="d">{e.description || e.category}<small className="ex-sub">{e.category} · {e.date}</small></span>, <span key="a" className="red">{p2(e.cents)}</span>])} /></Panel>
        <Panel title="Top Booking Channels"><Table head={['Channel', 'Stays', 'Net Sales']} empty="No sales in this period." rows={channels.map((c) => [<b key="n">{c.name}</b>, sold.filter((r) => SOURCE[r.source] === c.name).length, <span key="s" className="gold">{p2(c.cents)}</span>])} /></Panel>
        <Panel title="Payment Methods Volume"><Table head={['Method', 'Inflow', 'Outflow']} empty="Nothing in this period." rows={methods.map((k) => [<b key="n">{k}</b>, <span key="i" className="green">{p2(inflow(k))}</span>, <span key="o" className="red">{p2(outflow(k))}</span>])} /></Panel>
      </div>
      <Panel wide title="Make the Numbers True" badge={<span className="ex-pill">{watch.length ? `${watch.length} to fix` : 'All tidy'}</span>}>
        {watch.length === 0 ? <p className="ex-muted">Nothing to fix. The books are tidy.</p> : <Table head={['What', 'Count', 'Fix it in']} empty="" rows={watch.map((w) => [<span key="l">{w.label}<small className="ex-sub">{w.hint}</small></span>, <b key="c" className="gold">{w.count}</b>, w.where])} />}
      </Panel>
      <details className="ex-how">
        <summary>How these figures are worked out</summary>
        <ul>
          <li><b>Net sales:</b> the price of every booking whose check-in is in the period. A booking with no price is left out and counted in the note; a hidden booking is left out.</li>
          <li><b>Operating expenses:</b> expenses by their date. <b>Net profit</b> is net sales minus expenses; <b>AR balance</b> is what guests still owe.</li>
          <li><b>Money collected:</b> payments by the date they were received, whatever the stay date. <b>Net cash</b> is collected minus spent.</li>
          <li><b>Occupancy:</b> room-nights occupied over room-nights open, from the first stay on record to today; a room and night listed by two sources counts once.</li>
          <li><b>Average daily rate:</b> net sales over the room-nights of the priced bookings. <b>Revenue per available room:</b> net sales over room-nights open.</li>
          <li><b>Per room:</b> a booking's price is shared equally between its rooms; an expense belongs to the room it was entered for. General spending is shown in the note.</li>
          <li><b>Rescheduled / moved:</b> stays staff moved to another room or whose dates they changed on the board. <b>Cancelled:</b> cancelled inquiries by check-in date.</li>
        </ul>
      </details>
    </div>
  )
}
