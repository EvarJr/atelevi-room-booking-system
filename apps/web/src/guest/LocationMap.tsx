import { MapPin, Navigation } from 'lucide-react'
import { mapDirectionsUrl, mapEmbedUrl, mapOpenUrl } from './map'

/** A real map of the guest house. Nothing loads until the page needs it, and no API key is used. */
export function LocationMap({ lat, lng, address, height = 320 }: { lat: number; lng: number; address?: string; height?: number }) {
  return (
    <div className="location-map">
      <iframe title="Map of the guest house" src={mapEmbedUrl(lat, lng)} loading="lazy" referrerPolicy="no-referrer" style={{ height }} />
      <div className="location-map__bar">
        <span className="location-map__where"><MapPin size={18} /><span><strong>Find us here</strong><small>{address || 'Our location'}</small></span></span>
        <span className="location-map__links">
          <a className="button" href={mapDirectionsUrl(lat, lng)} target="_blank" rel="noreferrer"><Navigation size={15} /> Get directions</a>
          <a href={mapOpenUrl(lat, lng)} target="_blank" rel="noreferrer">Open in Google Maps</a>
        </span>
      </div>
    </div>
  )
}
