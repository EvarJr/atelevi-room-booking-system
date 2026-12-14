import { useEffect, useMemo, useState } from 'react'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { inMonth, pesos, sortExpenses, totalCents, type Expense, type ExpenseBook } from '@atelevi/domain/expenses'
import { Button, Modal, Notice, toast } from '../ui'
import { app } from '../state'
import { useAccess } from './access'
import { ApiError, staffApi } from '../lib/staffApi'
import { Card, Field } from '../admin/kit'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const dayLabel = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
const monthLabel = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const blank = (book: ExpenseBook) => ({ date: today(), scope: '', category: book.categories[0] ?? '', description: '', amount: '', method: book.methods[0] ?? '', receipt: '' })
type Draft = ReturnType<typeof blank>

/** A name added on the spot: a new category or payment method. */
function AddName({ label, onAdd }: { label: string; onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false), [v, setV] = useState('')
  if (!open) return <Button variant="secondary" onClick={() => setOpen(true)} aria-label={`Add ${label}`}><Plus size={15} /> Add</Button>
  const done = async () => { const t = v.trim(); if (t) await onAdd(t); setV(''); setOpen(false) }
  return <span className="promo-row"><input autoFocus aria-label={`New ${label}`} value={v} maxLength={40} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void done() } if (e.key === 'Escape') setOpen(false) }} /><Button variant="secondary" onClick={() => void done()}>OK</Button></span>
}

