// Staff: change what each night costs on one inquiry (a special rate, a friend price, a long-stay deal). Saves into the quote; rooms and dates stay.
import { useMemo, useState } from 'react'
import { Pencil } from 'lucide-react'
import { fmtWeekday } from '@atelevi/domain/dates'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { Button, Notice, peso, toast } from '../ui'

export function NightlyPrices({ inquiry, roomName, locked, onSaved }: { inquiry: InquiryRow; roomName: (id: string) => string; locked: boolean; onSaved: () => void }) {
  const q = inquiry.quote
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<Record<number, string>>({}), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const rows = useMemo(() => q.lines.map((l, index) => ({ l, index })), [q])
  const groups = useMemo(() => {
    const out: { key: string; title: string; rows: typeof rows }[] = []
    for (const r of rows) {
      const key = `${r.l.roomId}|${r.l.piece ?? ''}|${r.l.kind}`
      let g = out.find((x) => x.key === key)
      if (!g) { g = { key, title: `${roomName(r.l.roomId)}${r.l.kind === 'kid' ? ': kids' : ''}`, rows: [] }; out.push(g) }
      g.rows.push(r)
    }
    return out
  }, [rows, roomName])
  const val = (index: number, was: number) => (draft[index] != null ? draft[index] : String(was))
  const parsed = (index: number, was: number) => { const v = val(index, was).replace(/[,\s₱]/g, ''); return /^\d{1,7}$/.test(v) ? Number(v) : NaN }
  const changed = rows.filter(({ l, index }) => parsed(index, l.amount) !== l.amount)
  const bad = rows.some(({ l, index }) => Number.isNaN(parsed(index, l.amount)))
  const subtotal = rows.reduce((n, { l, index }) => n + (Number.isNaN(parsed(index, l.amount)) ? l.amount : parsed(index, l.amount)), 0)
  const total = subtotal - Math.min(q.discount, subtotal) + q.chargesTotal
  const setGroup = (g: { rows: typeof rows }, v: string) => setDraft((d) => ({ ...d, ...Object.fromEntries(g.rows.map((r) => [r.index, v])) }))

  async function save() {
    setBusy(true); setErr('')
    try {
      await staffApi.updatePrices(inquiry.id, { lines: changed.map(({ l, index }) => ({ index, amount: parsed(index, l.amount) })) })
      toast('Prices saved'); setOpen(false); setDraft({}); onSaved()
    } catch (e) { setErr(e instanceof ApiError ? (e.message || 'Could not save.') : 'Could not save. Check your connection.') } finally { setBusy(false) }
  }

  if (!open) return (
    <div className="np-bar">
      <Button variant="secondary" disabled={locked} onClick={() => setOpen(true)}><Pencil size={15} /> Change price per night</Button>
      {q.edited && <span className="np-badge">Prices changed by hand</span>}
      {q.edited && <small className="row-sub">Changing the rooms or dates later prices the stay again and removes these changes.</small>}
      {locked && <small className="row-sub">Move a booked inquiry back to Replied to change prices.</small>}
    </div>
  )
  return (
    <div className="np-edit">
      <strong>Price per night</strong>
      <p className="row-sub">Type the price you want for each night. Rooms and dates stay as they are. A promo discount keeps its amount; charges are added as before.</p>
      {groups.map((g) => (
        <div className="np-group" key={g.key}>
          <div className="np-head"><b>{g.title}</b>
            <label>Same for every night <input inputMode="numeric" aria-label={`Same price for every night in ${g.title}`} placeholder="₱" onChange={(e) => setGroup(g, e.target.value)} /></label></div>
          {g.rows.map(({ l, index }) => (
            <label className="np-row" key={index}><span>{fmtWeekday(l.date)}{l.seasonName ? <small>{l.seasonName}</small> : null}</span>
              <input inputMode="numeric" value={val(index, l.amount)} aria-label={`Price for ${fmtWeekday(l.date)} in ${g.title}`} className={Number.isNaN(parsed(index, l.amount)) ? 'is-bad' : ''} onChange={(e) => setDraft((d) => ({ ...d, [index]: e.target.value }))} /></label>
          ))}
        </div>
      ))}
      <div className="total-line"><span>New room total</span><strong>{peso(total)}</strong></div>
      {total !== q.total && <p className="row-sub">It was {peso(q.total)}.</p>}
      {bad && <Notice tone="danger" title="Check the prices">Use whole pesos only, for example 2500.</Notice>}
      {err && <Notice tone="danger" title="Not saved">{err}</Notice>}
      <div className="np-actions"><Button disabled={busy || bad || changed.length === 0} onClick={() => void save()}>{busy ? 'Saving…' : `Save ${changed.length || ''} change${changed.length === 1 ? '' : 's'}`.replace('  ', ' ')}</Button><Button variant="ghost" onClick={() => { setOpen(false); setDraft({}); setErr('') }}>Cancel</Button></div>
    </div>
  )
}
