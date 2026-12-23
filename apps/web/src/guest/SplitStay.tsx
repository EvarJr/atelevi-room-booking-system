import { useMemo, useState } from 'react'
import { ArrowRight, BedDouble, Check, Minus, Plus, Repeat2, Undo2, Users } from 'lucide-react'
import { app, availability, booking, checkSelection, guestRoomName, patchSearch, pricing, search } from '../state'
import { fmtRange, fmtShort, toDay } from '@atelevi/domain/dates'
import { splitOptions } from '@atelevi/domain/split'
import { SPLIT_LIMITS } from '@atelevi/domain/split'
import type { RoomSelection } from '@atelevi/domain/types'
import { Button, Notice, Photo, go, peso } from '../ui'
import { RoomDetail } from './RoomDetail'
import { suggestChains } from './splitSets'
import { guestsCount, nightsText, t } from '../i18n'

const dayLabel = fmtShort

/** Room by room booking: shown when a super admin turned it on and no room is free for the whole stay.
 *  The guest picks a room for the first nights, we show what is free next, and so on until check-out.
 *  Each room the guest asked for moves on its own. */
export function SplitStay() {
  const st = app.use(), s = search.use(), cfg = booking.use()
  const av = useMemo(() => availability(st), [st])
  const rooms = st.published.rooms
  const maxHere = Math.max(1, ...rooms.map((r) => r.capacity + r.maxExtra))
  const minCount = Math.max(1, Math.ceil(s.adults / maxHere))
  const maxCount = Math.min(s.adults, SPLIT_LIMITS.chains)
  const [asked, setAsked] = useState(minCount)
  const count = Math.min(maxCount, Math.max(minCount, asked))
  const [detail, setDetail] = useState<string | null>(null)
  const [allSets, setAllSets] = useState(false), [own, setOwn] = useState(false)
  // every way to cover the stay by moving between rooms, cheapest first (priced like the review page)
  const sets = useMemo(() => suggestChains(st, s, cfg.minNights), [st, s.checkIn, s.checkOut, s.adults, s.kids, s.rooms, s.promo, cfg.minNights])   // eslint-disable-line react-hooks/exhaustive-deps
  const showOwn = own || !sets.length || s.chain.length > 0

  // who sleeps in each room: adults shared evenly, kids shared out one by one
  const parties = Array.from({ length: count }, (_, k) => ({ n: Math.floor(s.adults / count) + (k < s.adults % count ? 1 : 0), kids: s.kids.filter((_, i) => i % count === k) }))
  const piecesOf = (k: number) => s.chain.filter((r) => r.slot === k)
  const endOf = (k: number) => piecesOf(k).reduce((e, r) => (r.to! > e ? r.to! : e), s.checkIn)
  const slot = parties.findIndex((_, k) => endOf(k) < s.checkOut)
  const done = s.chain.length > 0 && slot < 0

  const units = av.placeRanges(s.chain.map((r) => ({ roomId: r.roomId, from: toDay(r.from!), to: toDay(r.to!) })))
  const taken = s.chain.map((r, i) => ({ roomId: units?.[i] ?? r.roomId, from: toDay(r.from!), to: toDay(r.to!) }))
  const options = slot >= 0 ? splitOptions(av.withTaken(taken), rooms, { adults: parties[slot].n, kids: parties[slot].kids.length }, endOf(slot), s.checkOut, cfg.minNights) : []
  const name = (id: string) => guestRoomName(st, id)

  const add = (lead: string, unit: string, to: string) => {
    const room = rooms.find((r) => r.id === lead)!, n = parties[slot].n, roomId = unit // the real room, so two guests of one room type never share it
    const piece: RoomSelection = { roomId, adults: Math.min(n, room.capacity), extra: Math.max(0, n - room.capacity), kids: parties[slot].kids, from: endOf(slot), to, slot }
    patchSearch({ chain: [...s.chain, piece] })
  }
  const undo = () => patchSearch({ chain: s.chain.slice(0, -1).length ? s.chain.slice(0, -1) : [] })
  const check = done ? checkSelection(st, s) : null

  return (
    <section className="split-stay" aria-label={t('Stay in more than one room')}>
      <div className="split-head">
        <Repeat2 />
        <div>
          <strong>{t('No single room is free for all {nights}.', { nights: nightsText(Math.round((toDay(s.checkOut) - toDay(s.checkIn)))) })}</strong>
          <span>{t('You can still stay with us: pick a room for the first nights, then we show what is free for the rest. You move to another room on the day it changes.')}</span>
        </div>
      </div>

      {s.chain.length === 0 && sets.length > 0 && (
        <div className="split-sets">
          <h3>{t('{n} ways to stay, cheapest first', { n: sets.length })}</h3>
          <p>{t('Each one moves you to another room on the day it changes. Tap Review and send on the one you like.')}</p>
          <ul>{sets.slice(0, allSets ? sets.length : 4).map((c, i) => (
            <li key={i} className="split-set">
              <div className="split-set__rooms">{Array.from({ length: c.rooms }, (_, k) => (
                <div key={k}>{c.rooms > 1 && <strong>{t('Room {n}', { n: k + 1 })}</strong>}
                  {c.chain.filter((r) => r.slot === k).map((r, j) => <span key={r.from} className="split-piece">{j > 0 && <ArrowRight size={13} />} {name(r.roomId)} · {fmtRange(r.from!, r.to!)}</span>)}
                </div>))}</div>
              <div className="split-set__buy"><b>{peso(c.total)}</b>{i === 0 && <small className="fit-tag"><Check size={13} /> {t('Lowest price')}</small>}
                <Button onClick={() => { patchSearch({ chain: c.chain }); go('/review') }}>{t('Review and send')} <ArrowRight size={16} /></Button></div>
            </li>))}</ul>
          {sets.length > 4 && <button type="button" className="link-button" onClick={() => setAllSets(!allSets)}>{allSets ? t('Show fewer pairings') : t('Show all {n} pairings', { n: sets.length })}</button>}
          {!showOwn && <button type="button" className="link-button" onClick={() => setOwn(true)}>{t('Or choose each room yourself')}</button>}
        </div>
      )}

      {showOwn && s.chain.length === 0 && maxCount > minCount && (
        <div className="mini-stepper split-count"><span>{t('Rooms needed')}</span>
          <button aria-label={t('Fewer rooms')} disabled={count <= minCount} onClick={() => setAsked(count - 1)}><Minus /></button><b>{count}</b>
          <button aria-label={t('More rooms')} disabled={count >= maxCount} onClick={() => setAsked(count + 1)}><Plus /></button></div>
      )}

      {s.chain.length > 0 && (
        <ol className="split-steps">
          {parties.map((_, k) => piecesOf(k).length > 0 && (
            <li key={k}>
              {count > 1 && <strong>{t('Room {n}', { n: k + 1 })}</strong>}
              {piecesOf(k).map((r) => <span key={r.from} className="split-piece"><Check size={14} /> {name(r.roomId)} · {fmtRange(r.from!, r.to!)}</span>)}
            </li>
          ))}
        </ol>
      )}

      {showOwn && slot >= 0 && (
        <div className="split-pick">
          <h3>{count > 1 ? t('Room {n}: pick a room from {date}', { n: slot + 1, date: dayLabel(endOf(slot)) }) : t('Pick a room from {date}', { date: dayLabel(endOf(slot)) })}</h3>
          <p>{t('For {guests}. Each stay in one room is at least {nights}, except the last one.', { guests: guestsCount(parties[slot].n + parties[slot].kids.length), nights: nightsText(cfg.minNights) })}</p>
          {options.length === 0 && <Notice tone="danger" title={t('Nothing is free to continue from {date}', { date: dayLabel(endOf(slot)) })}>{t('Go back one step, try other dates, or message us on Messenger.')}</Notice>}
          {options.map((o) => {
            const info = st.rooms.find((r) => r.id === o.roomId), room = rooms.find((r) => r.id === o.roomId)!, from = endOf(slot), n = parties[slot].n
            const priceTo = (to: string) => { const q = pricing(st).quote({ checkIn: from, checkOut: to, rooms: [{ roomId: o.roomId, adults: Math.min(n, room.capacity), extra: Math.max(0, n - room.capacity), kids: parties[slot].kids }], promoCode: s.promo || undefined }); return q.ok ? q.total : null }
            return (
              <article key={o.roomId} className="room-card split-card">
                <div className="room-photo room-photo--click" onClick={() => setDetail(o.roomId)}><Photo src={info?.photos[0]} focus={info?.focus?.[0]} alt={t('{name} room', { name: name(o.roomId) })} /></div>
                <div className="room-info">
                  <div>
                    <button className="room-title room-title--click" onClick={() => setDetail(o.roomId)} aria-label={t('See details of {name}', { name: name(o.roomId) })}><h3>{name(o.roomId)}</h3>{info?.floorNote && <span>{info.floorNote}</span>}</button>
                    <p>{info?.tagline}</p>
                    <div className="room-meta"><span><Users size={16} /> {t('Sleeps {n}', { n: room.capacity })}</span>{room.maxExtra > 0 && <span><BedDouble size={16} /> {t('Up to {n} extra', { n: room.maxExtra })}</span>}</div>
                  </div>
                  <div className="split-ends">
                    <small>{t('Stay in this room until')}</small>
                    {o.ends.map((e) => { const price = priceTo(e); return (
                      <button key={e} className="split-end" onClick={() => add(o.roomId, o.unit, e)}>
                        <b>{dayLabel(e)}{e === s.checkOut ? ` ${t('(check-out)')}` : ''}</b>
                        <span>{nightsText(toDay(e) - toDay(from))}{price != null ? ` · ${peso(price)}` : ''}</span>
                      </button>
                    ) })}
                  </div>
                  <div className="room-actions"><Button variant="ghost" onClick={() => setDetail(o.roomId)}>{t('Details')}</Button></div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {s.chain.length > 0 && <button className="link-small" onClick={undo}><Undo2 size={14} /> {t('Undo last room')}</button>}
      {done && check && (check.ok
        ? <div className="split-done"><div className="tray-total"><span>{t('Total for {nights}', { nights: nightsText(Math.round(toDay(s.checkOut) - toDay(s.checkIn))) })}</span><strong>{peso(check.quote.total)}</strong></div>
            <Button className="cta-twitch" onClick={() => go('/review')}>{t('Review and send')} <ArrowRight size={18} /></Button></div>
        : <Notice tone="danger" title={t('A room is no longer free')}>{t('Undo the last room and pick again.')}</Notice>)}
      
      {detail && <RoomDetail roomId={detail} selected={false} onSelect={() => setDetail(null)} onClose={() => setDetail(null)} />}
    </section>
  )
}
