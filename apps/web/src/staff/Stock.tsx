import { useMemo, useState } from 'react'
import { useEffect } from 'react'
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { DEFAULT_STOCK_UNITS, LEVEL_LABEL, levelOf, type StockBook, type StockItem, type StockLevel } from '@atelevi/domain/stock'
import { timeAgo } from '@atelevi/domain/dates'
import { Button, Modal, Notice, toast } from '../ui'
import { useAccess } from './access'
import { ApiError, staffApi } from '../lib/staffApi'
import { Field } from '../admin/kit'

const pill: Record<StockLevel, string> = { ok: 'status status--booked', low: 'status status--replied', out: 'status status--lost' }
type Draft = { name: string; category: string; place: string; unit: string; qty: string; par: string }
const blank: Draft = { name: '', category: '', place: '', unit: 'pcs', qty: '0', par: '0' }
const whole = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN)

function ItemForm({ d, setD, withQty, book }: { d: Draft; setD: (d: Draft) => void; withQty: boolean; book: StockBook }) {
  const set = (p: Partial<Draft>) => setD({ ...d, ...p }), num = (v: string) => v.replace(/\D/g, '')
  const cats = [...new Set(book.items.map((i) => i.category).filter(Boolean))], places = [...new Set(book.items.map((i) => i.place).filter(Boolean))]
  return (
    <div className="exp-form">
      <Field label="Item"><input value={d.name} maxLength={60} autoFocus onChange={(e) => set({ name: e.target.value })} placeholder="Bath towels" /></Field>
      <Field label="Category"><input list="stock-cats" value={d.category} maxLength={40} onChange={(e) => set({ category: e.target.value })} placeholder="Linens" /></Field>
      <Field label="Where it is kept"><input list="stock-places" value={d.place} maxLength={40} onChange={(e) => set({ place: e.target.value })} placeholder="Linen closet" /></Field>
      <Field label="Unit"><input list="stock-units" value={d.unit} maxLength={20} onChange={(e) => set({ unit: e.target.value })} /></Field>
      {withQty && <Field label="On hand now"><input inputMode="numeric" value={d.qty} onChange={(e) => set({ qty: num(e.target.value) })} /></Field>}
      <Field label="Par level" hint="The least you want on hand. Below it the item shows Low."><input inputMode="numeric" value={d.par} onChange={(e) => set({ par: num(e.target.value) })} /></Field>
      <datalist id="stock-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist><datalist id="stock-places">{places.map((c) => <option key={c} value={c} />)}</datalist><datalist id="stock-units">{DEFAULT_STOCK_UNITS.map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  )
}

/** Linens and supplies: what is on hand against what should always be there, and every change. */
export function StaffStock() {
  const canEdit = useAccess().can('stock', 'edit')
  const [book, setBook] = useState<StockBook | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const [add, setAdd] = useState<Draft | null>(null), [edit, setEdit] = useState<{ item: StockItem; d: Draft } | null>(null)
  const [adj, setAdj] = useState<{ item: StockItem; mode: 'in' | 'out' | 'set'; amount: string; note: string } | null>(null)
  const [cat, setCat] = useState(''), [level, setLevel] = useState<StockLevel | ''>(''), [q, setQ] = useState('')
  const load = () => staffApi.stock().then((b) => { setBook(b); setBad('') }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the stock.'))
  useEffect(() => { void load() }, [])
  const items = book?.items ?? []
  const cats = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items])
  if (bad) return <Notice tone="danger" title={bad} />
  if (!book) return <p className="muted-note" aria-busy="true">Loading stock…</p>
  const count = (l: StockLevel) => items.filter((i) => levelOf(i) === l).length
  const shown = items.filter((i) => (!cat || i.category === cat) && (!level || levelOf(i) === level) && (!q || `${i.name} ${i.place}`.toLowerCase().includes(q.toLowerCase())))
  const run = async (fn: () => Promise<StockBook>, ok: string, done: () => void) => {
    setBusy(true)
    try { setBook(await fn()); toast(ok); done() } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy(false) }
  }
  const body = (d: Draft) => ({ name: d.name, category: d.category, place: d.place, unit: d.unit, par: whole(d.par), qty: whole(d.qty) })
  const ok = (d: Draft, withQty: boolean) => d.name.trim() !== '' && !Number.isNaN(whole(d.par)) && (!withQty || !Number.isNaN(whole(d.qty)))
  const tile = (l: StockLevel, label: string, tone: string) => <button type="button" className={`attention__tile ${count(l) ? tone : ''} ${level === l ? 'on' : ''}`} aria-pressed={level === l} onClick={() => setLevel(level === l ? '' : l)}><b>{count(l)}</b><span>{label}</span></button>
  return (
    <div className="inq-page">
      <section aria-label="Stock summary">
        <h2 className="inq-h">Stock</h2>
        <div className="attention attention--tiles">
          <div className="attention__tile"><b>{items.length}</b><span>Items tracked</span></div>
          {tile('low', 'Below par: restock soon', 'is-warn')}{tile('out', 'Out of stock', 'is-hot')}{tile('ok', 'At or above par', 'is-ok')}
        </div>
      </section>
      <section className="dash-card inq-card" aria-label="Linens and supplies">
        <div className="inq-card__head"><div><h2 className="inq-h">Linens and supplies</h2><span className="inq-count">{shown.length} of {items.length} shown</span></div><div className="inq-card__tools"><Button variant="ghost" onClick={() => void load()}><RefreshCw size={16} /> Refresh</Button>{canEdit && <Button onClick={() => setAdd({ ...blank })}><Plus size={16} /> Add item</Button>}</div></div>
        <div className="inq-filters">
          <label className="search-box"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an item or place" aria-label="Find an item or place" /></label>
          {cats.length > 0 && <div className="inq-filter"><span id="st-c">Category</span><div className="chip-filters" role="group" aria-labelledby="st-c"><button className={cat === '' ? 'active' : ''} aria-pressed={cat === ''} onClick={() => setCat('')}>All</button>{cats.map((c) => <button key={c} className={cat === c ? 'active' : ''} aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c}</button>)}</div></div>}
        </div>
        {shown.length === 0 ? <p className="empty-row">{items.length ? 'No items match this filter.' : 'No items yet. Add towels, sheets and supplies with a par level to be told when they run low.'}</p> : (
          <div className="st-table" role="table" aria-label="Stock">
            <div className="st-row st-head" role="row"><span>Item</span><span>Where</span><span className="num">On hand</span><span className="num">Par</span><span>Status</span><span /></div>
            {shown.map((i) => (
              <div className="st-row" role="row" key={i.id}>
                <span><strong>{i.name}</strong>{i.category && <small>{i.category}</small>}</span><span>{i.place || '—'}</span>
                <span className="num"><b>{i.qty}</b> {i.unit}</span><span className="num">{i.par}</span>
                <span><span className={pill[levelOf(i)]}>{LEVEL_LABEL[levelOf(i)]}</span></span>
                <span className="row-btns">{canEdit && <><Button variant="secondary" onClick={() => setAdj({ item: i, mode: 'in', amount: '', note: '' })}>Adjust</Button><Button variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => setEdit({ item: i, d: { name: i.name, category: i.category, place: i.place, unit: i.unit, qty: String(i.qty), par: String(i.par) } })}><Pencil size={15} /></Button><Button variant="ghost" aria-label={`Remove ${i.name}`} onClick={() => { if (confirm(`Remove ${i.name} from the list?`)) void run(() => staffApi.deleteStockItem(i.id), 'Removed', () => undefined) }}><Trash2 size={15} /></Button></>}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="dash-card inq-card" aria-label="Recent changes">
        <div className="inq-card__head"><div><h2 className="inq-h">Recent changes</h2><span className="inq-count">Stock in, stock out and corrections</span></div></div>
        {book.log.length === 0 ? <p className="empty-row">Nothing has changed yet.</p> : (
          <div className="st-table" role="table" aria-label="Recent changes">
            <div className="st-log st-head" role="row"><span>When</span><span>Item</span><span>Change</span><span>Note</span><span>By</span></div>
            {book.log.slice(0, 30).map((l, n) => <div className="st-log" role="row" key={n}><span>{timeAgo(l.at)}</span><span>{l.item}</span><span>{l.from} → <b>{l.to}</b> <small>({l.to - l.from >= 0 ? '+' : ''}{l.to - l.from})</small></span><span>{l.note || '—'}</span><span>{l.by}</span></div>)}
          </div>
        )}
      </section>
      {add && <Modal title="Add an item" onClose={() => setAdd(null)} wide><form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void run(() => staffApi.addStockItem(body(add)), 'Item added', () => setAdd(null)) }}><ItemForm d={add} setD={setAdd} withQty book={book} /><div className="modal__foot"><Button variant="ghost" onClick={() => setAdd(null)}>Cancel</Button><Button type="submit" disabled={busy || !ok(add, true)}>Add item</Button></div></form></Modal>}
      {edit && <Modal title={`Edit ${edit.item.name}`} onClose={() => setEdit(null)} wide><form className="modal-stack" onSubmit={(e) => { e.preventDefault(); const { qty: _q, ...rest } = body(edit.d); void run(() => staffApi.editStockItem(edit.item.id, rest), 'Saved', () => setEdit(null)) }}><ItemForm d={edit.d} setD={(d) => setEdit({ ...edit, d })} withQty={false} book={book} /><div className="modal__foot"><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button type="submit" disabled={busy || !ok(edit.d, false)}>Save changes</Button></div></form></Modal>}
      {adj && (
        <Modal title={`Adjust ${adj.item.name}`} onClose={() => setAdj(null)}>
          <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void run(() => staffApi.adjustStock(adj.item.id, { mode: adj.mode, amount: Number(adj.amount), note: adj.note }), 'Stock updated', () => setAdj(null)) }}>
            <p className="muted-note">{adj.item.qty} {adj.item.unit} on hand now, par {adj.item.par}.</p>
            <div className="chip-filters" role="group" aria-label="Kind of change">{([['in', 'Stock in'], ['out', 'Stock out'], ['set', 'Set the count']] as const).map(([m, l]) => <button type="button" key={m} className={adj.mode === m ? 'active' : ''} aria-pressed={adj.mode === m} onClick={() => setAdj({ ...adj, mode: m })}>{l}</button>)}</div>
            <Field label={adj.mode === 'set' ? 'Counted now' : 'How many'}><input inputMode="numeric" autoFocus value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Note (optional)"><input value={adj.note} maxLength={200} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Back from laundry" /></Field>
            <div className="modal__foot"><Button variant="ghost" onClick={() => setAdj(null)}>Cancel</Button><Button type="submit" disabled={busy || adj.amount === ''}>Update stock</Button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
