import '../staff-ui.css'
import { useEffect, useState } from 'react'
import { ApiError, staffApi, type InquiryRow } from '../lib/staffApi'
import { refreshStaff, staffSession } from './session'
import { OPEN_ONCE } from './Inquiries'
import { Button, Notice, go, statusClass } from '../ui'

/** Shown on the "Inquiry ready" page to a signed-in staff member who saved the inquiry after the guest confirmed: go straight to it to mark it Booked
 *  (that page runs the "Before you book" checks). */
export default function SentStaff({ code }: { code: string }) {
  const ss = staffSession.use()
  const [row, setRow] = useState<InquiryRow | null>(null), [error, setError] = useState('')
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
                <p className="row-sub">The inquiry is saved. Open it in the Inquiries tab to mark it Booked. The system rechecks the details first, then closes the nights.</p>
                <div className="sent-staff__actions"><Button onClick={book} disabled={!editable}>Open inquiry to mark Booked</Button></div>
                {!editable && <p className="row-sub">This inquiry is tagged to another admin. Only they or a super admin can change it.</p>}
              </>}
        </>
      )}
    </section>
  )
}
