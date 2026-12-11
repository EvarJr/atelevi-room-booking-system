/** What staff call a room on the calendars: the name in the booking sheet + admin label + room name + floor, each said once ("Ground floor" is not repeated when the label already says it). */
export function staffRoomName(label: string | undefined, name: string, floor: string | undefined, sheet?: string): string {
  const parts = [sheet, label, name, floor].map((x) => (x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const low = parts.map((x) => x.toLowerCase())
  return parts.filter((_, i) => !low.some((q, j) => j !== i && q.includes(low[i]) && (q.length > low[i].length || j < i))).join(' · ')
}
