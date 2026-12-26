// Step before the rooms when several hotels are on: which hotels can take these dates, and from how much.
import { useEffect, useState } from 'react'
import { Star, MapPin } from 'lucide-react'
import { fmtRange } from '@atelevi/domain/dates'
import { getHotels, getOffers, type HotelOffer, type PublicHotel } from '../lib/api'
import { pickedHotel, setGuestHotel } from '../lib/hotel'
import { loadLive } from '../live'
import { search } from '../state'
import { Button, peso } from '../ui'
import { nightsText, t } from '../i18n'

type List = { enabled: boolean; hotels: PublicHotel[] }
let cached: Promise<List> | null = null
/** The hotels list, fetched once per visit. Off, or only one hotel, means the page behaves as it always did. */
export function useHotels(): List | null {
  const [v, setV] = useState<List | null>(null)
  useEffect(() => { cached ??= getHotels().catch(() => ({ enabled: false, hotels: [] })); void cached.then(setV) }, [])
  return v
}
/** True when guests should choose a hotel first. */
export const needsHotelChoice = (l: List | null, picked: unknown) => !!l && l.enabled && l.hotels.length > 1 && !picked

export async function chooseHotel(h: PublicHotel) { setGuestHotel({ id: h.id, name: h.name, mode: h.mode }); await loadLive() }
export async function backToHotels() { setGuestHotel(null); await loadLive() }

export function HotelPicker({ hotels }: { hotels: PublicHotel[] }) {
  const s = search.use()
  const [offers, setOffers] = useState<Record<string, HotelOffer> | null>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState('')
  useEffect(() => {
    let live = true; setOffers(null); setFailed(false)
    getOffers(s.checkIn, s.checkOut, Math.max(1, s.adults)).then((r) => { if (live) setOffers(Object.fromEntries(r.offers.map((o) => [o.id, o]))) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [s.checkIn, s.checkOut, s.adults])
  const sold = (h: PublicHotel) => { const o = offers?.[h.id]; return !!o && (o.freeRooms === 0 || o.from === null) }
  const rank = (h: PublicHotel) => (sold(h) ? 1 : 0)
  const list = [...hotels].sort((a, b) => rank(a) - rank(b))
  return (
    <section className="hotel-pick" aria-label={t('Hotels')}>
      <h2>{t('Where would you like to stay?')}</h2>
      <p className="muted">{fmtRange(s.checkIn, s.checkOut)}</p>
      {failed && <p className="hotel-pick__note">{t('We could not check the prices just now. You can still pick a hotel.')}</p>}
      <div className="hotel-pick__list">
        {list.map((h) => {
          const o = offers?.[h.id], gone = sold(h)
          return (
            <article key={h.id} className={`hotel-card${gone ? ' is-sold' : ''}`}>
              {h.photo ? <img src={h.photo} alt="" loading="lazy" /> : <div className="hotel-card__blank" aria-hidden="true" />}
              <div className="hotel-card__body">
                <h3>{h.name}</h3>
                <p className="hotel-card__meta">
                  {h.stars ? <span className="hotel-card__stars" aria-label={t('{n} stars', { n: h.stars })}>{Array.from({ length: h.stars }, (_, i) => <Star key={i} size={13} fill="currentColor" />)}</span> : null}
                  {h.area && <span><MapPin size={13} /> {h.area}</span>}
                </p>
                {h.description && <p className="hotel-card__text">{h.description}</p>}
                <div className="hotel-card__foot">
                  <div>
                    {!o ? <span className="muted">{failed ? '' : t('Checking…')}</span> : gone ? <strong>{t('No rooms for these dates')}</strong> : (
                      <>
                        <span className="hotel-card__from">{t('from')} <strong>{peso(o.from!)}</strong></span>
                        <small> {t('for {nights}', { nights: nightsText(o.nights) })}</small>
                        {o.freeRooms !== null && o.freeRooms <= 3 && <small className="hotel-card__low"> · {t('{n} left', { n: o.freeRooms })}</small>}
                        {o.freeRooms === null && <small className="hotel-card__low"> · {t('Subject to confirmation')}</small>}
                      </>
                    )}
                  </div>
                  <Button disabled={gone || !!busy} onClick={() => { setBusy(h.id); void chooseHotel(h).finally(() => setBusy('')) }}>{busy === h.id ? t('Opening…') : t('See rooms')}</Button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

/** Shown above the rooms of the chosen hotel: which hotel this is, a way back, and the "subject to confirmation" note. */
export function HotelBar() {
  const h = pickedHotel.use()
  const [busy, setBusy] = useState(false)
  if (!h) return null
  return (
    <div className="hotel-bar">
      <div><strong>{h.name}</strong>{h.mode === 'request' && <small> · {t('Rooms and prices are subject to confirmation by the hotel.')}</small>}</div>
      <button type="button" className="link-btn" disabled={busy} onClick={() => { setBusy(true); void backToHotels().finally(() => setBusy(false)) }}>{t('Change hotel')}</button>
    </div>
  )
}
