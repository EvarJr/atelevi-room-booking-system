import { useEffect, useMemo, useState } from 'react'
import { occupancy } from '@atelevi/domain/finance'
import { Notice } from '../ui'
import { ApiError, staffApi } from '../lib/staffApi'

type Cal = Awaited<ReturnType<typeof staffApi.roomCalendar>>
const label = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }

/** One month, every room: a row per room, a column per day. Staff only, so names are shown. */
export function RoomCalendars() {
  const [cal, setCal] = useState<Cal | null>(null), [bad, setBad] = useState(''), [month, setMonth] = useState('')
  useEffect(() => { staffApi.roomCalendar().then((c) => { setCal(c); setMonth(c.months.includes(c.today.slice(0, 7)) ? c.today.slice(0, 7) : c.months[0]) }).catch((e) => setBad(e instanceof ApiError ? e.text : 'Could not load the calendar.')) }, [])
  const days = useMemo(() => { if (!month) return []; const [y, m] = month.split('-').map(Number); return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`) }, [month])
  if (bad) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!cal) return <p className="muted-note" aria-busy="true">Loading…</p>
  const occ = occupancy(cal.stays, cal.rooms.length, month)
  const cover = (roomId: string, d: string) => cal.stays.find((s) => s.roomId === roomId && s.from <= d && d < s.to)
  return (
    <div className="rc">
      <div className="toolbar">
        <label className="search-mini">Month <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Calendar month">{cal.months.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select></label>
        <span className="muted-note">{occ.sold} of {occ.available} room nights sold · {occ.pct}% occupancy</span>
      </div>
      <div className="rc-scroll">
        <table className="rc-grid" aria-label={`Room calendar for ${label(month)}`}>
          <thead><tr><th scope="col">Room</th>{days.map((d) => <th scope="col" key={d} className={d === cal.today ? 'is-today' : ''}>{Number(d.slice(8))}</th>)}</tr></thead>
          <tbody>
            {cal.rooms.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.name}</th>
                {days.map((d) => { const s = cover(r.id, d); return <td key={d} className={s ? 'busy' : ''} title={s ? `${s.who || 'Booked'} · ${s.from} to ${s.to}${s.ref ? ` · ${s.ref}` : ''}` : 'Free'} style={s ? { background: `hsl(${hue(s.key || s.who)} 55% 82%)` } : undefined}>{s && d === (s.from > days[0] ? s.from : days[0]) ? <span>{(s.who || 'Booked').slice(0, 14)}</span> : ''}</td> })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted-note">Hover a block for the stay. The calendar shows the months on the staff board.</p>
    </div>
  )
}
