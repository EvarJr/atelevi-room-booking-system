import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { CLEAN_STATUSES, type CleanStatus, type TurnoverRow } from '@atelevi/domain/housekeeping'
import { timeAgo } from '@atelevi/domain/dates'
import { Button, Notice, toast } from '../ui'
import { useAccess } from './access'
import { ApiError, staffApi } from '../lib/staffApi'

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
const dayLabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const RANGES = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['yesterday', 'Yesterday'], ['week', 'Next 7 days'], ['all', 'All upcoming']] as const
type Range = (typeof RANGES)[number][0]
const pill: Record<CleanStatus, string> = { pending: 'status status--new', cleaning: 'status status--replied', ready: 'status status--booked' }

/** Every checkout is a room to turn over: who cleans it and whether it is ready for the next guest. */
export function StaffHousekeeping() {
  const ro = !useAccess().can('housekeeping', 'edit')
  const [rows, setRows] = useState<TurnoverRow[] | null>(null), [cleaners, setCleaners] = useState<string[]>([]), [today, setToday] = useState(''), [bad, setBad] = useState('')
  const [adding, setAdding] = useState<{ key: string; name: string } | null>(null), [range, setRange] = useState<Range>('today'), [only, setOnly] = useState<CleanStatus | ''>(''), [busy, setBusy] = useState('')
  const load = useCallback(() => staffApi.housekeeping().then((r) => { setRows(r.turnovers); setCleaners(r.cleaners); setToday(r.today); setBad('') }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load housekeeping.')), [])
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load() }, 60_000); return () => clearInterval(t) }, [load])
  if (bad) return <Notice tone="danger" title={bad} />
  if (!rows) return <p className="muted-note" aria-busy="true">Loading housekeeping…</p>
  const within = (d: string) => range === 'today' ? d === today : range === 'tomorrow' ? d === addDays(today, 1) : range === 'yesterday' ? d === addDays(today, -1) : range === 'week' ? d >= today && d <= addDays(today, 7) : d >= today
  const inRange = rows.filter((r) => within(r.date)), shown = inRange.filter((r) => !only || r.status === only)
  const n = (s: CleanStatus) => inRange.filter((r) => r.status === s).length, same = inRange.filter((r) => r.sameDay && r.status !== 'ready').length

  const save = async (r: TurnoverRow, patch: { cleaner?: string; status?: CleanStatus }) => {
    setBusy(r.key)
    try {
      const x = await staffApi.setClean({ roomId: r.roomId, date: r.date, ...patch })
      setRows((cur) => cur && cur.map((t) => (t.key === r.key ? { ...t, cleaner: x.state.cleaner, status: x.state.status, at: x.state.at, by: x.state.by } : t))); setCleaners(x.cleaners)
    } catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save. Try again.') } finally { setBusy('') }
  }
  const newCleaner = async (r: TurnoverRow) => { const name = adding?.name.trim(); setAdding(null); if (name) await save(r, { cleaner: name }) }
  const tile = (s: CleanStatus, label: string, tone: string) => <button type="button" className={`attention__tile ${tone} ${only === s ? 'on' : ''}`} onClick={() => setOnly(only === s ? '' : s)} aria-pressed={only === s}><b>{n(s)}</b><span>{label}</span></button>
  return (
    <div className="inq-page">
      <section aria-label="Cleaning summary">
        <h2 className="inq-h">{RANGES.find((x) => x[0] === range)![1]}</h2>
        <div className="attention attention--tiles">
          {tile('pending', 'Need cleaning', n('pending') ? 'is-warn' : '')}{tile('cleaning', 'Being cleaned', 'is-info')}{tile('ready', 'Ready for the next guest', 'is-ok')}
          <div className={`attention__tile ${same ? 'is-hot' : ''}`}><b>{same}</b><span>Same-day turnovers still to finish<em>The next guest arrives the day the last one leaves</em></span></div>
        </div>
      </section>
      <section className="dash-card inq-card" aria-label="Turnovers">
        <div className="inq-card__head"><div><h2 className="inq-h">Turnovers</h2><span className="inq-count">{shown.length} shown</span></div><div className="inq-card__tools"><Button variant="ghost" onClick={() => void load()}><RefreshCw size={16} /> Refresh</Button></div></div>
        <div className="inq-filters"><div className="inq-filter"><span id="hk-r">Checkout</span><div className="chip-filters" role="group" aria-labelledby="hk-r">{RANGES.map(([v, l]) => <button key={v} className={range === v ? 'active' : ''} aria-pressed={range === v} onClick={() => setRange(v)}>{l}</button>)}</div></div></div>
        {shown.length === 0 ? <p className="empty-row">{inRange.length ? 'Nothing matches this filter.' : 'No checkouts in this range.'}</p> : (
          <div className="hk-table" role="table" aria-label="Turnovers">
            <div className="hk-row hk-head" role="row"><span>Room</span><span>Checkout</span><span>Next guest</span><span>Cleaner</span><span>Status</span><span>Updated</span></div>
            {shown.map((r) => (
              <div className={`hk-row ${r.sameDay && r.status !== 'ready' ? 'is-rush' : ''}`} role="row" key={r.key}>
                <span><strong>{r.room}</strong><small>{r.guest || 'Guest'} leaving</small></span>
                <span>{dayLabel(r.date)}</span>
                <span>{r.next ? <>{r.sameDay ? <b className="rush">Same day</b> : dayLabel(r.next.from)}<small>{r.next.guest}</small></> : <small>No one booked yet</small>}</span>
                {adding?.key === r.key
                  ? <span className="promo-row"><input autoFocus aria-label="New cleaner name" maxLength={40} value={adding.name} onChange={(e) => setAdding({ key: r.key, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void newCleaner(r) } if (e.key === 'Escape') setAdding(null) }} /><Button variant="secondary" onClick={() => void newCleaner(r)}>OK</Button></span>
                  : <span className="promo-row"><select aria-label={`Cleaner for ${r.room}`} disabled={ro || busy === r.key} value={r.cleaner} onChange={(e) => void save(r, { cleaner: e.target.value })}><option value="">Unassigned</option>{[...new Set([...cleaners, r.cleaner].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}</select><Button variant="ghost" aria-label="Add a cleaner" onClick={() => setAdding({ key: r.key, name: '' })}><Plus size={15} /></Button></span>}
                <span className="hk-steps" role="group" aria-label={`Status for ${r.room}`}>{CLEAN_STATUSES.map((s) => <button type="button" key={s.id} disabled={ro || busy === r.key} className={r.status === s.id ? `on ${pill[s.id]}` : ''} aria-pressed={r.status === s.id} onClick={() => r.status !== s.id && void save(r, { status: s.id })}>{s.label}</button>)}</span>
                <span><small>{r.at ? `${timeAgo(r.at)}${r.by ? `, ${r.by}` : ''}` : 'Not yet'}</small></span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
