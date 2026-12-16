import { useEffect, useState } from 'react'
import { LIVE, app } from '../state'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { refreshStaff, staffSession } from './session'
import { OPEN_ONCE, Quotation } from './Inquiries'
import { Button, Notice, go, statusClass, toast } from '../ui'

/** Shown on the "Inquiry ready" page to a signed-in staff member who made the inquiry for a guest: copy the quotation, mark it Quoted,
 *  and, once the guest confirms, go straight to the inquiry to mark it Booked (that page runs the "Before you book" checks). */
export default function SentStaff({ code }: { code: string }) {
  const ss = staffSession.use(), st = app.use()
  const [row, setRow] = useState<InquiryRow | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { if (ss.phase === 'loading') void refreshStaff() }, [ss.phase])
  useEffect(() => {
    if (ss.phase !== 'in') return
    let dead = false
    ;(async () => {
      try {
        const list = await staffApi.inquiries({ q: code })
        const hit = list.inquiries.find((i) => i.refCode === code)
        if (hit && !dead) setRow((await staffApi.inquiry(hit.id)).inquiry)
      } catch (e) { if (!dead) setError(e instanceof ApiError ? e.text : 'Could not load this inquiry.') }
    })()
    return () => { dead = true }
  }, [ss.phase, code])
  if (ss.phase !== 'in' || (!row && !error)) return null
  const roomName = (id: string) => st.rooms.find((r) => r.id === id)?.name ?? id
  const markQuoted = async () => {
    if (!row || busy) return
    setBusy(true); setError('')
    try { await staffApi.setStatus(row.id, 'Quoted'); setRow({ ...row, status: 'Quoted' }); toast('Marked Quoted. Waiting for the guest.') }
    catch (e) { setError(e instanceof ApiError ? e.text : 'Could not change the status.') } finally { setBusy(false) }
  }
  const book = () => { if (!row) return; try { sessionStorage.setItem(OPEN_ONCE, row.id) } catch { /* it only saves a tap */ } go('/staff/inquiries') }
  const editable = row?.canEdit !== false
  return (
    <section className="sent-staff" aria-label="Staff">
      <h2>For staff</h2>
      {error && <Notice tone="danger" title={error} />}
      {row && (
        <>
          <p className="sent-staff__status">Status <span className={statusClass(row.status)}>{row.status}</span></p>
          {row.status === 'Booked'
            ? <p className="row-sub">This inquiry is already booked.</p>
            : <>
                <Quotation inquiry={row} roomName={roomName} />
                <ol className="sent-staff__steps">
                  <li><b>Copy the quotation</b> and paste it in the guest's chat.</li>
                  <li><b>Quote sent?</b> Mark it so the team knows it is waiting for the guest.</li>
                  <li><b>Guest confirmed?</b> Open the inquiry to mark it Booked. The system rechecks the details first.</li>
                </ol>
                <div className="sent-staff__actions">
                  <Button variant="secondary" onClick={() => void markQuoted()} disabled={!editable || busy || row.status === 'Quoted'}>{row.status === 'Quoted' ? 'Quote sent' : busy ? 'Saving…' : 'Mark quote sent'}</Button>
                  <Button onClick={book} disabled={!editable}>Guest confirmed: book it</Button>
                </div>
                {!editable && <p className="row-sub">This inquiry is tagged to another admin. Only they or a super admin can change it.</p>}
              </>}
        </>
      )}
    </section>
  )
}
