import { useEffect, useRef } from 'react'

/** A map the super admin taps or drags a pin on. Leaflet and its styles load only on this screen, so guest pages stay light. */
export function LocationPicker({ lat, lng, onPick, height = 320 }: { lat: number; lng: number; onPick: (lat: number, lng: number) => void; height?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const api = useRef<{ move: (lat: number, lng: number) => void } | null>(null)
  const pick = useRef(onPick); pick.current = onPick

  useEffect(() => {
    let dead = false, cleanup = () => {}
    void (async () => {
      const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
      if (dead || !box.current) return
      const map = L.map(box.current, { scrollWheelZoom: false }).setView([lat, lng], 17)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
      const icon = L.divIcon({ className: 'pin-icon', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 28] })
      const marker = L.marker([lat, lng], { draggable: true, icon, keyboard: true, title: 'The guest house. Drag me, or tap the map.' }).addTo(map)
      const set = (la: number, ln: number) => pick.current(+la.toFixed(6), +ln.toFixed(6))
      map.on('click', (e) => { marker.setLatLng(e.latlng); set(e.latlng.lat, e.latlng.lng) })
      marker.on('dragend', () => { const p = marker.getLatLng(); set(p.lat, p.lng) })
      api.current = { move: (la, ln) => { marker.setLatLng([la, ln]); map.setView([la, ln], Math.max(map.getZoom(), 17)) } }
      cleanup = () => map.remove()
    })()
    return () => { dead = true; cleanup(); api.current = null }
    // the map is built once; later position changes arrive through api.current.move
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { api.current?.move(lat, lng) }, [lat, lng])
  return <div ref={box} className="picker-map" style={{ height }} role="application" aria-label="Map. Tap a place, or drag the pin, to set the guest house location." />
}
