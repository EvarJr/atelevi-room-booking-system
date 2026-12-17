import { MapPin, Navigation } from 'lucide-react'
import { t } from '../i18n'
import { mapDirectionsUrl, mapEmbedUrl, mapOpenUrl } from './map'

/** A real map of the guest house. Nothing loads until the page needs it, and no API key is used. */
export function LocationMap({ lat, lng, address, height = 320 }: { lat: number; lng: number; address?: string; height?: number }) {
  return (
    <div className="location-map">
      <div className="location-map__frame" style={{ height }}>
        <span className="location-map__wait"><MapPin size={26} aria-hidden /> {t('Loading the map…')}</span>
        <iframe title={t('Map of the guest house')} src={mapEmbedUrl(lat, lng)} loading="lazy" referrerPolicy="no-referrer" style={{ height }} />
      </div>
      <div className="location-map__bar">
        <span className="location-map__where"><MapPin size={18} /><span><strong>{t('Find us here')}</strong><small>{address || t('Our location')}</small></span></span>
        <span className="location-map__links">
          <a className="button" href={mapDirectionsUrl(lat, lng)} target="_blank" rel="noreferrer"><Navigation size={15} /> {t('Get directions')}</a>
          <a href={mapOpenUrl(lat, lng)} target="_blank" rel="noreferrer">{t('Open in Google Maps')}</a>
        </span>
      </div>
    </div>
  )
}
