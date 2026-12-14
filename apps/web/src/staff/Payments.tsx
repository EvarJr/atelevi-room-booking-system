import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Plus, Trash2 } from 'lucide-react'
import { collectedOn, expectedDrawer, paidCents, PAY_LABEL, payState, type Payment, type PaymentBook, type PayState } from '@atelevi/domain/payments'
import { Button, Notice, toast } from '../ui'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { Card, Field } from '../admin/kit'
import { copyText } from '../guest/Sent'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const money = (cents: number) => '\u20B1' + (cents / 100).toLocaleString('en-PH', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })
const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
const pill: Record<PayState, string> = { unpaid: 'status status--lost', partial: 'status status--replied', paid: 'status status--booked', over: 'status status--new' }
const totalOf = (i: InquiryRow) => (i.total + (i.quote.extras?.total ?? 0)) * 100
const amountOf = (s: string) => { const n = Number(s.replace(/,/g, '')); return Number.isFinite(n) ? n : NaN }
const why = (e: unknown, f: string) => (e instanceof ApiError ? e.text : f)

/** The "Payment received" box on one inquiry. Any staff can add; only a super admin can remove. */
export function PaymentBox({ inquiry, isSuper, disabled }: { inquiry: InquiryRow; isSuper: boolean; disabled: boolean }) {
  const [list, setList] = useState<Payment[] | null>(null), [methods, setMethods] = useState<string[]>([]), [bad, setBad] = useState('')
  const [date, setDate] = useState(today()), [amount, setAmount] = useState(''), [method, setMethod] = useState('Cash'), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const total = totalOf(inquiry)
  useEffect(() => { staffApi.payments(inquiry.id).then((r) => { setList(r.payments); setMethods(r.methods) }).catch((e) => setBad(why(e, 'Could not load the payments.'))) }, [inquiry.id])
  if (inquiry.status !== 'Booked' && !(list && list.length)) return null
  const paid = (list ?? []).reduce((n, p) => n + p.cents, 0), state = payState(total, paid), balance = Math.max(0, total - paid)
  const add = async () => {
    const n = amountOf(amount); if (!(n > 0)) { setBad('Enter the amount received.'); return }
    setBusy(true); setBad('')
    try { const r = await staffApi.addPayment(inquiry.id, { date, amount: n, method, note: note.trim() }); setList(r.payments); setMethods(r.methods); setAmount(''); setNote(''); toast('Payment saved') }
    catch (e) { setBad(why(e, 'Could not save. Check your connection and try again.')) } finally { setBusy(false) }
  }
  const remove = async (p: Payment) => {
    try { const r = await staffApi.removePayment(inquiry.id, p.id); setList(r.payments); toast('Payment removed') } catch (e) { setBad(why(e, 'Could not remove it.')) }
  }
  return (
    <section className="pay-box" aria-label="Payment received">
      <header><h3>Payment received</h3><span className={pill[state]}>{PAY_LABEL[state]}</span></header>
      <div className="pay-sum"><span>Total <strong>{money(total)}</strong></span><span>Received <strong>{money(paid)}</strong></span><span>Balance <strong>{money(balance)}</strong></span></div>
      {(list ?? []).map((p) => (
        <div className="pay-row" key={p.id}><span>{day(p.date)} \u00B7 {p.method}{p.note && <small>{p.note}</small>}<small>by {p.by}</small></span><strong>{money(p.cents)}</strong>{isSuper && <button type="button" className="icon-btn" aria-label={`Remove payment of ${money(p.cents)}`} onClick={() => void remove(p)}><Trash2 size={15} /></button>}</div>
      ))}
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
      {!disabled && (
        <div className="pay-form">
          <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Amount"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder={balance ? String(balance / 100) : '0'} /></Field>
          <Field label="Paid by"><input list={`pm-${inquiry.id}`} value={method} maxLength={40} onChange={(e) => setMethod(e.target.value)} /><datalist id={`pm-${inquiry.id}`}>{methods.map((m) => <option key={m} value={m} />)}</datalist></Field>
          <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Deposit, balance, reference no." /></Field>
          <Button disabled={busy} onClick={() => void add()}><Plus size={15} /> Add payment</Button>
        </div>
      )}
    </section>
  )
}

