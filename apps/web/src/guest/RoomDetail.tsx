import { trackRoomView } from '../lib/activity'
import { RoomTour } from './RoomTour'
import { useEffect, useRef, useState } from 'react'
import { BedDouble, Check, ChevronLeft, ChevronRight, PawPrint, Play, Ruler, Users } from 'lucide-react'
import { videoOf } from '@atelevi/domain/video'
import { app, bookedMap } from '../state'
import { withExploreDefaults } from '@atelevi/domain/explore'
import { fmtRange, fromDay, todayIso, toDay } from '@atelevi/domain/dates'
import { Button, Modal, Photo, badgeVars, peso } from '../ui'
import { guestsCount, kidsText, t } from '../i18n'

export function RoomDetail({ roomId, selected = false, onSelect, onBook, onClose, hidePrice = false }: { roomId: string; selected?: boolean; onSelect?: () => void; onBook?: () => void; onClose: () => void; /** inside a package the room's own nightly price is not shown: the package price is the price */ hidePrice?: boolean }) {
  const st = app.use()
  const info = st.rooms.find((r) => r.id === roomId)!
  const pets = withExploreDefaults(st.hotel.explore).pets
  const price = st.published.rooms.find((r) => r.id === roomId)!
  useEffect(() => { trackRoomView(roomId) }, [roomId])
  const [i, setI] = useState(0), touch = useRef<number | null>(null)
  const today = toDay(todayIso())
  const booked = (bookedMap(st)[roomId] || []).filter(([, e]) => e > today).sort((a, b) => a[0] - b[0]).slice(0, 6)
  const photos = info.photos.length ? info.photos : ['']
  const go = (d: number) => setI((x) => (x + d + photos.length) % photos.length)
  return (
    <Modal title={info.name} onClose={onClose} wide glass>
      <div className="gallery" tabIndex={photos.length > 1 ? 0 : undefined} aria-roledescription="carousel" aria-label={t('{name} photos', { name: info.name })}
        onKeyDown={(e) => { if (photos.length < 2) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) }}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
        onTouchEnd={(e) => { if (touch.current == null || photos.length < 2) return; const dx = e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1) }}>
        <div className="gallery__track" style={{ transform: `translateX(-${i * 100}%)` }}>
          {photos.map((p, n) => (
            <div className="gallery__slide" key={n} aria-hidden={n !== i}>
              {p && <img className="gallery__bg" src={p} alt="" aria-hidden loading="lazy" />}
              <Photo src={p} alt={t('{name}, photo {n}', { name: info.name, n: n + 1 })} className="gallery__img" />
            </div>
          ))}
        </div>
        {photos.length > 1 && (
          <>
            <button className="gallery__nav gallery__nav--prev" aria-label={t('Previous photo')} onClick={() => go(-1)}><ChevronLeft /></button>
            <button className="gallery__nav gallery__nav--next" aria-label={t('Next photo')} onClick={() => go(1)}><ChevronRight /></button>
            <span className="gallery__count">{i + 1} / {photos.length}</span>
          </>
        )}
      </div>
      <RoomTour info={info} />
      <RoomVideo link={info.video} name={info.name} />
      <div className="detail-cols">
        <div>
          {(info.floorNote || info.badge) && <p className="detail-tag">{info.badge && <span className="badge-chip" style={badgeVars(info.badgeColor)}>{t(info.badge)}</span>}{info.floorNote}</p>}
          <p>{info.description}</p>
          <div className="room-meta detail-meta">
            <span><BedDouble size={16} /> {info.bed}</span><span><Ruler size={16} /> {info.size}</span>
            <span><Users size={16} /> {t('Sleeps {n}', { n: price.capacity })}{price.maxExtra ? `, ${t('up to {n} extra', { n: price.maxExtra })}` : ''}{price.maxKids != null ? `, ${t('up to {kids}', { kids: kidsText(price.maxKids) })}` : ''}</span>
          </div>
          <h3>{t('What is included')}</h3>
          <ul className="amenity-list">{info.amenities.map((a) => <li key={a}><Check size={15} /> {a}</li>)}</ul>
          {info.pets && pets.items.length > 0 && (
            <section className="pet-policy" aria-label={pets.title}>
              <h3><PawPrint size={18} /> {pets.title}</h3>
              <ul>{pets.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </section>
          )}
        </div>
        <div>
          {!hidePrice && <>
          <h3>{t('Price per night')}</h3>
          <table className="rate-view">
            <tbody>
              {Object.entries(price.rates).map(([n, v], i) => <tr key={n}><td>{guestsCount(+n)}{i === 0 && +n > 1 ? ` ${t('or fewer')}` : ''}</td><td>{peso(v)}</td></tr>)}
              {price.maxExtra > 0 && <tr><td>{t('Each extra person (up to {n})', { n: price.maxExtra })}</td><td>+{peso(price.extraFee)}</td></tr>}
            </tbody>
          </table>
          <p className="muted-note">{t('Peak season and promos are added in your price breakdown.')}</p>
          </>}
          <h3>{t('Already booked soon')}</h3>
          {booked.length === 0 ? <p className="muted-note">{t('No bookings coming up.')}</p> : <ul className="booked-list">{booked.map(([s, e]) => <li key={s}>{fmtRange(fromDay(s), fromDay(e))}</li>)}</ul>}
        </div>
      </div>
      <div className="modal__foot"><Button variant="ghost" onClick={onClose}>{t('Close')}</Button>{onBook ? <Button onClick={onBook}>{t('Book room')}</Button> : onSelect && <Button variant={selected ? 'secondary' : 'primary'} onClick={() => { onSelect(); onClose() }}>{selected ? <><Check size={18} /> {t('Selected, remove')}</> : t('Select room')}</Button>}</div>
    </Modal>
  )
}

/** The room video. Nothing loads from the video site until the guest taps play, so the page stays fast and private. */
function RoomVideo({ link, name }: { link?: string; name: string }) {
  const [on, setOn] = useState(false), v = videoOf(link)
  if (!v) return null
  return (
    <div className="room-video">
      {!on
        ? <button type="button" className="room-video__play" onClick={() => setOn(true)}><span><Play size={22} fill="currentColor" /></span><strong>{t('Watch the room video')}</strong></button>
        : v.kind === 'file'
          ? <video className="room-video__frame" src={v.src} controls autoPlay playsInline preload="metadata" aria-label={t('{name} video', { name })} />
          : <iframe className="room-video__frame" src={v.src} title={t('{name} video', { name })} loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    </div>
  )
}
