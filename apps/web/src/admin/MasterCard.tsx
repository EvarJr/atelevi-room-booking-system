import { useEffect, useState } from 'react'
import { ApiError, staffApi, type MasterInfo } from '../lib/staffApi'
import { Button, Modal, Notice, toast } from '../ui'
import { Card } from './kit'

const when = (t: number) => new Date(t).toLocaleString('en-PH', { timeZone: 'Asia/Manila', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const ago = (t: number | null) => { if (!t) return 'never'; const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : when(t) }

/** Owner: one switch that decides whether the two sheets or the site hold the final word on what is booked. */
export function MasterCard() {
  const [info, setInfo] = useState<MasterInfo | null>(null), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { staffApi.master().then(setInfo).catch(() => setError('Could not load this. Try again.')) }, [])
  const flip = async (on: boolean) => {
    setBusy(true); setError('')
    try {
      const r = await staffApi.setMaster(on); setInfo(r); setConfirm(false)
      const stale = r.fresh && (r.fresh.sheet1 === false || r.fresh.sheet2 === false)
      toast(on ? (stale ? 'The site is now the final truth. One sheet could not be read just now, so its last copy was kept.' : 'The site is now the final truth.') : 'The sheets are read again.')
    } catch (e) { setError(e instanceof ApiError ? e.text : 'Could not do that. Try again.'); setConfirm(false) } finally { setBusy(false) }
  }
  if (!info) return error ? <Notice tone="danger" title={error} /> : null
  const on = info.master.on
  const row = (name: string, s: MasterInfo['sheet1']) => (
    <li key={name}><strong>{name}</strong>: {!s.connected ? 'not connected' : on ? `frozen. The site keeps ${s.stays} stay${s.stays === 1 ? '' : 's'} it last read ${ago(s.lastRead)}` : `${s.healthy ? 'read fine' : 'could not be read'} ${ago(s.lastRead)}, ${s.stays} stay${s.stays === 1 ? '' : 's'} held`}</li>
  )
  return (
    <Card fold status={{ text: on ? 'The site decides' : 'Sheets still count', tone: on ? 'ok' : 'off' }} title="Who decides what is booked" sub="Either the two sheets and the site share it (today), or the site alone is the final truth and the staff board is where staff work.">
      {error && <Notice tone="danger" title={error} />}
      {on
        ? <Notice tone="success" title="The site is the final truth">Since {info.master.since ? when(info.master.since) : 'now'}{info.master.by ? `, switched on by ${info.master.by}` : ''}. Typing in Sheet 1 or Sheet 2 no longer changes anything. Bookings are changed on the site or on the staff board.</Notice>
        : <Notice tone="info" title="The sheets still count">Sheet 1 and Sheet 2 are read every minute. A booking typed there blocks the dates and shows on the board. When you are ready, switch the site to be the final truth.</Notice>}
      <ul className="muted-note" style={{ paddingLeft: 18, margin: '10px 0' }}>
        {row('Sheet 1 (availability)', info.sheet1)}
        {row('Sheet 2 (guest names)', info.sheet2)}
        <li><strong>Staff board</strong>: {info.board.connected ? 'connected' : 'not connected'}{info.board.connected ? (info.board.editing ? ', editing in the sheet is on' : ', editing in the sheet is off') : ''}</li>
      </ul>
      <div>{on
        ? <Button variant="secondary" disabled={busy} onClick={() => setConfirm(true)}>Read the sheets again</Button>
        : <Button disabled={busy} onClick={() => setConfirm(true)}>Make the site the final truth</Button>}</div>
      {confirm && (
        <Modal title={on ? 'Read the sheets again?' : 'Make the site the final truth?'} onClose={() => setConfirm(false)}>
          <div className="modal-stack">
            {on ? (
              <p>Sheet 1 and Sheet 2 will be read again every minute, as before. What they say replaces the copy the site holds, so anything staff changed only on the site or the board stays as a change on top, but bookings that are not in the sheets can disappear. Only do this if you need to go back.</p>
            ) : (
              <>
                <ul className="roles-fixed">
                  <li>The site reads both sheets one last time now, and keeps that copy as its own bookings.</li>
                  <li>After that the sheets are not read. Typing in them changes nothing, so lock them to viewers.</li>
                  <li>Staff change bookings on the site or on the staff board. The board is rewritten from the site.</li>
                  <li>You can switch back here at any time.</li>
                </ul>
                {!info.board.editing && <Notice tone="info" title="Editing in the staff board is off">Staff can still change bookings on the site. Switch on “Editing in the sheet” in the Staff board card if they should work from the board too.</Notice>}
                {(info.sheet1.connected && !info.sheet1.healthy) || (info.sheet2.connected && !info.sheet2.healthy) ? <Notice tone="danger" title="A sheet could not be read lately">The site will try once more, but if it fails it keeps the last copy it has. Check the sheet card below first if the dates look old.</Notice> : null}
              </>
            )}
            <div className="modal__foot"><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button disabled={busy} onClick={() => void flip(!on)}>{busy ? 'Working…' : on ? 'Read the sheets again' : 'Make the site the final truth'}</Button></div>
          </div>
        </Modal>
      )}
    </Card>
  )
}