/** Cashier: what came in each day, the drawer count, and saved Z-readings. Super admins only. */
export function StaffPayments() {
  const [book, setBook] = useState<PaymentBook | null>(null), [bad, setBad] = useState('')
  const [date, setDate] = useState(today()), [float, setFloat] = useState('0'), [counted, setCounted] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { staffApi.allPayments().then(setBook).catch((e) => setBad(why(e, 'Could not load the payments.'))) }, [])
  const items = book?.items ?? [], coll = useMemo(() => collectedOn(items, date), [items, date])
  const dayItems = items.filter((p) => p.date === date), sum = Object.values(coll).reduce((a, b) => a + b, 0)
  const expected = expectedDrawer(Math.round(amountOf(float || '0') * 100) || 0, coll)
  const save = async () => {
    const f = amountOf(float || '0'), c = amountOf(counted); if (!(f >= 0) || !(c >= 0)) { setBad('Enter the opening float and the cash counted.'); return }
    setBusy(true); setBad('')
    try { setBook(await staffApi.addZReading({ date, float: f, counted: c, note: note.trim() })); setCounted(''); setNote(''); toast('Z-reading saved') } catch (e) { setBad(why(e, 'Could not save the Z-reading.')) } finally { setBusy(false) }
  }
  return (
    <div className="pay-page">
      <h1 className="page-title">Cashier</h1>
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
      <Card title="Collected today" sub="Everything recorded on the Payment received boxes for the day you pick.">
        <Field label="Day"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="pay-sum"><span>Total collected <strong>{money(sum)}</strong></span>{Object.entries(coll).map(([m, c]) => <span key={m}>{m} <strong>{money(c)}</strong></span>)}</div>
        {dayItems.length === 0 ? <p className="row-sub">Nothing recorded on this day.</p> : dayItems.map((p) => <div className="pay-row" key={p.id}><span>{p.ref} \u00B7 {p.method}<small>by {p.by}{p.note ? ` \u00B7 ${p.note}` : ''}</small></span><strong>{money(p.cents)}</strong></div>)}
      </Card>
      <Card title="Z-reading" sub="Count the cash drawer at the end of the day. Expected is the opening float plus cash collected.">
        <div className="pay-form">
          <Field label="Opening float"><input inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="Cash counted"><input inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button disabled={busy} onClick={() => void save()}>Save Z-reading</Button>
        </div>
        <p className="row-sub">Expected in the drawer: <strong>{money(expected)}</strong></p>
        {(book?.z ?? []).slice(0, 30).map((z) => <div className="pay-row" key={z.id}><span>{day(z.date)}<small>Expected {money(z.expected)} \u00B7 counted {money(z.counted)} \u00B7 by {z.by}{z.note ? ` \u00B7 ${z.note}` : ''}</small></span><strong>{z.diff === 0 ? 'Balanced' : z.diff > 0 ? `Over ${money(z.diff)}` : `Short ${money(-z.diff)}`}</strong></div>)}
      </Card>
    </div>
  )
}