function ExpenseForm({ book, draft, setDraft, onLists }: { book: ExpenseBook; draft: Draft; setDraft: (d: Draft) => void; onLists: (kind: 'categories' | 'methods', name: string) => Promise<void> }) {
  const rooms = app.use().rooms, set = (p: Partial<Draft>) => setDraft({ ...draft, ...p })
  return (
    <div className="exp-form">
      <Field label="Date"><input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} /></Field>
      <Field label="Room or scope"><select value={draft.scope} onChange={(e) => set({ scope: e.target.value })}><option value="">General, whole guest house</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Category"><span className="exp-pick"><select value={draft.category} onChange={(e) => set({ category: e.target.value })}>{[...new Set([...book.categories, draft.category].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}</select><AddName label="category" onAdd={(n) => onLists('categories', n).then(() => set({ category: n }))} /></span></Field>
      <Field label="Description"><input value={draft.description} maxLength={200} onChange={(e) => set({ description: e.target.value })} placeholder="What it was for" /></Field>
      <Field label="Amount (₱)"><input inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0.00" /></Field>
      <Field label="Payment method"><span className="exp-pick"><select value={draft.method} onChange={(e) => set({ method: e.target.value })}>{[...new Set([...book.methods, draft.method].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}</select><AddName label="payment method" onAdd={(n) => onLists('methods', n).then(() => set({ method: n }))} /></span></Field>
      <Field label="OR number or receipt link"><input value={draft.receipt} maxLength={300} onChange={(e) => set({ receipt: e.target.value })} /></Field>
    </div>
  )
}

const body = (d: Draft) => ({ date: d.date, scope: d.scope, category: d.category, description: d.description, amount: Number(d.amount), method: d.method, receipt: d.receipt })
const valid = (d: Draft) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && !!d.category && Number(d.amount) > 0

/** Money going out of the guest house: a form to log it, a ledger to filter and fix it. Super admins only. */
export function StaffExpenses() {
  const canEdit = useAccess().can('expenses', 'edit')
  const [book, setBook] = useState<ExpenseBook | null>(null), [bad, setBad] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null), [busy, setBusy] = useState(false)
  const [month, setMonth] = useState(today().slice(0, 7)), [cat, setCat] = useState(''), [edit, setEdit] = useState<{ item: Expense; d: Draft } | null>(null)
  const rooms = app.use().rooms
  useEffect(() => { staffApi.expenses().then((b) => { setBook(b); setDraft(blank(b)) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the expenses.')) }, [])
  const rows = useMemo(() => book ? sortExpenses(inMonth(book.items, month)).filter((e) => !cat || e.category === cat) : [], [book, month, cat])
  const byCat = useMemo(() => { const m = new Map<string, number>(); for (const e of book ? inMonth(book.items, month) : []) m.set(e.category, (m.get(e.category) ?? 0) + e.cents); return [...m].sort((a, b) => b[1] - a[1]) }, [book, month])
  if (bad) return <Notice tone="danger" title={bad} />
  if (!book || !draft) return <p className="muted-note" aria-busy="true">Loading expenses…</p>
  const roomName = (id: string) => (id ? rooms.find((r) => r.id === id)?.name ?? id : 'General')
  const merge = (b: Partial<ExpenseBook>) => setBook((cur) => (cur ? { ...cur, ...b } : cur))
  const addName = async (kind: 'categories' | 'methods', name: string) => {
    const next = { categories: book.categories, methods: book.methods, [kind]: [...book[kind].filter((x) => x.toLowerCase() !== name.toLowerCase()), name] }
    try { await staffApi.saveExpenseLists(next); merge(next) } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not add that.') }
  }
  const save = async () => {
    setBusy(true)
    try { const r = await staffApi.addExpense(body(draft)); setBook({ items: r.items, categories: r.categories, methods: r.methods }); setDraft({ ...blank(r), date: draft.date, scope: draft.scope, category: draft.category, method: draft.method }); toast('Expense saved') }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy(false) }
  }
  const saveEdit = async () => {
    if (!edit) return; setBusy(true)
    try { const r = await staffApi.editExpense(edit.item.id, body(edit.d)); setBook({ items: r.items, categories: r.categories, methods: r.methods }); setEdit(null); toast('Expense updated') }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy(false) }
  }
  const remove = async (x: Expense) => {
    if (!confirm(`Delete this ${pesos(x.cents)} ${x.category} expense? This cannot be undone.`)) return
    try { await staffApi.deleteExpense(x.id); merge({ items: book.items.filter((i) => i.id !== x.id) }); toast('Expense deleted') } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not delete.') }
  }
  const csv = () => {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`
    const lines = [['Date', 'Room or scope', 'Category', 'Description', 'Amount', 'Method', 'Receipt', 'Added by'].map(q).join(','), ...rows.map((e) => [e.date, roomName(e.scope), e.category, e.description, (e.cents / 100).toFixed(2), e.method, e.receipt, e.by].map(q).join(','))]
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = `atelevi-expenses-${month || 'all'}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  const total = totalCents(rows)
  return (
    <div className="cards-col exp-page">
      {canEdit && <Card title="Add an expense" sub="Money paid out for the guest house.">
        <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <ExpenseForm book={book} draft={draft} setDraft={setDraft} onLists={addName} />
          <div><Button type="submit" disabled={busy || !valid(draft)}>{busy ? 'Saving…' : 'Save expense'}</Button></div>
        </form>
      </Card>}

      <Card title="Ledger" sub={`${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}${month ? ` in ${monthLabel(month)}` : ''}`}
        action={<div className="exp-filter"><label>Month <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" /></label><Button variant="secondary" onClick={() => setMonth('')}>All dates</Button><label>Category <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category"><option value="">All</option>{book.categories.map((c) => <option key={c}>{c}</option>)}</select></label><strong className="exp-total" aria-live="polite">Total {pesos(total)}</strong></div>}>
        {byCat.length > 1 && <div className="exp-cats" aria-label="By category">{byCat.map(([c, n]) => <button type="button" key={c} className={cat === c ? 'active' : ''} aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}><span>{c}</span><b>{pesos(n)}</b></button>)}</div>}
        {rows.length === 0 ? <p className="muted-note">No expenses {month ? `in ${monthLabel(month)}` : 'yet'}{cat ? ` under ${cat}` : ''}.</p> : (
          <div className="exp-table" role="table" aria-label="Expenses">
            <div className="exp-row exp-head" role="row"><span>Date</span><span>Room</span><span>Category</span><span>Description</span><span className="num">Amount</span><span>Method</span><span /></div>
            {rows.map((e) => (
              <div className="exp-row" role="row" key={e.id}>
                <span>{dayLabel(e.date)}</span><span>{roomName(e.scope)}</span><span>{e.category}</span>
                <span>{e.description || '—'}{e.receipt && <small>{/^https?:\/\//.test(e.receipt) ? <a href={e.receipt} target="_blank" rel="noreferrer noopener">Receipt</a> : `OR ${e.receipt.replace(/^OR\s*#?\s*/i, '')}`}</small>}</span>
                <span className="num">{pesos(e.cents)}</span><span>{e.method || '—'}</span>
                <span className="row-btns">{canEdit && <><Button variant="ghost" aria-label={`Edit ${e.category} ${pesos(e.cents)}`} onClick={() => setEdit({ item: e, d: { date: e.date, scope: e.scope, category: e.category, description: e.description, amount: String(e.cents / 100), method: e.method, receipt: e.receipt } })}><Pencil size={15} /></Button><Button variant="ghost" aria-label={`Delete ${e.category} ${pesos(e.cents)}`} onClick={() => void remove(e)}><Trash2 size={15} /></Button></>}</span>
              </div>
            ))}
          </div>
        )}
        {rows.length > 0 && <div><Button variant="secondary" onClick={csv}><Download size={15} /> Download CSV</Button></div>}
      </Card>

      {edit && (
        <Modal title="Edit expense" onClose={() => setEdit(null)} wide>
          <form className="modal-stack" onSubmit={(e) => { e.preventDefault(); void saveEdit() }}>
            <ExpenseForm book={book} draft={edit.d} setDraft={(d) => setEdit({ ...edit, d })} onLists={addName} />
            <div className="modal__foot"><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button type="submit" disabled={busy || !valid(edit.d)}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
