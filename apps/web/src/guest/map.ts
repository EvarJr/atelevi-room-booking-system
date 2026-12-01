/** Read a place from what a super admin pastes: a Google Maps link, "11.96, 121.92", or a link with ?q=lat,lng. Returns null when no real place is found. */
export function parsePlace(input: string): { lat: number; lng: number } | null {
  const text = decodeURIComponent(input.trim())
  const pats = [/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/, /[?&](?:q|ll|query|destination)=(-?\d{1,2}(?:\.\d+)?)[,+ ]+(-?\d{1,3}(?:\.\d+)?)/, /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/, /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/]
  for (const re of pats) {
    const m = text.match(re)
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng } }
  }
  return null
}
export const mapEmbedUrl = (lat: number, lng: number) => {
  const d = 0.004
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`
}
export const mapOpenUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
export const mapDirectionsUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
