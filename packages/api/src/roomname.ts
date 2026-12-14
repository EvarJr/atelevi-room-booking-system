/** What staff call a room on the calendars: the name in the booking sheet + admin label + room name + floor, each said once ("Ground floor" is not repeated when the label already says it). */
export function staffRoomName(label: string | undefined, name: string, floor: string | undefined, sheet?: string): string {
  const parts = [sheet, label, name, floor].map((x) => (x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const low = parts.map((x) => x.toLowerCase())
  return parts.filter((_, i) => !low.some((q, j) => j !== i && q.includes(low[i]) && (q.length > low[i].length || j < i))).join(' · ')
}

/** The rooms in the order staff arranged them in the Rooms page (the saved content list); a room not saved yet comes after, in its own order. */
export function inSavedOrder<T extends { id: string }>(rooms: T[], saved: { id: string }[]): T[] {
  const at = new Map(saved.map((c, i) => [c.id, i]))
  return rooms.map((r, i) => ({ r, k: at.get(r.id) ?? saved.length + i })).sort((a, b) => a.k - b.k).map((x) => x.r)
}
