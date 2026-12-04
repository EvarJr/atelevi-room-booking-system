import { useState } from 'react'
import { BedDouble, Check, ChevronLeft, ChevronRight, Ruler, Users } from 'lucide-react'
import { app, bookedMap } from '../state'
import { fmtRange, fromDay, todayIso, toDay } from '@atelevi/domain/dates'
import { Button, Modal, Photo, peso } from '../ui'

export function RoomDetail({ roomId, selected = false, onSelect, onBook, onClose }: { roomId: string; selected?: boolean; onSelect?: () => void; onBook?: () => void; onClose: () => void }) {
  const st = app.use()
  const info = st.rooms.find((r) => r.id === roomId)!
  const price = st.published.rooms.find((r) => r.id === roomId)!
  const [i, setI] = useState(0)
  const today = toDay(todayIso())
  const booked = (bookedMap(st)[roomId] || []).filter(([, e]) => e > today).sort((a, b) => a[0] - b[0]).slice(0, 6)
  const photos = info.photos.length ? info.photos : ['']
  return (
    <Modal title={info.name} onClose={onClose} wide glass>
      <div className="gallery">
        <Photo src={photos[i]} alt={`${info.name}, photo ${i + 1}`} />
        {photos.length > 1 && (
          <>
            <button className="gallery__nav gallery__nav--prev" aria-label="Previous photo" onClick={() => setI((i + photos.length - 1) % photos.length)}><ChevronLeft /></button>
            <button className="gallery__nav gallery__nav--next" aria-label="Next photo" onClick={() => setI((i + 1) % photos.length)}><ChevronRight /></button>
            <span className="gallery__count">{i + 1} / {photos.length}</span>
          </>
        )}
      </div>
      <div className="detail-cols">
        <div>
          <p className="detail-tag">{info.floorNote}</p>
          <p>{info.description}</p>
          <div className="room-meta detail-meta">
            <span><BedDouble size={16} /> {info.bed}</span><span><Ruler size={16} /> {info.size}</span>
            <span><Users size={16} /> Sleeps {price.capacity}{price.maxExtra ? `, up to ${price.maxExtra} extra` : ''}{price.maxKids != null ? `, up to ${price.maxKids} kid${price.maxKids === 1 ? '' : 's'}` : ''}</span>
          </div>
          <h3>What is included</h3>
          <ul className="amenity-list">{info.amenities.map((a) => <li key={a}><Check size={15} /> {a}</li>)}</ul>
        </div>
        <div>
          <h3>Price per night</h3>
          <table className="rate-view">
            <tbody>
              {Object.entries(price.rates).map(([n, v], i) => <tr key={n}><td>{n} guest{+n > 1 ? 's' : ''}{i === 0 && +n > 1 ? ' or fewer' : ''}</td><td>{peso(v)}</td></tr>)}
              {price.maxExtra > 0 && <tr><td>Each extra person (up to {price.maxExtra})</td><td>+{peso(price.extraFee)}</td></tr>}
            </tbody>
          </table>
          <p className="muted-note">Peak season and promos are added in your price breakdown.</p>
          <h3>Already booked soon</h3>
          {booked.length === 0 ? <p className="muted-note">No bookings coming up.</p> : <ul className="booked-list">{booked.map(([s, e]) => <li key={s}>{fmtRange(fromDay(s), fromDay(e))}</li>)}</ul>}
        </div>
      </div>
      <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Close</Button>{onBook ? <Button onClick={onBook}>Book room</Button> : onSelect && <Button variant={selected ? 'secondary' : 'primary'} onClick={() => { onSelect(); onClose() }}>{selected ? <><Check size={18} /> Selected, remove</> : 'Select room'}</Button>}</div>
    </Modal>
  )
}
