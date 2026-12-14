import { useMemo } from 'react'
import type { staffApi } from '../lib/staffApi'

export type Cal = Awaited<ReturnType<typeof staffApi.roomCalendar>>
const label = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }

/** One month, every room: a row per room, a column per day. Staff only, so names are shown. */
export function RoomGrid({ cal, month, onDay, picked }: { cal: Cal; month: string; onDay: (d: string) => void; picked: string }) {
  const days = useMemo(() => { const [y, m] = month.split('-').map(Number); return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`) }, [month])
  const cover = (roomId: string, d: string) => cal.stays.find((s) => s.roomId === roomId && s.from <= d && d < s.to)
  return (
    <div className="rc-scroll">
      <table className="rc-grid" aria-label={`Rooms by day for ${label(month)}`}>
        <thead><tr><th scope="col">Room</th>{days.map((d) => <th scope="col" key={d} className={`${d === cal.today ? 'is-today' : ''} ${d === picked ? 'is-picked' : ''}`}><button type="button" onClick={() => onDay(d)} aria-label={`Open ${d}`}>{Number(d.slice(8))}</button></th>)}</tr></thead>
        <tbody>
          {cal.rooms.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.name}</th>
              {days.map((d) => { const s = cover(r.id, d); return <td key={d} onClick={() => onDay(d)} className={s ? 'busy' : ''} title={s ? `${s.who || 'Booked'} · ${s.from} to ${s.to}${s.ref ? ` · ${s.ref}` : ''}` : 'Free'} style={s ? { background: `hsl(${hue(s.key || s.who)} 55% 82%)` } : undefined}>{s && d === (s.from > days[0] ? s.from : days[0]) ? <span>{(s.who || 'Booked').slice(0, 14)}</span> : ''}</td> })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