/** Balances: every booking, who booked it, what was received, and whether someone has checked the money. Super admins only. */
type Filter = 'all' | 'owing' | 'late' | 'soon' | 'unverified' | 'over'
export function StaffBalances() {
  const [rows, setRows] = useState<InquiryRow[] | null>(null), [book, setBook] = useState<PaymentBook | null>(null), [bad, setBad] = useState('')
  const [filter, setFilter] = useState<Filter>('all'), [q, setQ] = useState(''), [month, setMonth] = useState(''), [open, setOpen] = useState(''), [busy, setBusy] = useState('')
  useEffect(() => {
    void (async () => {
      try {
        const all: InquiryRow[] = []; let before: number | undefined
        for (let k = 0; k < 100; k++) { const r = await staffApi.inquiries({ status: 'Booked', before }); all.push(...r.inquiries); if (r.next == null) break; before = r.next }
        setRows(all); setBook(await staffApi.allPayments())
      } catch (e) { setBad(why(e, 'Could not load the balances.')) }
    })()
  }, [])
  const t0 = today(), soon = new Date(Date.parse(t0 + 'T00:00:00Z') + 3 * 86_400_000).toISOString().slice(0, 10)
  const all = useMemo(() => (rows ?? []).map((i) => {
    const t = totalOf(i), items = (book?.items ?? []).filter((p) => p.inquiryId === i.id), p = items.reduce((n, x) => n + x.cents, 0)
    return { i, t, p, s: payState(t, p), items, v: book?.verified[i.id], guest: (i.contact?.name || i.messengerName || '').trim(), staff: i.bookedByName || 'Not tagged to anyone' }
  }).sort((a, b) => (a.i.checkIn < b.i.checkIn ? 1 : -1)), [rows, book])
  const owes = (r: (typeof all)[number]) => r.s === 'unpaid' || r.s === 'partial'
  const test: Record<Filter, (r: (typeof all)[number]) => boolean> = {
    all: () => true, owing: owes, late: (r) => owes(r) && r.i.checkIn <= t0, soon: (r) => owes(r) && r.i.checkIn > t0 && r.i.checkIn <= soon,
    unverified: (r) => !r.v && r.p > 0, over: (r) => r.s === 'over',
  }
  const months = [...new Set(all.map((r) => r.i.checkIn.slice(0, 7)))].sort().reverse()
  const needle = q.trim().toLowerCase()
  const list = all.filter((r) => test[filter](r) && (!month || r.i.checkIn.startsWith(month)) && (!needle || `${r.i.refCode} ${r.guest} ${r.staff}`.toLowerCase().includes(needle)))
  const sum = (a: typeof all) => ({ n: a.length, t: a.reduce((n, r) => n + r.t, 0), p: a.reduce((n, r) => n + r.p, 0) })
  const tot = sum(all), shown = sum(list), count = (f: Filter) => all.filter(test[f]).length
  const byStaff = [...new Set(all.map((r) => r.staff))].map((name) => ({ name, ...sum(all.filter((r) => r.staff === name)) })).sort((a, b) => b.t - a.t)
  const tiles: [Filter, string, string][] = [['late', 'Stayed, still owing', 'late'], ['soon', 'Arriving in 3 days, owing', 'soon'], ['unverified', 'Money received, not verified', 'unverified'], ['over', 'Paid more than the total', 'over']]
  const verify = async (id: string, on: boolean) => { setBusy(id); try { setBook(await staffApi.verifyPayments(id, on)); toast(on ? 'Marked verified' : 'Verification removed') } catch (e) { toast(why(e, 'Could not save')) } finally { setBusy('') } }
  const statement = (r: (typeof all)[number]) => {
    const text = [`Statement of account \u00B7 ${r.i.refCode}${r.guest ? ` \u00B7 ${r.guest}` : ''}`, `Stay: ${day(r.i.checkIn)} to ${day(r.i.checkOut)}`, `Total: ${money(r.t)}`, ...r.items.map((p) => `Paid ${day(p.date)} (${p.method}): ${money(p.cents)}`), `Balance: ${money(Math.max(0, r.t - r.p))}`].join('\n')
    void copyText(text).then(() => toast('Statement copied'))
  }
  return (
    <div className="pay-page">
      <h1 className="page-title">Balances</h1>
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
      {rows === null && !bad && <p className="muted-note" aria-busy="true">Loading\u2026</p>}
      {rows !== null && (<>
        <div className="stats-grid">
          <article className="stat-card"><span>Bookings</span><strong>{tot.n}</strong><small>All booked inquiries</small></article>
          <article className="stat-card"><span>Total sold</span><strong>{money(tot.t)}</strong><small>What was quoted</small></article>
          <article className="stat-card"><span>Received</span><strong>{money(tot.p)}</strong><small>{tot.t ? Math.round((tot.p / tot.t) * 100) : 0}% of what was sold</small></article>
          <article className="stat-card"><span>Still owed</span><strong style={{ color: tot.t > tot.p ? 'var(--danger)' : undefined }}>{money(Math.max(0, tot.t - tot.p))}</strong><small>{all.filter((r) => r.v).length} of {all.length} verified</small></article>
        </div>
        <Card title="Needs your attention" sub="Tap one to see just those bookings.">
          <div className="attention">{tiles.map(([f, l]) => <button key={f} type="button" className={`attention__tile ${count(f) ? '' : 'is-ok'} ${filter === f ? 'on' : ''}`} onClick={() => setFilter(filter === f ? 'all' : f)}><strong>{count(f)}</strong><span>{l}</span></button>)}</div>
        </Card>
        <Card title="Who booked" sub="Bookings by the staff member handling them. Use it to check each person's collections.">
          {byStaff.map((s) => <div className="pay-row" key={s.name}><span>{s.name}<small>{s.n} booking{s.n === 1 ? '' : 's'} \u00B7 sold {money(s.t)} \u00B7 received {money(s.p)}</small></span><strong>{money(Math.max(0, s.t - s.p))} owed</strong></div>)}
        </Card>
        <Card title="Every booking" sub="Newest stay first. Verify a booking once you have checked its payments against the cash, GCash or bank record.">
          <div className="pay-form">
            <Field label="Search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Guest, reference or staff" /></Field>
            <Field label="Check-in month"><select value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All months</option>{months.map((m) => <option key={m} value={m}>{new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</option>)}</select></Field>
            <Field label="Show"><select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">All bookings</option><option value="owing">Owing</option><option value="late">Stayed, still owing</option><option value="soon">Arriving in 3 days, owing</option><option value="unverified">Not verified</option><option value="over">Overpaid</option></select></Field>
          </div>
          <div className="pay-sum"><span>Showing <strong>{shown.n}</strong></span><span>Sold <strong>{money(shown.t)}</strong></span><span>Received <strong>{money(shown.p)}</strong></span><span>Owed <strong>{money(Math.max(0, shown.t - shown.p))}</strong></span></div>
          {list.map((r) => (
            <div className="bal-item" key={r.i.id}>
              <div className="pay-row">
                <button type="button" className="bal-main" aria-expanded={open === r.i.id} onClick={() => setOpen(open === r.i.id ? '' : r.i.id)}>
                  <strong>{r.guest || 'No name noted'}</strong><small>{r.i.refCode} \u00B7 {day(r.i.checkIn)} to {day(r.i.checkOut)} \u00B7 booked by {r.staff}</small>
                  <small>Total {money(r.t)} \u00B7 received {money(r.p)}{r.items.length ? ` \u00B7 last ${day(r.items[r.items.length - 1].date)}` : ''}</small>
                </button>
                <strong>{money(Math.max(0, r.t - r.p))}</strong><span className={pill[r.s]}>{PAY_LABEL[r.s]}</span>
              </div>
              <div className="bal-foot">
                {r.v ? <span className="bal-ok"><Check size={14} /> Verified by {r.v.by}, {day(new Date(r.v.at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }))}</span> : <span className="muted-note">{r.p > 0 ? 'Not verified yet' : 'No payment recorded'}</span>}
                <Button variant="secondary" disabled={busy === r.i.id || (!r.v && r.p === 0)} onClick={() => void verify(r.i.id, !r.v)}>{r.v ? 'Remove verification' : 'Mark verified'}</Button>
                <button type="button" className="icon-btn" aria-label={`Copy statement for ${r.i.refCode}`} onClick={() => statement(r)}><Copy size={15} /></button>
              </div>
              {open === r.i.id && <div className="bal-detail">{r.items.length === 0 ? <p className="muted-note">No payments recorded for this booking.</p> : r.items.map((p) => <div className="pay-row" key={p.id}><span>{day(p.date)} \u00B7 {p.method}<small>recorded by {p.by}{p.note ? ` \u00B7 ${p.note}` : ''}</small></span><strong>{money(p.cents)}</strong></div>)}</div>}
            </div>
          ))}
          {list.length === 0 && <p className="row-sub">Nothing matches.</p>}
        </Card>
      </>)}
    </div>
  )
}
