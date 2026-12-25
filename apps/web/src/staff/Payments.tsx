import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Plus, Trash2 } from 'lucide-react'
import { collectedOn, expectedDrawer, paidCents, PAY_LABEL, payState, type Payment, type PaymentBook, type PayState } from '@atelevi/domain/payments'
import { Button, Notice, toast } from '../ui'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import type { BookingRow } from '@atelevi/domain/ledger'
import { Card, Field } from '../admin/kit'
import { useAccess } from './access'
import { copyText } from '../guest/Sent'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const money = (cents: number) => '₱' + (cents / 100).toLocaleString('en-PH', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })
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
        <div className="pay-row" key={p.id}><span>{day(p.date)} · {p.method}{p.note && <small>{p.note}</small>}<small>by {p.by}</small></span><strong>{money(p.cents)}</strong>{isSuper && <button type="button" className="icon-btn" aria-label={`Remove payment of ${money(p.cents)}`} onClick={() => void remove(p)}><Trash2 size={15} /></button>}</div>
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
  const acc = useAccess()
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
        {dayItems.length === 0 ? <p className="row-sub">Nothing recorded on this day.</p> : dayItems.map((p) => <div className="pay-row" key={p.id}><span>{p.ref} · {p.method}<small>by {p.by}{p.note ? ` · ${p.note}` : ''}</small></span><strong>{money(p.cents)}</strong></div>)}
      </Card>
      <Card title="Z-reading" sub="Count the cash drawer at the end of the day. Expected is the opening float plus cash collected.">
        {acc.can('cashier', 'edit') && <div className="pay-form">
          <Field label="Opening float"><input inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="Cash counted"><input inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button disabled={busy} onClick={() => void save()}>Save Z-reading</Button>
        </div>}
        <p className="row-sub">Expected in the drawer: <strong>{money(expected)}</strong></p>
        {(book?.z ?? []).slice(0, 30).map((z) => <div className="pay-row" key={z.id}><span>{day(z.date)}<small>Expected {money(z.expected)} · counted {money(z.counted)} · by {z.by}{z.note ? ` · ${z.note}` : ''}</small></span><strong>{z.diff === 0 ? 'Balanced' : z.diff > 0 ? `Over ${money(z.diff)}` : `Short ${money(-z.diff)}`}</strong></div>)}
      </Card>
    </div>
  )
}

/** Balances: every booking from every source with its price, what was received, who booked it, and whether someone has checked the money. Super admins only. */
type Filter = 'all' | 'owing' | 'late' | 'soon' | 'unpriced' | 'unverified' | 'over' | 'hidden'
const SOURCE: Record<BookingRow['source'], string> = { site: 'Site', sheet: 'Sheet 1', grid: 'Sheet 2', board: 'Board', manual: 'Typed in' }

function PriceInput({ r, onSaved }: { r: BookingRow; onSaved: () => void }) {
  const [v, setV] = useState(r.totalCents == null ? '' : String(r.totalCents / 100)), [busy, setBusy] = useState(false)
  const save = async () => {
    const t = v.replace(/,/g, '').trim(), n = t === '' ? null : Number(t); if (n !== null && !(n >= 0)) { toast('Enter the price as a number'); return }
    setBusy(true); try { await staffApi.setBookingPrice(r.id, n); toast(n === null ? 'Price cleared' : 'Price saved'); onSaved() } catch (e) { toast(why(e, 'Could not save the price')) } finally { setBusy(false) }
  }
  return <div className="bal-price"><Field label="Price charged (₱)"><input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Enter the total" onKeyDown={(e) => { if (e.key === 'Enter') void save() }} /></Field><Button variant="secondary" disabled={busy} onClick={() => void save()}>Save price</Button></div>
}

