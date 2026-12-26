// Owners with more than one hotel pick which one they are working on; every page then shows that hotel only.
import { useEffect, useState } from 'react'
import { staffApi, type Hotel } from '../lib/staffApi'
import { chosenHotel, switchHotel } from '../lib/hotel'
import { DEFAULT_HOTEL } from '@atelevi/domain/hotels'

export function HotelSwitcher() {
  const [list, setList] = useState<Hotel[]>([])
  useEffect(() => { staffApi.multiHotel().then((m) => (m.on ? staffApi.hotels().then((r) => setList(r.hotels)) : undefined)).catch(() => setList([])) }, [])
  if (list.length < 2) return null
  const now = chosenHotel() || DEFAULT_HOTEL
  return (
    <select className="hotel-switch" aria-label="Hotel you are working on" value={list.some((h) => h.id === now) ? now : DEFAULT_HOTEL} onChange={(e) => switchHotel(e.target.value === DEFAULT_HOTEL ? '' : e.target.value)}>
      {list.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
    </select>
  )
}
