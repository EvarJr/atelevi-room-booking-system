import { useEffect, useState } from 'react'
import { ApiError, staffApi } from '../lib/staffApi'
import { Notice, Switch, toast } from '../ui'
import { Card, Field } from './kit'

/** Room by room booking: when no room is free for a guest's whole stay, let them move between rooms. Super admins only. */
export function SplitStayCard() {
  const [cfg, setCfg] = useState<{ on: boolean; minNights: number } | null>(null), [ready, setReady] = useState(true), [error, setError] = useState('')
  useEffect(() => { staffApi.split().then((r) => { setCfg(r.split); setReady(r.ready) }).catch(() => setError('Could not load this setting. Try again in a moment.')) }, [])
  const save = async (next: { on: boolean; minNights: number }) => {
    setError('')
    try { const r = await staffApi.saveSplit(next); setCfg(r.split); toast(r.split.on ? 'Room by room booking is on' : 'Room by room booking is off') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not save. Try again.') }
  }
  return (
    <Card title="Room by room booking" sub="When no room is free for a guest's whole stay, the site offers a stay in more than one room: the guest picks a room for the first nights, then picks from what is free for the rest, until check-out.">
      {error && <Notice tone="danger" title={error} />}
      {!ready && <Notice tone="warning" title="The database needs one more step first">Run 0011_split_stays.sql in the Supabase SQL editor, then turn this on.</Notice>}
      {cfg && <>
        <Switch checked={cfg.on} onChange={(v) => void save({ ...cfg, on: v })} label={cfg.on ? 'On: guests can book room by room when nothing is free for the whole stay' : 'Off: guests only book one room for the whole stay'} />
        <Field label="Shortest stay in one room" hint="The last room of a stay can be shorter. Guests never see a split when a room is free for the whole stay.">
          <select value={cfg.minNights} onChange={(e) => void save({ ...cfg, minNights: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'night' : 'nights'}</option>)}
          </select>
        </Field>
        <p className="muted-note">A guest who splits their stay sends one inquiry. Staff see each room with its own dates, and each room is only closed for its own nights once the inquiry is Booked.</p>
      </>}
    </Card>
  )
}