function AddBookingRecord({ rooms, onSaved }: { rooms: { id: string; name: string }[]; onSaved: () => void }) {
  const [d, setD] = useState({ guest: '', roomId: rooms[0]?.id ?? '', from: '', to: '', amount: '', note: '' }), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  const set = (p: Partial<typeof d>) => setD({ ...d, ...p })
  const save = async () => {
    setBusy(true); setBad('')
    try { const t = d.amount.replace(/,/g, '').trim(); await staffApi.addManualBooking({ guest: d.guest, roomId: d.roomId, from: d.from, to: d.to, amount: t === '' ? null : Number(t), note: d.note }); toast('Booking added'); setD({ ...d, guest: '', from: '', to: '', amount: '', note: '' }); onSaved() }
    catch (e) { setBad(why(e, 'Could not save. Check your connection and try again.')) } finally { setBusy(false) }
  }
  return (
    <div>
      <div className="pay-form">
        <Field label="Guest"><input value={d.guest} maxLength={80} onChange={(e) => set({ guest: e.target.value })} /></Field>
        <Field label="Room"><select value={d.roomId} onChange={(e) => set({ roomId: e.target.value })}>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <Field label="Check-in"><input type="date" value={d.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label="Check-out"><input type="date" value={d.to} onChange={(e) => set({ to: e.target.value })} /></Field>
        <Field label="Price charged (₱)"><input inputMode="decimal" value={d.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^\d.,]/g, '') })} /></Field>
        <Field label="Note"><input value={d.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} placeholder="Walk-in, referred by..." /></Field>
        <Button disabled={busy} onClick={() => void save()}><Plus size={15} /> Add booking</Button>
      </div>
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
    </div>
  )
}

