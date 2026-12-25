import { useEffect, useState } from 'react'
import { getInterest } from '../lib/api'
import { app, availability, LIVE } from '../state'

/** How many guests asked about each room for these dates in the last week, with identical rooms added together. Counts only, never who. Empty until it loads, or if it cannot. */
export function useInterest(checkIn: string, checkOut: string): (roomId: string) => number {
  const [by, setBy] = useState<Record<string, number>>({})
  const st = app.use()
  useEffect(() => {
    if (!LIVE || !checkIn || !checkOut || checkOut <= checkIn) { setBy({}); return }
    let live = true
    getInterest(checkIn, checkOut).then((r) => { if (live) setBy(r) }).catch(() => { if (live) setBy({}) })
    return () => { live = false }
  }, [checkIn, checkOut])
  const av = availability(st)
  return (roomId) => av.group(roomId).reduce((n, id) => n + (by[id] ?? 0), 0)
}
