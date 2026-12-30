import { addDays } from '@atelevi/domain/dates'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Ban, Banknote, BedDouble, CalendarClock, Gauge, HandCoins, PiggyBank, Receipt, RefreshCw, Repeat, Tag, TrendingUp, Wallet } from 'lucide-react'
import { metrics, periodOf, watchlist, type Inputs, type PeriodId } from '@atelevi/domain/dashboard'
import { paidCents } from '@atelevi/domain/payments'
import { ApiError, staffApi } from '../lib/staffApi'
import { health, monthly, monthSpan, VERDICT_TEXT } from '@atelevi/domain/finance'
import { Notice } from '../ui'
import { roomAlerts } from './roomCheckAlerts'
import { CORAL, Donut, GroupBars, HBars, OCEAN, PALETTE, PALM, SUN, short } from './ExecCharts'

const p2 = (c: number) => (c < 0 ? '−' : '') + '₱' + (Math.abs(c) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const SOURCE = { site: 'Site (Messenger / WhatsApp)', sheet: 'Sheet 1', grid: 'Sheet 2', board: 'Staff board', manual: 'Typed in' } as const
const PERIODS: [PeriodId | 'custom', string][] = [['today', 'Today'], ['yesterday', 'Yesterday'], ['d7', 'Last 7 Days'], ['d30', 'Last 30 Days'], ['all', 'All Time'], ['custom', 'Custom Date']]
type Slice = { name: string; cents: number }
const rank = <T,>(items: T[], key: (t: T) => string, cents: (t: T) => number): Slice[] => { const m = new Map<string, number>(); for (const i of items) m.set(key(i) || 'Other', (m.get(key(i) || 'Other') ?? 0) + cents(i)); return [...m].map(([name, c]) => ({ name, cents: c })).sort((a, b) => b.cents - a.cents) }

function Tile({ label, value, sub, tone, icon }: { label: string; value: string; sub: string; tone: 'ocean' | 'coral' | 'palm' | 'sun' | 'lagoon' | 'sand'; icon: ReactNode }) {
  return <article className={`ex-tile ex-tile--${tone}`}><i aria-hidden>{icon}</i><span>{label}</span><strong>{value}</strong><small>{sub}</small></article>
}
const Panel = ({ title, badge, children, wide }: { title: string; badge?: ReactNode; children: ReactNode; wide?: boolean }) => <section className={`ex-panel ${wide ? 'ex-panel--wide' : ''}`}><header><h2>{title}</h2>{badge}</header>{children}</section>
const Table = ({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) => (
  <div className="ex-tablewrap"><table className="ex-table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>) : <tr><td colSpan={head.length} className="ex-empty">{empty}</td></tr>}</tbody></table></div>
)

/** The owner's executive view. Every figure comes from the books (priced bookings, payments, expenses, the calendar) and the page says how each is worked out. Super admins only. */
export function StaffDashboard() {
  const [data, setData] = useState<{ inp: Inputs & { verified: Record<string, unknown>; zDates: string[] }; rooms: { id: string; name: string }[]; capital: number; since: string; who: Map<string, { who: string; to: string }>; cancelled: { from: string; to: string; cents: number }[]; moved: number; redated: number; at: number } | null>(null)
  const [bad, setBad] = useState(''), [busy, setBusy] = useState(false), [pid, setPid] = useState<PeriodId | 'custom'>('all'), [cFrom, setCFrom] = useState(addDays(today(), -6)), [cTo, setCTo] = useState(today()), [clock, setClock] = useState(Date.now())
  const load = async () => {
    setBusy(true)
    try {
      const [b, f, c] = await Promise.all([staffApi.bookings(), staffApi.finance(), staffApi.roomCalendar()])
      setData({ inp: { rows: b.rows, payments: f.payments.items, expenses: f.expenses.items, stays: c.stays, roomCount: c.rooms.length, today: today(), verified: b.book.verified, zDates: f.payments.z.map((z) => z.date) }, rooms: c.rooms, capital: f.capital.cents, since: f.capital.since, who: new Map(c.stays.filter((s) => s.from <= today() && today() < s.to).map((s) => [s.roomId, { who: s.who, to: s.to }])), cancelled: b.cancelled, moved: b.moved, redated: b.redated, at: Date.now() }); setBad('')
    } catch (e) { setBad(e instanceof ApiError ? e.text : 'Could not load the dashboard. Check your connection.') } finally { setBusy(false) }
  }
  useEffect(() => { void load(); const t = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t) }, [])
  const rc = roomAlerts.use()
  const [sec, setSec] = useState<{ status: string; summary: string } | null>(null)
  useEffect(() => { staffApi.security(1).then((x) => setSec(x.report)).catch(() => undefined) }, [])   // the owners hear about a push here, not only on the Security page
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

  const h = health(monthly(inp.payments, inp.expenses, monthSpan(inp.payments, inp.expenses, data.since, t.slice(0, 7), 1)), data.capital)
  const nice = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
  return (
    <div className="exec">
      {rc && rc.total > 0 && <Notice tone="warning" title={`${rc.total} ${rc.total === 1 ? 'room does' : 'rooms do'} not match the system`}> The front desk's manual record and the system record differ ({rc.days.slice(0, 3).map((d) => `${d.day}: ${d.mismatches.map((m) => m.room).join(', ')}`).join('; ')}). Correct one of them. <a href="#/staff/roomcheck">Open Room check</a></Notice>}
      {sec && sec.status !== 'quiet' && <Notice tone={sec.status === 'pressure' ? 'danger' : 'warning'} title={sec.status === 'pressure' ? 'The site is under pressure' : 'The site is busier than usual'}> {sec.summary} <a href="#/staff/security">Open Security</a></Notice>}
      <section className="ex-hero" aria-label="Business at a glance">
        <div className="ex-hero__top">
          <div><h1>Business at a glance</h1><p className="ex-hero__date">{new Date(clock).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })} · {stamp(clock)}</p></div>
          <span className="ex-sync">Synced {stamp(data.at)}<button type="button" disabled={busy} onClick={() => void load()}><RefreshCw size={13} /> {busy ? 'Syncing…' : 'Refresh'}</button></span>
        </div>
        <div className="ex-hero__main">
          <div className="ex-big"><small>Net profit · {range.label}</small><strong>{p2(net)}</strong><span>Sales {p2(m.sales)} − spent {p2(m.spent)}</span></div>
          <div className="ex-trio"><div><small>Collected</small><strong>{p2(m.collected)}</strong></div><div><small>Still owed</small><strong>{p2(owed)}</strong></div><div><small>Occupancy</small><strong>{m.occupancy == null ? '–' : `${m.occupancy}%`}</strong></div></div>
        </div>
        <div className="ex-verdict"><span><b>{VERDICT_TEXT[h.verdict]}.</b>{data.capital > 0 ? ` Net since the books began ${p2(h.net)}; ${h.recoveredPct}% of the ${p2(data.capital)} capital is paid back.` : ` Set the starting capital on the Reports tab to follow the climb back to it.`}</span>{data.capital > 0 && <div className="ex-bar" role="progressbar" aria-valuenow={h.recoveredPct} aria-valuemin={0} aria-valuemax={100} aria-label="Capital paid back"><i style={{ width: `${h.recoveredPct}%` }} /></div>}</div>
      </section>
      <div className="ex-filter" role="group" aria-label="Period">
        {PERIODS.map(([id, l]) => <button key={id} type="button" className={pid === id ? 'on' : ''} aria-pressed={pid === id} onClick={() => setPid(id)}>{l}</button>)}
        {pid === 'custom' && <span className="ex-custom"><input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} aria-label="From date" /> to <input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} aria-label="To date" /></span>}
        <b>Showing: {range.label}</b>
      </div>
      {bad && <p className="ex-err">{bad}</p>}
      <div className="ex-tiles">
        <Tile tone="ocean" icon={<TrendingUp size={20} />} label="Net sales" value={p2(m.sales)} sub={`${sold.length} booked ${sold.length === 1 ? 'stay' : 'stays'}${m.unpriced ? ` · ${m.unpriced} not priced` : ''}`} />
        <Tile tone="coral" icon={<Receipt size={20} />} label="Operating expenses" value={p2(m.spent)} sub={`${exps.length} ${exps.length === 1 ? 'entry' : 'entries'}`} />
        <Tile tone="palm" icon={<PiggyBank size={20} />} label="Net profit" value={p2(net)} sub={`AR balance ${p2(owed)}`} />
        <Tile tone="lagoon" icon={<Wallet size={20} />} label="Money collected" value={p2(m.collected)} sub={`${pays.length} ${pays.length === 1 ? 'payment' : 'payments'} · net cash ${p2(m.net)}`} />
        <Tile tone="palm" icon={<BedDouble size={20} />} label="Rooms free today" value={`${free} / ${data.rooms.length}`} sub={`${data.rooms.length - free} occupied`} />
        <Tile tone="ocean" icon={<CalendarClock size={20} />} label="Upcoming bookings" value={String(upcoming)} sub="Future check-ins" />
        <Tile tone="sun" icon={<Repeat size={20} />} label="Rescheduled / moved" value={String(data.moved + data.redated)} sub="Room or date changes on the board" />
        <Tile tone="sand" icon={<Ban size={20} />} label="Cancelled bookings" value={String(cancelled)} sub="Cancelled reservations" />
        <Tile tone="sun" icon={<Gauge size={20} />} label="Occupancy" value={m.occupancy == null ? '–' : `${m.occupancy}%`} sub="Nights sold over nights open, to today" />
        <Tile tone="sun" icon={<Tag size={20} />} label="Average daily rate" value={m.adr == null ? '–' : p2(m.adr)} sub="Sales per room-night sold" />
        <Tile tone="sun" icon={<Banknote size={20} />} label="Revenue per available room" value={m.revpar == null ? '–' : p2(m.revpar)} sub="Sales per room-night open" />
        <Tile tone="coral" icon={<HandCoins size={20} />} label="Still owed by guests" value={p2(owed)} sub="All priced bookings, all time" />
      </div>
      <Panel wide title="Yearly performance" badge={best && best.n > 0 ? <span className="ex-pill ex-pill--sun">Best year: {best.y} · {p2(best.n)} profit</span> : undefined}>
        <div className="ex-split">
          {yearly.length ? <GroupBars label="Sales, expenses and net profit by year" cats={yearly.map((y) => y.y)} series={[{ name: 'Sales', color: OCEAN, values: yearly.map((y) => y.s) }, { name: 'Expenses', color: CORAL, values: yearly.map((y) => y.x) }, { name: 'Net profit', color: PALM, values: yearly.map((y) => y.n) }]} /> : <p className="ex-muted">Nothing recorded yet.</p>}
          <Table head={['Year', 'Bookings', 'Net sales', 'Expenses', 'Net profit']} empty="Nothing recorded yet." rows={yearly.map((y) => [<b key="y">{y.y}</b>, y.bookings, <span key="s">{p2(y.s)}</span>, <span key="x" className="red">{p2(y.x)}</span>, <span key="n" className="green">{p2(y.n)}</span>])} />
        </div>
      </Panel>
      <div className="ex-two">
        <Panel title="Sales, expenses and profit per room" badge={generalSpend ? <span className="ex-pill">General spending not shown: {p2(generalSpend)}</span> : undefined}>
          {roomNames.length ? <GroupBars label="Sales, expenses and profit per room" cats={roomNames} series={[{ name: 'Sales', color: OCEAN, values: roomNames.map((n) => Math.round(roomSales.get(n) ?? 0)) }, { name: 'Expenses', color: CORAL, values: roomNames.map((n) => roomSpend.get(n) ?? 0) }, { name: 'Profit', color: PALM, values: roomNames.map((n) => Math.round((roomSales.get(n) ?? 0) - (roomSpend.get(n) ?? 0))) }]} /> : <p className="ex-muted">No room sales in this period.</p>}
        </Panel>
        <Panel title="Rooms tonight" badge={<span className="ex-pill ex-pill--ok">{data.rooms.length - free} occupied · {free} free</span>}>
          <div className="ex-meter" aria-hidden><i style={{ width: `${data.rooms.length ? ((data.rooms.length - free) / data.rooms.length) * 100 : 0}%` }} /></div>
          <div className="ex-rooms">{data.rooms.map((r) => { const s = status(r.id), w = data.who.get(r.id); return <div key={r.id} className={`ex-room s-${s.split(' ')[0].toLowerCase()}`}><b>{r.name}</b><em>{s}</em>{w && <small>{w.who || 'Booked'} · until {nice(w.to)}</small>}</div> })}</div>
        </Panel>
      </div>
      <div className="ex-two">
        <Panel title="Collections by staff member">
          <Donut label="Collections by staff member" slices={staffRank.map((s, i) => ({ name: s.name, value: s.cents, color: PALETTE[i % PALETTE.length] }))} center={short(m.collected)} />
          <Table head={['Staff', 'Payments', 'Collected', 'Share']} empty="No payments in this period." rows={staffRank.map((s) => [<b key="n">{s.name}</b>, pays.filter((x) => x.by === s.name).length, <span key="t">{p2(s.cents)}</span>, <span key="p" className="ex-share">{m.collected ? ((s.cents / m.collected) * 100).toFixed(1) : '0.0'}%</span>])} />
        </Panel>
        <Panel title="Best-selling rooms">
          {topRooms.length ? <HBars label="Sales by room" rows={topRooms.slice(0, 8)} /> : <p className="ex-muted">No room sales in this period.</p>}
          <Table head={['Rank', 'Room', 'Stays', 'Net sales']} empty="No room sales in this period." rows={topRooms.slice(0, 8).map((r, i) => [`#${i + 1}`, <b key="n">{r.name}</b>, roomStays.get(r.name) ?? 0, <span key="s" className="green">{p2(r.cents)}</span>])} />
        </Panel>
      </div>
      <div className="ex-three">
        <Panel title="Sales by booking channel">{channels.length ? <HBars label="Sales by booking channel" color={SUN} rows={channels} /> : <p className="ex-muted">No sales in this period.</p>}</Panel>
        <Panel title="Channel share"><Donut label="Booking channel share" slices={channels.map((c, i) => ({ name: c.name, value: c.cents, color: PALETTE[i % PALETTE.length] }))} center={String(sold.length)} /></Panel>
        <Panel title="Payment methods">
          {methods.length ? <GroupBars label="Money in and out by method" cats={methods} series={[{ name: 'In', color: PALM, values: methods.map(inflow) }, { name: 'Out', color: CORAL, values: methods.map(outflow) }]} /> : <p className="ex-muted">No payments or expenses in this period.</p>}
        </Panel>
      </div>
      <div className="ex-three">
        <Panel title="Ten biggest expenses"><Table head={['#', 'Expense', 'Amount']} empty="No expenses" rows={[...exps].sort((a, b) => b.cents - a.cents).slice(0, 10).map((e, i) => [i + 1, <span key="d">{e.description || e.category}<small className="ex-sub">{e.category} · {e.date}</small></span>, <span key="a" className="red">{p2(e.cents)}</span>])} /></Panel>
        <Panel title="Booking channels"><Table head={['Channel', 'Stays', 'Net sales']} empty="No sales in this period." rows={channels.map((c) => [<b key="n">{c.name}</b>, sold.filter((r) => SOURCE[r.source] === c.name).length, <span key="s">{p2(c.cents)}</span>])} /></Panel>
        <Panel title="Payment volume"><Table head={['Method', 'In', 'Out']} empty="Nothing in this period." rows={methods.map((k) => [<b key="n">{k}</b>, <span key="i" className="green">{p2(inflow(k))}</span>, <span key="o" className="red">{p2(outflow(k))}</span>])} /></Panel>
      </div>
      <Panel wide title="Make the numbers true" badge={<span className={`ex-pill ${watch.length ? 'ex-pill--sun' : 'ex-pill--ok'}`}>{watch.length ? `${watch.length} to fix` : 'All tidy'}</span>}>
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
