import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, RefreshCw } from 'lucide-react'
import { change, metrics, periodOf, watchlist, type Inputs, type PeriodId } from '@atelevi/domain/dashboard'
import { health, monthly, monthSpan, totalsBy, VERDICT_TEXT } from '@atelevi/domain/finance'
import { paidCents } from '@atelevi/domain/payments'
import { Button, Notice } from '../ui'
import { ApiError, staffApi } from '../lib/staffApi'
import { Card } from '../admin/kit'
import { Climb, InOut, money, Rank } from './Business'

const PERIODS: [PeriodId, string][] = [['month', 'This month'], ['last', 'Last month'], ['d30', 'Last 30 days'], ['year', 'This year'], ['all', 'All time']]
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })
const SOURCE = { site: 'Site', sheet: 'Sheet 1', grid: 'Sheet 2', board: 'Board', manual: 'Typed in' } as const

function Kpi({ label, value, now, before, good = 'up', note }: { label: string; value: string; now?: number; before?: number; good?: 'up' | 'down'; note?: string }) {
  const d = now != null && before != null ? change(now, before) : null, up = d != null && d > 0, bad = d != null && d !== 0 && (up ? good === 'down' : good === 'up')
  return (
    <article className="stat-card kpi">
      <span>{label}</span><strong>{value}</strong>
      {d != null && d !== 0 ? <small className={`kpi-d ${bad ? 'is-bad' : 'is-good'}`}>{up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />} {Math.abs(d)}% vs before</small> : <small>{note ?? 'Nothing to compare yet'}</small>}
    </article>
  )
}

