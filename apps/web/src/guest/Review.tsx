import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock3, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react'
import { app, packageShare, type PackageShare, packageView, grandTotal, checkSelection, contactOf, contactProblem, guestRoomName, leadRoom, nightsOf, patchSearch, pricing, search, sendInquiry, type Check as CheckResult } from '../state'
import { fmtRange, fmtWeekday, toDay } from '@atelevi/domain/dates'
import { describeExtra, howWithFees } from '@atelevi/domain/services'
import { Button, Modal, Notice, Photo, go, peso, toast } from '../ui'
import { useSend } from './useSend'
import { useStaffMode } from './useStaffMode'
import { buildMessage, messengerLink, whatsappLink, isPlaceholderPage } from './message'
import { copyText } from './Sent'
import { adultsText, extraText, guestsText, kidsText, nightsText, roomsText, t } from '../i18n'
import { groupRoom } from '../lib/quotation'
import { ExtrasPanel, clock } from './Extras'

const StaffQuote = lazy(() => import('../staff/StaffQuote'))

export function ReviewPage() {
  const staff = useStaffMode()
  const st = app.use(), s = search.use()
  const check = checkSelection(st, s)
  const nights = nightsOf(s)
  const [codeMsg, setCodeMsg] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null)
  const roomName = (id: string) => guestRoomName(st, id)
  const formProblem = contactProblem(s)
  const formBad = Boolean(formProblem.phone || formProblem.email)

  if (!check.ok) {
    const why = check.reason === 'min-stay' ? t('Your dates are shorter than the minimum stay for these rooms.') : check.reason === 'kids-limit' ? t('One of your rooms takes fewer kids than you added. Choose another room too, or fewer kids per room.') : check.reason === 'guest-mismatch' ? t('The guests per room do not add up to your group yet.') : check.reason === 'room-unavailable' ? t('One of your rooms is no longer free for these dates.') : t('You have not picked any rooms yet.')
    return (
      <main className="review-page"><div className="container narrow">
        <div className="empty-state"><Clock3 /><h2>{t('Almost there')}</h2><p>{why}</p><Button onClick={() => go('/results')}><ArrowLeft size={18} /> {t('Back to rooms')}</Button></div>
      </div></main>
    )
  }
  const view = packageView(s, check.selection, undefined, { total: check.quote.total, discount: check.quote.discount }), extras = view.extras
  const q = extras ? { ...check.quote, extras } : check.quote
  const share = view.bundle && !view.missing.length ? packageShare(s, check.selection) : null
  const grand = grandTotal(q)
  const seasonDays = [...new Set(q.lines.filter((l) => l.seasonName).map((l) => l.seasonName))]
  const seasons = st.published.seasons.filter((x) => seasonDays.includes(x.name))

  const applyCode = () => {
    const code = s.promo.trim()
    if (!code) { setCodeMsg(null); return }
    const r = pricing(st).explainCode(code, s.checkIn, nights)
    if (!r.ok) { setCodeMsg({ tone: 'danger', text: r.reason! }); return }
    const next = checkSelection(app.get(), { ...search.get(), promo: code })
    if (next.ok && next.quote.promo === r.promo!.id) setCodeMsg({ tone: 'success', text: t('Code applied: {name}.', { name: r.promo!.name }) })
    else setCodeMsg({ tone: 'info', text: t('Your code is valid, but “{name}” saves more. We always apply the single best offer.', { name: next.ok ? next.quote.promoName ?? '' : t('our offer') }) })
  }

  // when the security check cannot load, the main button still works: it copies the details and opens the chat
  const sendByHand = () => {
    const text = buildMessage({ code: '', createdAt: Date.now(), checkIn: s.checkIn, checkOut: s.checkOut, rooms: check.selection, adults: s.adults, kids: s.kids, contact: contactOf(s), promoCode: s.promo || undefined, quote: q, priceVersion: q.settingsVersion, status: 'New', request: s.note.trim(), firstName: s.firstName.trim(), internalNote: '', history: [] }, st.rooms.map((r) => ({ ...r, name: guestRoomName(st, r.id) })), st.hotel.name)
    void copyText(text).then((ok) => toast(ok ? t('Details copied. Paste them in our chat and send.') : t('Could not copy. Select the details and copy them.')))
    if (!isPlaceholderPage(st.hotel.messengerPage)) window.open(messengerLink(st.hotel.messengerPage), '_blank', 'noopener')
    else if (st.hotel.whatsapp) window.open(whatsappLink(st.hotel.whatsapp, text), '_blank', 'noopener')
  }
  const { bot, busy, trap, setTrap, modal, setModal, waiting, send } = useSend(formBad, sendByHand)
  return (
    <main className="review-page">
      <div className="container narrow">
        <button className="back-link" onClick={() => go('/results')}><ArrowLeft /> {t('Back to rooms')}</button>
        <div className="stepper"><span className="done"><Check /> {t('Dates and guests')}</span><i /><span className="done"><Check /> {t('Rooms')}</span><i /><span className="active"><b>3</b> {t('Review and send')}</span></div>
        <div className="review-heading"><span className="eyebrow">{t('One last look')}</span><h1>{t('Everything ready?')}</h1><p>{t('Review your stay before we prepare your Messenger inquiry.')}</p></div>
        <div className="review-layout">
          <div>
            <section className="panel">
              <div className="panel-head"><h2>{t('Your stay')}</h2><button onClick={() => go('/results')}>{t('Edit')}</button></div>
              <div className="stay-dates">
                <div><small>{t('Check-in')}</small><strong>{fmtWeekday(s.checkIn)}</strong><span>{t('After 2:00 PM')}</span></div><ArrowRight />
                <div><small>{t('Check-out')}</small><strong>{fmtWeekday(s.checkOut)}</strong><span>{t('Before 11:00 AM')}</span></div>
              </div>
              <p className="stay-sub">{nightsText(nights)} · {guestsText(s.adults, s.kids)}</p>
              <div className="selection-head"><h3>{t('Your selection')}</h3><span>{roomsText(check.selection.length)} · {guestsText(s.adults, s.kids)}</span></div>
              {check.selection.map((r, i) => {
                const info = st.rooms.find((x) => x.id === leadRoom(st, r.roomId)?.id) ?? st.rooms.find((x) => x.id === r.roomId)!
                const g = groupRoom(q, r.roomId, r.slot != null ? i : undefined)
                const parts = r.slot != null ? [`${fmtRange(r.from!, r.to!)} (${nightsText(toDay(r.to!) - toDay(r.from!))})`, adultsText(r.adults)] : [adultsText(r.adults)]
                if (r.extra) parts.push(extraText(r.extra))
                if (r.kids?.length) parts.push(`${kidsText(r.kids.length)} (${t('age')} ${r.kids.join(', ')})`)
                return (
                  <div className="chosen-room" key={`${r.roomId}-${r.from ?? ''}-${i}`}>
                    <Photo src={info.photos[0]} focus={info.focus?.[0]} zoom={false} alt="" />
                    <div className="chosen-room__info"><strong>{check.selection.length > 1 ? `${i + 1}. ` : ''}{info.name}</strong><span>{parts.join(', ')}</span><small>{info.floorNote}</small></div>
                    <div className="chosen-room__price"><strong>{peso(g.roomTotal + g.kidTotal)}</strong><small>{nightsText(r.slot != null ? toDay(r.to!) - toDay(r.from!) : nights)}</small></div>
                  </div>
                )
              })}
              {(q.discount > 0 || q.charges.some((c) => c.mode === 'added')) && <p className="selection-note">{t('Offers and extra charges are applied in your total on the right.')}</p>}
            </section>
            <ExtrasPanel selection={check.selection} />
            <section className="panel booking-form">
              <h2>{t('Room booking form')}</h2>
              <p className="muted-note">{t('Optional. Fill it in and we can prepare your booking faster. Only our team sees it.')}</p>
              <div className="bf-grid">
                <label className="input-label bf-wide">{t('Lead guest name')}<input value={s.contactName} onChange={(e) => patchSearch({ contactName: e.target.value.slice(0, 80) })} placeholder={t('Full name of the person booking')} autoComplete="name" /></label>
                <label className="input-label">{t('CP# (mobile number)')}<input type="tel" inputMode="tel" value={s.contactPhone} onChange={(e) => patchSearch({ contactPhone: e.target.value.slice(0, 30) })} placeholder="0917 123 4567" autoComplete="tel" aria-invalid={Boolean(formProblem.phone)} />{formProblem.phone && <small className="field-error">{formProblem.phone}</small>}</label>
                <label className="input-label">Email<input type="email" inputMode="email" value={s.contactEmail} onChange={(e) => patchSearch({ contactEmail: e.target.value.slice(0, 120) })} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(formProblem.email)} />{formProblem.email && <small className="field-error">{formProblem.email}</small>}</label>
                <div className="bf-fixed"><small>{t('No. of pax')}</small><strong>{s.adults + s.kids.length}</strong><span>{guestsText(s.adults, s.kids)}</span></div>
                <div className="bf-fixed"><small>{t('No. of rooms')}</small><strong>{check.selection.length}</strong><span>{t('from your selection')}</span></div>
                <div className="bf-fixed"><small>{t('Arrival date')}</small><strong>{fmtWeekday(s.checkIn)}</strong><span>{t('After 2:00 PM')}</span></div>
                <div className="bf-fixed"><small>{t('Return date')}</small><strong>{fmtWeekday(s.checkOut)}</strong><span>{t('Before 11:00 AM')}</span></div>
              </div>
            </section>
            <section className="panel">
              <h2>{t('Anything we should know?')}</h2>
              <label className="input-label">{t('Special requests (optional)')}<textarea value={s.note} onChange={(e) => patchSearch({ note: e.target.value.slice(0, 300) })} placeholder={t('Arrival time, room preferences, or anything else. This goes into your Messenger message.')} /><small>{s.note.length}/300</small></label>
              <div className="promo-box">
                <label className="input-label">{t('Promo code')}<span className="promo-row"><input value={s.promo} onChange={(e) => { patchSearch({ promo: e.target.value.toUpperCase() }); setCodeMsg(null) }} placeholder={t('Try FBFAN')} /><Button variant="secondary" onClick={applyCode}>{t('Apply')}</Button></span></label>
                {codeMsg && <Notice tone={codeMsg.tone} title={codeMsg.text} />}
              </div>
            </section>
          </div>

          <aside className="price-panel panel">
            {view.bundle && (
              <div className={`package-chip${view.missing.length ? ' package-chip--off' : ''}`} role="status">
                <div><strong>{t('Package')}: {view.bundle.name}</strong>
                  {view.missing.length === 0 ? <small>{view.saving === 0 ? t('Your offer already saves more than this package.') : check.quote.discount > 0 && !view.bundle.stackable ? t('Saves {amount} ({percent}%) in all, together with your offer', { amount: peso(view.full), percent: view.fullPercent }) : t('You save {amount} ({percent}%)', { amount: peso(view.saving), percent: view.percent })}</small> : <ul>{view.missing.map((m) => <li key={m}>{t(m)}</li>)}</ul>}</div>
                <button type="button" className="link-btn" onClick={() => patchSearch({ bundleId: '' })}>{t('Remove package')}</button>
              </div>
            )}
            <span className="eyebrow">{t('Price breakdown')}</span><h2>{t('Your total')}</h2>
            {share ? <>
              <div className="price-line"><span>{view.bundle?.name}<small>{t('Package price per person')}</small></span><strong /></div>
              <div className="price-line"><span>{share.adults.count === 1 ? t('1 adult') : t('{n} adults', { n: share.adults.count })}<small>{peso(share.adults.each)} {t('per adult')}</small></span><strong>{peso(share.adults.amount)}</strong></div>
              {kidGroups(share).map((k) => <div className="price-line" key={`${k.amount}-${k.ages.join()}`}><span>{k.ages.length === 1 ? t('1 child') : t('{n} children', { n: k.ages.length })}<small>{t('Age')} {k.ages.join(', ')}{k.amount === 0 ? `: ${t('included in the package')}` : k.ages.length > 1 ? `: ${peso(k.amount / k.ages.length)} ${t('per child')}` : ''}</small></span><strong>{k.amount ? peso(k.amount) : t('Free')}</strong></div>)}
              {view.saving > 0 && <div className="price-line discount"><span>{t('Package saving included')}<small>{t('You save {amount} ({percent}%)', { amount: peso(view.saving), percent: view.percent })}</small></span><strong>−{peso(view.saving)}</strong></div>}
            </> : <>
            {check.selection.map((r, i) => {
              const g = groupRoom(q, r.roomId, r.slot != null ? i : undefined)
              return (
                <div key={`${r.roomId}-${r.from ?? ''}-${i}`}>
                  <div className="price-line"><span>{roomName(r.roomId)}{r.slot != null ? ` · ${fmtRange(r.from!, r.to!)}` : ''}<small>{g.segs.map((x) => `${peso(x.amount)} × ${nightsText(x.n)}${x.season ? ` (${x.season})` : ''}`).join(', ')}</small>{g.extra > 0 && <small>{t('Includes {extra}', { extra: extraText(g.extra) })}</small>}</span><strong>{peso(g.roomTotal)}</strong></div>
                  {r.kids && r.kids.length > 0 && <div className="price-line"><span>{t('Kids in {name}', { name: roomName(r.roomId) })}<small>{t('Age')} {r.kids.join(', ')}{g.kidTotal === 0 ? `: ${t('stay free')}` : ''}</small></span><strong>{g.kidTotal ? peso(g.kidTotal) : t('Free')}</strong></div>}
                </div>
              )
            })}
            {q.discount > 0 && <div className="price-line discount"><span>{q.promoName}<small>{t('Best single offer applied')}</small></span><strong>−{peso(q.discount)}</strong></div>}
            {q.charges.map((c) => <div className="price-line" key={c.id}><span>{c.name}{c.mode === 'included' && <small>{t('Already included in the price')}</small>}</span><strong>{c.mode === 'added' ? `+${peso(c.amount)}` : peso(c.amount)}</strong></div>)}
            {extras && <>
              <div className="price-sub"><span>{t('Rooms and stay')}</span><strong>{peso(q.total)}</strong></div>
              {extras.lines.length > 0 && <h4 className="price-group">{t('Extra services')}</h4>}
              {extras.lines.map((l) => <div className="price-line" key={`${l.serviceId}/${l.optionId}/${l.date ?? ''}`}><span>{l.service}: {l.option}<small>{[...describeExtra(l, fmtWeekday, clock, false), ...howWithFees(l, peso)].filter(Boolean).join(' · ')}</small></span><strong>+{peso(l.amount)}</strong></div>)}
              {extras.lines.length > 0 && <div className="price-sub"><span>{t('Extra services total')}</span><strong>+{peso(extras.lines.reduce((n, l) => n + l.amount, 0))}</strong></div>}
              {extras.adjustments?.map((a) => <div className="price-line discount" key={a.id}><span>{a.label}</span><strong>−{peso(-a.amount)}</strong></div>)}
            </>}
            </>}
            <div className="total-line"><span>{t('Total')}</span><strong>{peso(grand)}</strong></div>
            {seasons.map((x) => <p className="season-note" key={x.id}><Sparkles size={14} /> {t('{name} (+{percent}%) applies to {dates}.', { name: x.name, percent: x.percent ?? 0, dates: fmtRange(x.start, x.end) })}</p>)}
            <p className="price-note"><ShieldCheck /> {t('This is the real price from our current rates. Staff confirm it when they reply.')}</p>
            <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(e) => setTrap(e.target.value)} />
            <div ref={bot.box} className="bot-check" />
            {bot.failed && (
              <Notice tone="warning" title={t('The security check could not load')}>
                <p>{st.hotel.whatsapp ? t('You can still reach us: copy your details and send them in Messenger or WhatsApp.') : t('You can still reach us: copy your details and send them in Messenger.')}{bot.code ? ` (${t('Code')} ${bot.code})` : ''}</p>
                <Button variant="secondary" onClick={sendByHand}>{t('Copy details and open chat')}</Button>
              </Notice>
            )}
            {staff && <Suspense fallback={null}><StaffQuote source={{ ref: '', checkIn: s.checkIn, checkOut: s.checkOut, adults: s.adults, kids: s.kids, selection: check.selection, quote: q, contact: contactOf(s), request: s.note.trim() || null }} /></Suspense>}
            <Button className="cta-twitch" disabled={busy || waiting != null} onClick={() => send(grand)}><MessageCircle size={19} /> {busy || waiting != null ? t('Sending…') : staff ? 'Guest confirmed: save the inquiry' : t('Send inquiry on Messenger')}</Button>
            <small className="center-note">{staff ? 'Only do this once the guest has confirmed. It saves the inquiry so you can mark it Booked.' : t('Nothing is charged. Your message will be ready to send.')}</small>
          </aside>
        </div>
      </div>
      {modal?.kind === 'price' && (
        <Modal title={t('Prices updated')} onClose={() => setModal(null)}>
          <p>{t('Our rates changed while you were on this page. Your new total is')} <strong>{peso(modal.now ?? 0)}</strong>, {t('it was {amount}.', { amount: peso(modal.was ?? 0) })}</p>
          <div className="modal__foot"><Button variant="ghost" onClick={() => setModal(null)}>{t('Review changes')}</Button><Button onClick={() => { setModal(null); send(modal.now ?? 0) }}>{t('Continue with new total')}</Button></div>
        </Modal>
      )}
      {modal?.kind === 'room' && (
        <Modal title={t('Sorry, that room was just taken')} onClose={() => setModal(null)}>
          <p>{t('Another guest has just taken one of your rooms for these dates. You can pick another room or other dates.')}</p>
          <div className="modal__foot"><Button onClick={() => { setModal(null); go('/results') }}>{t('See available rooms')}</Button></div>
        </Modal>
      )}
    </main>
  )
}
/** Children with the same charge are listed together. */
function kidGroups(share: PackageShare): { amount: number; ages: number[] }[] {
  const by = new Map<number, number[]>()
  for (const k of share.kids) by.set(k.amount, [...(by.get(k.amount) ?? []), k.age])
  return [...by].map(([amount, ages]) => ({ amount, ages })).sort((a, b) => a.amount - b.amount)
}
export type { CheckResult }
