import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock3, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react'
import { app, checkSelection, contactOf, contactProblem, guestRoomName, leadRoom, nightsOf, patchSearch, pricing, search, sendInquiry, type Check as CheckResult } from '../state'
import { fmtRange, fmtWeekday } from '@atelevi/domain/dates'
import { Button, Modal, Notice, Photo, go, peso, toast } from '../ui'
import { turnstileEnabled, useTurnstile } from './Turnstile'
import { buildMessage, messengerLink, whatsappLink, isPlaceholderPage } from './message'
import { copyText } from './Sent'
import { guestsText } from './SearchPanel'
import { groupRoom } from '../lib/quotation'

export function ReviewPage() {
  const st = app.use(), s = search.use()
  const check = checkSelection(st, s)
  const nights = nightsOf(s)
  const [codeMsg, setCodeMsg] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null)
  const bot = useTurnstile()
  const [busy, setBusy] = useState(false)
  const [trap, setTrap] = useState('')
  const [modal, setModal] = useState<null | { kind: 'price' | 'room'; was?: number; now?: number }>(null)
  const roomName = (id: string) => guestRoomName(st, id)
  const formProblem = contactProblem(s)
  const formBad = Boolean(formProblem.phone || formProblem.email)

  if (!check.ok) {
    const why = check.reason === 'min-stay' ? 'Your dates are shorter than the minimum stay for these rooms.' : check.reason === 'kids-limit' ? 'One of your rooms takes fewer kids than you added. Choose another room too, or fewer kids per room.' : check.reason === 'guest-mismatch' ? 'The guests per room do not add up to your group yet.' : check.reason === 'room-unavailable' ? 'One of your rooms is no longer free for these dates.' : 'You have not picked any rooms yet.'
    return (
      <main className="review-page"><div className="container narrow">
        <div className="empty-state"><Clock3 /><h2>Almost there</h2><p>{why}</p><Button onClick={() => go('/results')}><ArrowLeft size={18} /> Back to rooms</Button></div>
      </div></main>
    )
  }
  const q = check.quote
  const seasonDays = [...new Set(q.lines.filter((l) => l.seasonName).map((l) => l.seasonName))]
  const seasons = st.published.seasons.filter((x) => seasonDays.includes(x.name))

  const applyCode = () => {
    const code = s.promo.trim()
    if (!code) { setCodeMsg(null); return }
    const r = pricing(st).explainCode(code, s.checkIn, nights)
    if (!r.ok) { setCodeMsg({ tone: 'danger', text: r.reason! }); return }
    const next = checkSelection(app.get(), { ...search.get(), promo: code })
    if (next.ok && next.quote.promo === r.promo!.id) setCodeMsg({ tone: 'success', text: `Code applied: ${r.promo!.name}.` })
    else setCodeMsg({ tone: 'info', text: `Your code is valid, but “${next.ok ? next.quote.promoName : 'our offer'}” saves more. We always apply the single best offer.` })
  }

  // when the security check cannot load, the main button still works: it copies the details and opens the chat
  const sendByHand = () => {
    const text = buildMessage({ code: '', createdAt: Date.now(), checkIn: s.checkIn, checkOut: s.checkOut, rooms: check.selection, adults: s.adults, kids: s.kids, contact: contactOf(s), promoCode: s.promo || undefined, quote: q, priceVersion: q.settingsVersion, status: 'New', request: s.note.trim(), firstName: s.firstName.trim(), internalNote: '', history: [] }, st.rooms.map((r) => ({ ...r, name: guestRoomName(st, r.id) })), st.hotel.name)
    void copyText(text).then((ok) => toast(ok ? 'Details copied. Paste them in our chat and send.' : 'Could not copy. Select the details and copy them.'))
    if (!isPlaceholderPage(st.hotel.messengerPage)) window.open(messengerLink(st.hotel.messengerPage), '_blank', 'noopener')
    else if (st.hotel.whatsapp) window.open(whatsappLink(st.hotel.whatsapp, text), '_blank', 'noopener')
  }
  const send = async (shown: number) => {
    if (busy) return
    if (formBad) { toast('Please check the phone number and email in the booking form.'); return }
    if (turnstileEnabled && !bot.token && bot.failed) { sendByHand(); return }
    if (turnstileEnabled && !bot.token) { toast('One moment, we are checking the page is safe to use.'); return }
    setBusy(true)
    const r = await sendInquiry(shown, { turnstileToken: bot.token ?? undefined, website: trap })
    setBusy(false)
    if (r.ok) { go('/sent'); return }
    bot.reset()
    if (r.reason === 'price-changed') setModal({ kind: 'price', was: r.shown, now: r.quote?.total })
    else if (r.reason === 'room-unavailable') setModal({ kind: 'room' })
    else if (r.reason === 'slow-down') toast('Too many tries. Please wait a minute and send again.')
    else if (r.reason === 'bot-check') toast('The security check did not pass. Please try again.')
    else if (r.reason === 'maintenance') toast('We are making improvements. Please message us on Messenger.')
    else if (r.reason === 'network') toast('We could not reach the server. Check your connection and try again.')
    else toast('Something in your inquiry needs a second look. Go back and check your dates and rooms.')
  }

  return (
    <main className="review-page">
      <div className="container narrow">
        <button className="back-link" onClick={() => go('/results')}><ArrowLeft /> Back to rooms</button>
        <div className="stepper"><span className="done"><Check /> Dates and guests</span><i /><span className="done"><Check /> Rooms</span><i /><span className="active"><b>3</b> Review and send</span></div>
        <div className="review-heading"><span className="eyebrow">One last look</span><h1>Everything ready?</h1><p>Review your stay before we prepare your Messenger inquiry.</p></div>
        <div className="review-layout">
          <div>
            <section className="panel">
              <div className="panel-head"><h2>Your stay</h2><button onClick={() => go('/results')}>Edit</button></div>
              <div className="stay-dates">
                <div><small>Check-in</small><strong>{fmtWeekday(s.checkIn)}</strong><span>After 2:00 PM</span></div><ArrowRight />
                <div><small>Check-out</small><strong>{fmtWeekday(s.checkOut)}</strong><span>Before 11:00 AM</span></div>
              </div>
              <p className="stay-sub">{nights} night{nights > 1 ? 's' : ''} · {guestsText(s.adults, s.kids)}</p>
              <div className="selection-head"><h3>Your selection</h3><span>{check.selection.length} room{check.selection.length > 1 ? 's' : ''} · {check.selection.reduce((n, r) => n + r.adults + (r.extra ?? 0), 0)} adult{check.selection.reduce((n, r) => n + r.adults + (r.extra ?? 0), 0) > 1 ? 's' : ''}{s.kids.length ? `, ${s.kids.length} kid${s.kids.length > 1 ? 's' : ''}` : ''}</span></div>
              {check.selection.map((r, i) => {
                const info = st.rooms.find((x) => x.id === leadRoom(st, r.roomId)?.id) ?? st.rooms.find((x) => x.id === r.roomId)!
                const g = groupRoom(q, r.roomId)
                const parts = [`${r.adults} adult${r.adults > 1 ? 's' : ''}`]
                if (r.extra) parts.push(`${r.extra} extra person${r.extra > 1 ? 's' : ''}`)
                if (r.kids?.length) parts.push(`${r.kids.length} kid${r.kids.length > 1 ? 's' : ''} (age ${r.kids.join(', ')})`)
                return (
                  <div className="chosen-room" key={r.roomId}>
                    <Photo src={info.photos[0]} focus={info.focus?.[0]} zoom={false} alt="" />
                    <div className="chosen-room__info"><strong>{check.selection.length > 1 ? `${i + 1}. ` : ''}{info.name}</strong><span>{parts.join(', ')}</span><small>{info.floorNote}</small></div>
                    <div className="chosen-room__price"><strong>{peso(g.roomTotal + g.kidTotal)}</strong><small>{nights} night{nights > 1 ? 's' : ''}</small></div>
                  </div>
                )
              })}
              {(q.discount > 0 || q.charges.some((c) => c.mode === 'added')) && <p className="selection-note">Offers and extra charges are applied in your total on the right.</p>}
            </section>
            <section className="panel booking-form">
              <h2>Room booking form</h2>
              <p className="muted-note">Optional. Fill it in and we can prepare your booking faster. Only our team sees it.</p>
              <div className="bf-grid">
                <label className="input-label bf-wide">Lead guest name<input value={s.contactName} onChange={(e) => patchSearch({ contactName: e.target.value.slice(0, 80) })} placeholder="Full name of the person booking" autoComplete="name" /></label>
                <label className="input-label">CP# (mobile number)<input type="tel" inputMode="tel" value={s.contactPhone} onChange={(e) => patchSearch({ contactPhone: e.target.value.slice(0, 30) })} placeholder="0917 123 4567" autoComplete="tel" aria-invalid={Boolean(formProblem.phone)} />{formProblem.phone && <small className="field-error">{formProblem.phone}</small>}</label>
                <label className="input-label">Email<input type="email" inputMode="email" value={s.contactEmail} onChange={(e) => patchSearch({ contactEmail: e.target.value.slice(0, 120) })} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(formProblem.email)} />{formProblem.email && <small className="field-error">{formProblem.email}</small>}</label>
                <div className="bf-fixed"><small>No. of pax</small><strong>{s.adults + s.kids.length}</strong><span>{guestsText(s.adults, s.kids)}</span></div>
                <div className="bf-fixed"><small>No. of rooms</small><strong>{check.selection.length}</strong><span>from your selection</span></div>
                <div className="bf-fixed"><small>Arrival date</small><strong>{fmtWeekday(s.checkIn)}</strong><span>After 2:00 PM</span></div>
                <div className="bf-fixed"><small>Return date</small><strong>{fmtWeekday(s.checkOut)}</strong><span>Before 11:00 AM</span></div>
              </div>
            </section>
            <section className="panel">
              <h2>Anything we should know?</h2>
              <label className="input-label">Special requests (optional)<textarea value={s.note} onChange={(e) => patchSearch({ note: e.target.value.slice(0, 300) })} placeholder="Arrival time, room preferences, or anything else. This goes into your Messenger message." /><small>{s.note.length}/300</small></label>
              <div className="promo-box">
                <label className="input-label">Promo code<span className="promo-row"><input value={s.promo} onChange={(e) => { patchSearch({ promo: e.target.value.toUpperCase() }); setCodeMsg(null) }} placeholder="Try FBFAN" /><Button variant="secondary" onClick={applyCode}>Apply</Button></span></label>
                {codeMsg && <Notice tone={codeMsg.tone} title={codeMsg.text} />}
              </div>
            </section>
          </div>

          <aside className="price-panel panel">
            <span className="eyebrow">Price breakdown</span><h2>Your total</h2>
            {check.selection.map((r) => {
              const g = groupRoom(q, r.roomId)
              return (
                <div key={r.roomId}>
                  <div className="price-line"><span>{roomName(r.roomId)}<small>{g.segs.map((x) => `${peso(x.amount)} × ${x.n} night${x.n > 1 ? 's' : ''}${x.season ? ` (${x.season})` : ''}`).join(', ')}</small>{g.extra > 0 && <small>Includes {g.extra} extra person{g.extra > 1 ? 's' : ''}</small>}</span><strong>{peso(g.roomTotal)}</strong></div>
                  {r.kids && r.kids.length > 0 && <div className="price-line"><span>Kids in {roomName(r.roomId)}<small>Age {r.kids.join(', ')}{g.kidTotal === 0 ? ': stay free' : ''}</small></span><strong>{g.kidTotal ? peso(g.kidTotal) : 'Free'}</strong></div>}
                </div>
              )
            })}
            {q.discount > 0 && <div className="price-line discount"><span>{q.promoName}<small>Best single offer applied</small></span><strong>−{peso(q.discount)}</strong></div>}
            {q.charges.map((c) => <div className="price-line" key={c.id}><span>{c.name}{c.mode === 'included' && <small>Already included in the price</small>}</span><strong>{c.mode === 'added' ? `+${peso(c.amount)}` : peso(c.amount)}</strong></div>)}
            <div className="total-line"><span>Total</span><strong>{peso(q.total)}</strong></div>
            {seasons.map((x) => <p className="season-note" key={x.id}><Sparkles size={14} /> {x.name} (+{x.percent}%) applies to {fmtRange(x.start, x.end)}.</p>)}
            <p className="price-note"><ShieldCheck /> This is the real price from our current rates. Staff confirm it when they reply.</p>
            <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(e) => setTrap(e.target.value)} />
            <div ref={bot.box} className="bot-check" />
            {bot.failed && (
              <Notice tone="warning" title="The security check could not load">
                <p>You can still reach us: copy your details and send them in Messenger{st.hotel.whatsapp ? ' or WhatsApp' : ''}.{bot.code ? ` (Code ${bot.code})` : ''}</p>
                <Button variant="secondary" onClick={sendByHand}>Copy details and open chat</Button>
              </Notice>
            )}
            <Button className="cta-twitch" disabled={busy} onClick={() => send(q.total)}><MessageCircle size={19} /> {busy ? 'Sending…' : 'Send inquiry on Messenger'}</Button>
            <small className="center-note">Nothing is charged. Your message will be ready to send.</small>
          </aside>
        </div>
      </div>
      {modal?.kind === 'price' && (
        <Modal title="Prices updated" onClose={() => setModal(null)}>
          <p>Our rates changed while you were on this page. Your new total is <strong>{peso(modal.now ?? 0)}</strong>, it was {peso(modal.was ?? 0)}.</p>
          <div className="modal__foot"><Button variant="ghost" onClick={() => setModal(null)}>Review changes</Button><Button onClick={() => { setModal(null); send(modal.now ?? 0) }}>Continue with new total</Button></div>
        </Modal>
      )}
      {modal?.kind === 'room' && (
        <Modal title="Sorry, that room was just taken" onClose={() => setModal(null)}>
          <p>Another guest has just taken one of your rooms for these dates. You can pick another room or other dates.</p>
          <div className="modal__foot"><Button onClick={() => { setModal(null); go('/results') }}>See available rooms</Button></div>
        </Modal>
      )}
    </main>
  )
}
export type { CheckResult }