export function StaffBalances() {
  const acc = useAccess(), canPrice = acc.can('balances', 'edit'), canPay = acc.can('payments', 'edit'), canVerify = acc.can('verify', 'edit')
  const [data, setData] = useState<{ rows: BookingRow[]; book: PaymentBook; rooms: { id: string; name: string }[] } | null>(null), [bad, setBad] = useState('')
  const [filter, setFilter] = useState<Filter>('all'), [q, setQ] = useState(''), [month, setMonth] = useState(''), [src, setSrc] = useState(''), [open, setOpen] = useState(''), [busy, setBusy] = useState(''), [adding, setAdding] = useState(false)
  const [pd, setPd] = useState({ date: today(), amount: '', method: 'Cash', note: '' })
  const load = () => staffApi.bookings().then((d) => { setData(d); setBad('') }).catch((e) => setBad(why(e, 'Could not load the balances.')))
  useEffect(() => { void load() }, [])
  const book = data?.book, t0 = today(), soon = new Date(Date.parse(t0 + 'T00:00:00Z') + 3 * 86_400_000).toISOString().slice(0, 10)
  const all = useMemo(() => (data?.rows ?? []).map((r) => {
    const items = (book?.items ?? []).filter((p) => p.inquiryId === r.id), p = items.reduce((n, x) => n + x.cents, 0), t = r.totalCents ?? 0
    return { r, t, p, s: payState(t, p), items, v: book?.verified[r.id], guest: r.guest.trim(), staff: r.staff || 'Not tagged to anyone' }
  }), [data, book])
  type Row = (typeof all)[number]
  const owes = (x: Row) => x.r.totalCents != null && (x.s === 'unpaid' || x.s === 'partial')
  const test: Record<Filter, (x: Row) => boolean> = {
    all: () => true, owing: owes, late: (x) => owes(x) && x.r.from <= t0, soon: (x) => owes(x) && x.r.from > t0 && x.r.from <= soon,
    hidden: (x) => !!x.r.hidden, unpriced: (x) => x.r.totalCents == null, unverified: (x) => !x.v && x.p > 0, over: (x) => x.r.totalCents != null && x.s === 'over',
  }
  const base = all.filter((x) => !x.r.hidden), hiddenRows = all.filter((x) => x.r.hidden)
  const months = [...new Set(base.map((x) => x.r.from.slice(0, 7)))].sort(), needle = q.trim().toLowerCase()
  const list = (filter === 'hidden' ? hiddenRows : base).filter((x) => test[filter](x) && (!month || x.r.from.startsWith(month)) && (!src || x.r.source === src) && (!needle || `${x.r.ref} ${x.guest} ${x.staff} ${x.r.rooms.join(' ')}`.toLowerCase().includes(needle))).sort((a, b) => a.r.from.localeCompare(b.r.from) || a.r.to.localeCompare(b.r.to)) // earliest stay first
  const sum = (a: Row[]) => ({ n: a.length, t: a.reduce((n, x) => n + x.t, 0), p: a.reduce((n, x) => n + x.p, 0) })
  const tot = sum(base), shown = sum(list), count = (f: Filter) => base.filter(test[f]).length
  const byStaff = [...new Set(base.map((x) => x.staff))].map((name) => ({ name, ...sum(base.filter((x) => x.staff === name)) })).sort((a, b) => b.t - a.t)
  const bySource = (Object.keys(SOURCE) as BookingRow['source'][]).map((k) => ({ k, ...sum(base.filter((x) => x.r.source === k)) })).filter((x) => x.n)
  const tiles: [Filter, string][] = [['unpriced', 'No price entered yet'], ['late', 'Stayed, still owing'], ['soon', 'Arriving in 3 days, owing'], ['unverified', 'Money received, not verified'], ['over', 'Paid more than the total']]
  const verify = async (id: string, on: boolean) => { setBusy(id); try { const b = await staffApi.verifyPayments(id, on); setData((d) => (d ? { ...d, book: b } : d)); toast(on ? 'Marked verified' : 'Verification removed') } catch (e) { toast(why(e, 'Could not save')) } finally { setBusy('') } }
  const addPay = async (x: Row) => {
    const n = amountOf(pd.amount); if (!(n > 0)) { toast('Enter the amount received'); return }
    setBusy(x.r.id); try { const b = await staffApi.addBookingPayment({ key: x.r.id, date: pd.date, amount: n, method: pd.method, note: pd.note.trim() }); setData((d) => (d ? { ...d, book: b } : d)); setPd({ ...pd, amount: '', note: '' }); toast('Payment saved') } catch (e) { toast(why(e, 'Could not save the payment')) } finally { setBusy('') }
  }
  const hide = async (id: string, hidden: boolean) => { try { await staffApi.hideBooking(id, hidden); toast(hidden ? 'Hidden. It is out of every total.' : 'Restored'); await load() } catch (e) { toast(why(e, 'Could not change it')) } }
  const delPay = async (p: Payment) => { try { const b = await staffApi.removeBookingPayment(p.id); setData((d) => (d ? { ...d, book: b } : d)); toast('Payment removed') } catch (e) { toast(why(e, 'Could not remove it')) } }
  const statement = (x: Row) => {
    const text = [`Statement of account · ${x.r.ref || 'Booking'}${x.guest ? ` · ${x.guest}` : ''}`, `Stay: ${day(x.r.from)} to ${day(x.r.to)}`, `Total: ${x.r.totalCents == null ? 'not set' : money(x.t)}`, ...x.items.map((p) => `Paid ${day(p.date)} (${p.method}): ${money(p.cents)}`), `Balance: ${money(Math.max(0, x.t - x.p))}`].join('\n')
    void copyText(text).then(() => toast('Statement copied'))
  }
  const methods = book?.methods ?? ['Cash']
  return (
    <div className="pay-page">
      <h1 className="page-title">Balances</h1>
      {bad && <Notice tone="danger" title="That did not work">{bad}</Notice>}
      {!data && !bad && <p className="muted-note" aria-busy="true">Loading…</p>}
      {data && (<>
        <div className="stats-grid">
          <article className="stat-card"><span>Bookings</span><strong>{tot.n}</strong><small>From the site, both sheets and typed in</small></article>
          <article className="stat-card"><span>Total sold</span><strong>{money(tot.t)}</strong><small>{count('unpriced') ? `${count('unpriced')} still have no price` : 'Every booking is priced'}</small></article>
          <article className="stat-card"><span>Received</span><strong>{money(tot.p)}</strong><small>{tot.t ? Math.round((tot.p / tot.t) * 100) : 0}% of what was sold</small></article>
          <article className="stat-card"><span>Still owed</span><strong style={{ color: tot.t > tot.p ? 'var(--danger)' : undefined }}>{money(Math.max(0, tot.t - tot.p))}</strong><small>{base.filter((x) => x.v).length} of {base.length} verified</small></article>
        </div>
        <Card title="Needs your attention" sub="Tap one to see just those bookings. A booking with no price is not counted in the business totals.">
          <div className="attention">{tiles.map(([f, l]) => <button key={f} type="button" className={`attention__tile ${count(f) ? '' : 'is-ok'} ${filter === f ? 'on' : ''}`} onClick={() => setFilter(filter === f ? 'all' : f)}><strong>{count(f)}</strong><span>{l}</span></button>)}</div>
        </Card>
        <div className="dash-grid dash-grid--even">
          <Card title="Where bookings come from" sub="Sold and received, by source">
            {bySource.map((x) => <div className="pay-row" key={x.k}><span>{SOURCE[x.k]}<small>{x.n} booking{x.n === 1 ? '' : 's'} · sold {money(x.t)} · received {money(x.p)}</small></span><strong>{money(Math.max(0, x.t - x.p))} owed</strong></div>)}
          </Card>
          <Card title="Who booked" sub="By the staff member handling the booking. Only site bookings are tagged.">
            {byStaff.map((x) => <div className="pay-row" key={x.name}><span>{x.name}<small>{x.n} booking{x.n === 1 ? '' : 's'} · sold {money(x.t)} · received {money(x.p)}</small></span><strong>{money(Math.max(0, x.t - x.p))} owed</strong></div>)}
          </Card>
        </div>
        <Card title="Add a booking by hand" sub="For a walk-in, a direct booking or an old one that is on no sheet. It appears on the calendar and in the totals.">
          {!canPrice ? null : adding ? <AddBookingRecord rooms={data.rooms} onSaved={() => { setAdding(false); void load() }} /> : <Button variant="secondary" onClick={() => setAdding(true)}><Plus size={15} /> Add a booking</Button>}
        </Card>
        <Card title="Every booking" sub="Earliest stay first. Enter the price for sheet bookings, record what was received, then verify it against the cash, GCash or bank record.">
          <div className="pay-form">
            <Field label="Search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Guest, reference, room or staff" /></Field>
            <Field label="Check-in month"><select value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All months</option>{months.map((m) => <option key={m} value={m}>{new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</option>)}</select></Field>
            <Field label="Source"><select value={src} onChange={(e) => setSrc(e.target.value)}><option value="">All sources</option>{(Object.keys(SOURCE) as (keyof typeof SOURCE)[]).map((k) => <option key={k} value={k}>{SOURCE[k]}</option>)}</select></Field>
            <Field label="Show"><select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}><option value="all">All bookings</option><option value="owing">Owing</option><option value="unpriced">No price entered</option><option value="late">Stayed, still owing</option><option value="soon">Arriving in 3 days, owing</option><option value="unverified">Not verified</option><option value="over">Overpaid</option>{hiddenRows.length > 0 && <option value="hidden">Hidden ({hiddenRows.length})</option>}</select></Field>
          </div>
          <div className="pay-sum"><span>Showing <strong>{shown.n}</strong></span><span>Sold <strong>{money(shown.t)}</strong></span><span>Received <strong>{money(shown.p)}</strong></span><span>Owed <strong>{money(Math.max(0, shown.t - shown.p))}</strong></span></div>
          <div className="bal-scroll" tabIndex={0} aria-label="Bookings list">
          {list.map((x) => (
            <div className="bal-item" key={x.r.id}>
              <div className="pay-row">
                <button type="button" className="bal-main" aria-expanded={open === x.r.id} onClick={() => setOpen(open === x.r.id ? '' : x.r.id)}>
                  <strong>{x.guest || 'No name noted'} <span className="bal-src">{SOURCE[x.r.source]}</span></strong>
                  <small>{x.r.ref ? `${x.r.ref} · ` : ''}{x.r.rooms.join(', ')} · {day(x.r.from)} to {day(x.r.to)}{x.r.staff ? ` · booked by ${x.staff}` : ''}</small>
                  <small>{x.r.totalCents == null ? 'No price entered yet' : `Total ${money(x.t)}`} · received {money(x.p)}{x.items.length ? ` · last ${day(x.items[x.items.length - 1].date)}` : ''}</small>
                </button>
                <strong>{x.r.totalCents == null ? '—' : money(Math.max(0, x.t - x.p))}</strong>{x.r.totalCents == null ? <span className="status status--replied">No price</span> : <span className={pill[x.s]}>{PAY_LABEL[x.s]}</span>}
              </div>
              <div className="bal-foot">
                {x.v ? <span className="bal-ok"><Check size={14} /> Verified by {x.v.by}, {day(new Date(x.v.at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }))}</span> : <span className="muted-note">{x.p > 0 ? 'Not verified yet' : 'No payment recorded'}</span>}
                {canVerify && <Button variant="secondary" disabled={busy === x.r.id || (!x.v && x.p === 0)} onClick={() => void verify(x.r.id, !x.v)}>{x.v ? 'Remove verification' : 'Mark verified'}</Button>}
                <button type="button" className="icon-btn" aria-label={`Copy statement for ${x.guest || x.r.ref || 'booking'}`} onClick={() => statement(x)}><Copy size={15} /></button>
              </div>
              {open === x.r.id && (
                <div className="bal-detail">
                  {canPrice && x.r.kind === 'stay' && <PriceInput r={x.r} onSaved={() => void load()} />}
                  {canPrice && x.r.kind === 'stay' && <div className="bal-price"><Button variant="secondary" onClick={() => void hide(x.r.id, !x.r.hidden)}>{x.r.hidden ? 'Restore this booking' : 'Not a real booking: hide it'}</Button><small className="muted-note">{x.r.hidden ? 'It is left out of every total and the calendar.' : 'For old or wrong sheet entries. It leaves the totals and the calendar.'}</small></div>}
                  {x.r.note && <p className="row-sub">{x.r.note}</p>}
                  {x.items.length === 0 ? <p className="muted-note">No payments recorded for this booking.</p> : x.items.map((p) => <div className="pay-row" key={p.id}><span>{day(p.date)} · {p.method}<small>recorded by {p.by}{p.note ? ` · ${p.note}` : ''}</small></span><strong>{money(p.cents)}</strong>{acc.owner && <button type="button" className="icon-btn" aria-label={`Remove payment of ${money(p.cents)}`} onClick={() => void delPay(p)}><Trash2 size={15} /></button>}</div>)}
                  {canPay && <div className="pay-form">
                    <Field label="Date"><input type="date" value={pd.date} onChange={(e) => setPd({ ...pd, date: e.target.value })} /></Field>
                    <Field label="Amount received"><input inputMode="decimal" value={pd.amount} onChange={(e) => setPd({ ...pd, amount: e.target.value.replace(/[^\d.,]/g, '') })} /></Field>
                    <Field label="Paid by"><input list="bal-methods" value={pd.method} maxLength={40} onChange={(e) => setPd({ ...pd, method: e.target.value })} /></Field>
                    <Field label="Note"><input value={pd.note} maxLength={200} onChange={(e) => setPd({ ...pd, note: e.target.value })} /></Field>
                    <Button disabled={busy === x.r.id} onClick={() => void addPay(x)}><Plus size={15} /> Add payment</Button>
                  </div>}
                </div>
              )}
            </div>
          ))}
          <datalist id="bal-methods">{methods.map((m) => <option key={m} value={m} />)}</datalist>
          {list.length === 0 && <p className="row-sub">Nothing matches.</p>}
          </div>
        </Card>
      </>)}
    </div>
  )
}