/** The owner's view: every figure comes from the books (bookings with prices, payments, expenses, the calendar) and says how it is worked out. Super admins only. */
export function StaffDashboard() {
  const [data, setData] = useState<{ inp: Inputs & { verified: Record<string, unknown>; zDates: string[] }; capital: number; since: string; at: number } | null>(null), [bad, setBad] = useState(''), [period, setPeriod] = useState<PeriodId>('month'), [busy, setBusy] = useState(false)
  const load = async () => {
    setBusy(true)
    try {
      const [b, f, c] = await Promise.all([staffApi.bookings(), staffApi.finance(), staffApi.roomCalendar()])
      setData({ inp: { rows: b.rows, payments: f.payments.items, expenses: f.expenses.items, stays: c.stays, roomCount: c.rooms.length, today: today(), verified: b.book.verified, zDates: f.payments.z.map((z) => z.date) }, capital: f.capital.cents, since: f.capital.since, at: Date.now() }); setBad('')
    } catch (e) { setBad(e instanceof ApiError ? e.text : 'Could not load the dashboard. Check your connection.') } finally { setBusy(false) }
  }
  useEffect(() => { void load() }, [])
  const inp = data?.inp, t = today(), p = useMemo(() => periodOf(period, t), [period, t])
  const m = useMemo(() => (inp ? metrics(inp, p.from, p.to) : null), [inp, p])
  const prev = useMemo(() => (inp && p.prev ? metrics(inp, p.prev.from, p.prev.to) : null), [inp, p])
  const now = useMemo(() => (inp ? metrics(inp, t, addDays(t, 1)) : null), [inp, t])
  const rows = useMemo(() => (inp ? monthly(inp.payments, inp.expenses, monthSpan(inp.payments, inp.expenses, data?.since ?? '', t.slice(0, 7), 12)).slice(-12) : []), [inp, data, t])
  if (bad && !data) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!data || !inp || !m) return <p className="muted-note" aria-busy="true">Loading…</p>
  const live = inp.rows.filter((r) => !r.hidden)
  const owed = live.reduce((n, r) => (r.totalCents == null ? n : n + Math.max(0, r.totalCents - paidCents(inp.payments, r.id))), 0)
  const h = health(monthly(inp.payments, inp.expenses, monthSpan(inp.payments, inp.expenses, data.since, t.slice(0, 7), 1)), data.capital)
  const inP = (d: string) => d >= p.from && d < p.to
  const bySource = totalsBy(live.filter((r) => r.totalCents != null && inP(r.from)), (r) => SOURCE[r.source], (r) => r.totalCents ?? 0)
  const bySpend = totalsBy(inp.expenses.filter((e) => inP(e.date)), (e) => e.category, (e) => e.cents), byMethod = totalsBy(inp.payments.filter((x) => inP(x.date)), (x) => x.method, (x) => x.cents)
  const arriving = inp.stays.filter((s) => s.from === t).length, leaving = inp.stays.filter((s) => s.to === t).length
  const inHouse = new Set(inp.stays.filter((s) => s.from <= t && t < s.to).map((s) => s.roomId)).size
  const soon = live.filter((r) => r.from >= t && r.from <= addDays(t, 7)).sort((a, b) => (a.from < b.from ? -1 : 1))
  const watch = watchlist(inp).filter((w) => w.count > 0)
  return (
    <div className="fin dash">
      <div className="cal-bar">
        <div className="chip-filters" role="group" aria-label="Period">{PERIODS.map(([id, l]) => <button key={id} type="button" className={period === id ? 'active' : ''} aria-pressed={period === id} onClick={() => setPeriod(id)}>{l}</button>)}</div>
        <Button variant="secondary" disabled={busy} onClick={() => void load()}><RefreshCw size={14} /> {busy ? 'Refreshing…' : 'Refresh'}</Button>
      </div>
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
      <Notice tone={h.verdict === 'negative' ? 'danger' : h.verdict === 'recovered' ? 'success' : 'info'} title={VERDICT_TEXT[h.verdict]}>
        {data.capital > 0 ? `Net since the books began: ${money(h.net)}. Capital ${money(data.capital)}, ${h.recoveredPct}% paid back.` : `Net since the books began: ${money(h.net)}. Set the starting capital on the Reports tab to track how much is paid back.`}
      </Notice>
      <div className="stats-grid kpis">
        <Kpi label="Sales booked" value={money(m.sales)} now={m.sales} before={prev?.sales} note={m.unpriced ? `${m.unpriced} booking${m.unpriced === 1 ? '' : 's'} not priced` : `${m.bookings} booking${m.bookings === 1 ? '' : 's'}`} />
        <Kpi label="Money collected" value={money(m.collected)} now={m.collected} before={prev?.collected} />
        <Kpi label="Money spent" value={money(m.spent)} now={m.spent} before={prev?.spent} good="down" />
        <Kpi label="Net cash" value={money(m.net)} now={m.net} before={prev?.net} note="Collected minus spent" />
        <Kpi label="Occupancy" value={m.occupancy == null ? '–' : `${m.occupancy}%`} now={m.occupancy ?? undefined} before={prev?.occupancy ?? undefined} note="Nights sold over nights open, to today" />
        <Kpi label="Average daily rate" value={m.adr == null ? '–' : money(m.adr)} now={m.adr ?? undefined} before={prev?.adr ?? undefined} note="Sales per room-night" />
        <Kpi label="Revenue per available room" value={m.revpar == null ? '–' : money(m.revpar)} now={m.revpar ?? undefined} before={prev?.revpar ?? undefined} note="Sales per room-night open" />
        <article className="stat-card kpi"><span>Still owed by guests</span><strong style={{ color: owed ? 'var(--danger)' : undefined }}>{money(owed)}</strong><small>All priced bookings, all time</small></article>
      </div>
      <Card title="Today" sub={day(t)}>
        <div className="cal-counts dash-today">
          <span><strong>{arriving}</strong> arriving</span><span><strong>{leaving}</strong> leaving</span><span><strong>{inHouse}</strong> rooms in use</span><span><strong>{Math.max(0, inp.roomCount - inHouse)}</strong> rooms free</span>
          <span><strong>{money(now?.collected ?? 0)}</strong> collected</span><span><strong>{money(now?.spent ?? 0)}</strong> spent</span>
        </div>
      </Card>
      <div className="dash-grid dash-grid--even">
        <Card className="chart-card" title="Money in and out" sub="Last 12 months. Green is collected, red is spent."><InOut rows={rows} /></Card>
        <Card className="chart-card" title="Climbing to the capital" sub="Running net since the books began."><Climb rows={monthly(inp.payments, inp.expenses, monthSpan(inp.payments, inp.expenses, data.since, t.slice(0, 7)))} capital={data.capital} /></Card>
      </div>
      <div className="dash-grid dash-grid--even">
        <Card title="Sales by source" sub={p.label}><Rank rows={bySource} /></Card>
        <Card title="Where the money goes" sub={p.label}><Rank rows={bySpend} /></Card>
      </div>
      <div className="dash-grid dash-grid--even">
        <Card title="How guests pay" sub={p.label}><Rank rows={byMethod} /></Card>
        <Card title="Coming in the next 7 days" sub="Check-ins, with what each guest still owes">
          {soon.length === 0 ? <p className="muted-note">No check-ins in the next 7 days.</p> : soon.map((r) => { const owe = r.totalCents == null ? null : Math.max(0, r.totalCents - paidCents(inp.payments, r.id)); return <div className="pay-row" key={r.id}><span>{r.guest || 'No name noted'}<small>{day(r.from)} · {r.rooms.join(', ')}</small></span><strong>{owe == null ? 'No price' : owe ? `${money(owe)} owed` : 'Paid'}</strong></div> })}
        </Card>
      </div>
      <Card title="Make the numbers true" sub="Each item here makes a figure above wrong or hard to trust. Fix it where it says.">
        {watch.length === 0 ? <p className="muted-note">Nothing to fix. The books are tidy.</p> : watch.map((w) => <div className="pay-row" key={w.id}><span>{w.label}<small>{w.hint} Fix it in {w.where}.</small></span><strong>{w.count}</strong></div>)}
      </Card>
      <details className="dash-how">
        <summary>How these figures are worked out</summary>
        <ul>
          <li><strong>Sales booked:</strong> the price of every booking whose check-in falls in the period. Bookings with no price are left out and counted in the note. Hidden bookings are left out.</li>
          <li><strong>Money collected:</strong> payments recorded by their payment date, whatever the stay date.</li>
          <li><strong>Money spent:</strong> expenses by their date. Net cash is collected minus spent.</li>
          <li><strong>Occupancy:</strong> room-nights occupied over room-nights open, from the first day any stay is on record to today. A room and night listed by two sources counts once.</li>
          <li><strong>Average daily rate:</strong> sales divided by the room-nights of the priced bookings. <strong>Revenue per available room:</strong> sales divided by room-nights open.</li>
          <li><strong>Still owed:</strong> price minus payments on every priced booking, never below zero.</li>
          <li><strong>The percent next to a figure</strong> compares with the period before it of the same length.</li>
        </ul>
      </details>
      <p className="muted-note">Updated {new Date(data.at).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}. Tap Refresh to read the books again.</p>
    </div>
  )
}
