import { useMemo } from 'react'
import { CalendarSearch } from 'lucide-react'
import { app, availability, patchSearch, pricing, search, visibleRooms } from '../state'
import { fmtRange, fromDay, toDay, todayIso } from '@atelevi/domain/dates'
import { nearbyDates } from '@atelevi/domain/nearby'
import { Notice, peso } from '../ui'
import { t } from '../i18n'

/** Shown when every room is taken on the dates the guest picked: the closest dates with the same number of nights that have a room, one tap to switch. */
export function NearbyDates() {
  const st = app.use(), s = search.use()
  const found = useMemo(() => {
    const av = availability(st), pr = pricing(st), rooms = visibleRooms(st)
    const ci = toDay(s.checkIn), co = toDay(s.checkOut)
    const stay = (a: number, b: number) => {
      let best: number | null = null
      for (const info of rooms) {
        if (av.roomStatus(info.id, a, b).status !== 'available') continue
        const room = st.published.rooms.find((r) => r.id === info.id); if (!room) continue
        const here = Math.min(s.adults, room.capacity + room.maxExtra)
        const q = pr.quote({ checkIn: fromDay(a), checkOut: fromDay(b), rooms: [{ roomId: info.id, adults: Math.min(here, room.capacity), extra: Math.max(0, here - room.capacity), kids: s.kids.length <= (room.maxKids ?? Infinity) ? s.kids : [] }], promoCode: s.promo || undefined })
        if (q.ok && (best === null || q.total < best)) best = q.total
      }
      return best
    }
    return nearbyDates((a, b) => stay(a, b) !== null, ci, co, toDay(todayIso())).map((n) => ({ ...n, from: stay(n.checkIn, n.checkOut)! }))
  }, [st, s.checkIn, s.checkOut, s.adults, s.kids, s.promo])
  if (!found.length) return null
  return (
    <div className="container nearby-dates" data-tour="nearby">
      <Notice tone="info" title={t('Rooms are free on nearby dates')} icon={<CalendarSearch />}>
        <span>{t('Every room is taken on your dates. Same number of nights, these dates have a room:')}</span>
        <span className="nearby-dates__list">
          {found.map((n) => (
            <button key={n.checkIn} type="button" className="button button--secondary" onClick={() => patchSearch({ checkIn: fromDay(n.checkIn), checkOut: fromDay(n.checkOut), selected: [], split: {} })}>
              {fmtRange(fromDay(n.checkIn), fromDay(n.checkOut))} · {t('from {price}', { price: peso(n.from) })}
            </button>
          ))}
        </span>
      </Notice>
    </div>
  )
}
