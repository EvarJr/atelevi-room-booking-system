// When the guest picked a room type that has identical rooms (for example three twin rooms on different floors),
// staff choose which real room they get. That room is the one blocked when the inquiry is booked.
import { useEffect, useMemo, useState } from 'react'
import { DoorOpen } from 'lucide-react'
import { toDay } from '@atelevi/domain/dates'
import { app, bookedMap } from '../state'
import { sheetNames, withSheet } from '../lib/sheetNames'
import { roomMeta, staffNameFull } from '../lib/roomMeta'
import { ApiError, staffApi, type InquiryEvent, type InquiryRow } from '../lib/staffApi'
import { Button, Notice, toast } from '../ui'
import { refreshNeedRoom } from './needRoom'

export function RoomChoice({ inquiry, disabled, onSaved }: { inquiry: InquiryRow; disabled: boolean; onSaved: (r: { inquiry: InquiryRow; events: InquiryEvent[] }) => void }) {
  const st = app.use(), sheet = sheetNames.use(), meta = roomMeta.use()
  const name = (id: string) => withSheet(staffNameFull(st.rooms.find((r) => r.id === id)?.name ?? id, meta[id]), sheet[id])
  const group = (id: string) => { const lead = st.published.rooms.find((r) => r.id === id) ?? st.published.rooms.find((r) => r.units?.includes(id)); return lead ? [lead.id, ...(lead.units ?? [])] : [id] }
  const lines = inquiry.selection
  const needs = lines.map((r) => group(r.roomId).length > 1)
  const [pick, setPick] = useState<string[]>(lines.map((r) => r.roomId)), [busy, setBusy] = useState(false)
  useEffect(() => setPick(lines.map((r) => r.roomId)), [inquiry.id, inquiry.checkIn, inquiry.checkOut, JSON.stringify(lines.map((r) => r.roomId + r.chosen))]) // eslint-disable-line react-hooks/exhaustive-deps

  const raw = useMemo(() => bookedMap(st), [st.sheetBooked, st.inquiries]) // eslint-disable-line react-hooks/exhaustive-deps
  const free = (id: string) => !(raw[id] ?? []).some(([a, b]) => a < toDay(inquiry.checkOut) && toDay(inquiry.checkIn) < b)
  if (!needs.some(Boolean)) return null
  const left = inquiry.roomsToChoose ?? 0
  const changed = lines.some((r, i) => needs[i] && (pick[i] !== r.roomId || !r.chosen))
  const clash = pick.some((id, i) => pick.indexOf(id) !== i)
  const save = async () => {
    if (busy || disabled || clash) return
    setBusy(true)
    try { const r = await staffApi.assignRooms(inquiry.id, pick); toast('Room saved'); onSaved(r); void refreshNeedRoom() }
    catch (e) { toast(e instanceof ApiError ? e.text : 'Could not save the room. Try again.') }
    finally { setBusy(false) }
  }
  return (
    <section className={`room-choice ${left ? 'is-required' : ''}`} aria-label="Choose the room">
      <div className="sel-head"><strong><DoorOpen size={16} /> Which room is the guest getting?</strong>{left > 0 && <span className="req-pill">Required before booking</span>}</div>
      {left > 0
        ? <p className="row-sub">The guest picked a type that has more than one room. Choose the real room (floor). Only that room is blocked for these dates when you mark this Booked.</p>
        : <p className="row-sub">Chosen. You can change it until the inquiry is booked.</p>}
      {lines.map((r, i) => needs[i] && (
        <label className="room-choice__row" key={i}>
          <span>{lines.length > 1 ? `Room ${i + 1}` : 'Room'}</span>
          <select disabled={disabled || busy} value={pick[i]} onChange={(e) => setPick(pick.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Real room for line ${i + 1}`}>
            {group(r.roomId).map((id) => <option key={id} value={id} disabled={!free(id) && id !== r.roomId}>{name(id)}{free(id) ? '' : ' · taken'}</option>)}
          </select>
        </label>
      ))}
      {clash && <Notice tone="danger" title="The same room is picked twice" />}
      {!disabled && <div><Button disabled={busy || clash || !changed} onClick={() => void save()}>{busy ? 'Saving…' : left > 0 ? 'Confirm the room' : 'Save the room'}</Button></div>}
    </section>
  )
}
