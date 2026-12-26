import { firstServicesPath, servicesBack } from './servicePages'
import { PackageShareLines } from './PackageShareLines'
import { useEffect } from 'react'
import { choicesOf } from '@atelevi/domain/bundles'
import { PackageChoices } from './PackageChoices'
import { ArrowLeft, MessageCircle, ShieldCheck } from 'lucide-react'
import { addDays, fmtWeekday, todayIso } from '@atelevi/domain/dates'
import { describeExtra, howWithFees } from '@atelevi/domain/services'
import { REQUEST_LIMITS } from '@atelevi/domain/servicerequest'
import { packageShare, app, checkRequest, contactOf, contactProblem, grandTotal, packageView, patchSearch, search, services } from '../state'
import { Button, Modal, Notice, go, goBack, peso, toast } from '../ui'
import { guestsText, t } from '../i18n'
import { buildMessage, isPlaceholderPage, messengerLink, whatsappLink } from './message'
import { copyText } from './Sent'
import { ExtrasPanel, clock } from './Extras'
import { useSend } from './useSend'

/** Start a request with no room. Keeps the package and services already chosen, drops a stay's room choices. */
export function startRequest(bundleId = '', serviceId = '') {
  const s = search.get(), today = todayIso()
  patchSearch({ noRoom: true, bundleId, ...(bundleId !== s.bundleId ? { bundleChoices: {} } : {}), openService: serviceId, checkIn: s.checkIn >= today ? s.checkIn : today, checkOut: s.checkIn >= today && s.checkOut > s.checkIn ? s.checkOut : addDays(today, 1), adults: s.adults || 1 })
  go('/request')
}

/** The guests: how many adults, and the age of each child (the price of some services depends on it). */
function Party() {
  const s = search.use()
  const setKid = (i: number, age: number) => patchSearch({ kids: s.kids.map((k, j) => (j === i ? age : k)) })
  return (
    <div className="bf-grid">
      <label className="input-label">{t('Adults')}
        <select value={s.adults} onChange={(e) => patchSearch({ adults: Number(e.target.value) })}>{Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}</select>
      </label>
      <div className="input-label bf-wide">{t('Children')}
        <div className="party-kids">
          {s.kids.map((age, i) => (
            <span className="party-kid" key={i}>
              <select aria-label={t('Age of child {n}', { n: i + 1 })} value={age} onChange={(e) => setKid(i, Number(e.target.value))}>{Array.from({ length: 18 }, (_, a) => a).map((a) => <option key={a} value={a}>{t('age')} {a}</option>)}</select>
              <button type="button" className="link-btn" aria-label={t('Remove child {n}', { n: i + 1 })} onClick={() => patchSearch({ kids: s.kids.filter((_, j) => j !== i) })}>×</button>
            </span>
          ))}
          {s.kids.length < 10 && <button type="button" className="link-btn" onClick={() => patchSearch({ kids: [...s.kids, 5] })}>{t('+ Add a child')}</button>}
        </div>
      </div>
    </div>
  )
}

/** Ask for services (and packages made only of services) without choosing a room. It goes to Messenger like a room inquiry. */
export function RequestPage() {
  const st = app.use(), s = search.use(), cat = services.use()
  useEffect(() => { if (!s.noRoom) patchSearch({ noRoom: true }) }, [s.noRoom])
  const today = todayIso(), check = checkRequest(st, { ...s, noRoom: true })
  const view = packageView({ ...s, noRoom: true }, [], cat, { total: 0, discount: 0 })
  const extras = view.extras, grand = extras ? grandTotal({ total: 0, extras }) : 0
  const share = view.bundle && !view.missing.length ? packageShare({ ...s, noRoom: true }, []) : null
  const formProblem = contactProblem(s), formBad = Boolean(formProblem.phone || formProblem.email)
  const until = s.checkOut > s.checkIn ? addDays(s.checkOut, -1) : s.checkIn

  const sendByHand = () => {
    const text = buildMessage({ code: '', createdAt: Date.now(), checkIn: s.checkIn, checkOut: s.checkOut, rooms: [], adults: s.adults, kids: s.kids, contact: contactOf(s), quote: { ...(check.ok ? check.quote : { ok: true as const, nights: 0, lines: [], subtotal: 0, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 0, settingsVersion: 0 }), extras }, priceVersion: 0, status: 'New', request: s.note.trim(), firstName: '', internalNote: '', history: [] }, st.rooms, st.hotel.name)
    void copyText(text).then((ok) => toast(ok ? t('Details copied. Paste them in our chat and send.') : t('Could not copy. Select the details and copy them.')))
    if (!isPlaceholderPage(st.hotel.messengerPage)) window.open(messengerLink(st.hotel.messengerPage), '_blank', 'noopener')
    else if (st.hotel.whatsapp) window.open(whatsappLink(st.hotel.whatsapp, text), '_blank', 'noopener')
  }
  const { bot, busy, trap, setTrap, modal, setModal, waiting, send } = useSend(formBad, sendByHand)
  const setFrom = (v: string) => { if (v >= today) patchSearch({ checkIn: v, checkOut: addDays(until >= v && until < addDays(v, REQUEST_LIMITS.maxDays) ? until : v, 1) }) }
  const setUntil = (v: string) => { if (v >= s.checkIn && v <= addDays(s.checkIn, REQUEST_LIMITS.maxDays - 1)) patchSearch({ checkOut: addDays(v, 1) }) }

  return (
    <main className="review-page">
      <div className="container narrow">
        <button className="back-link" onClick={() => goBack(servicesBack.path || firstServicesPath(services.get()))}><ArrowLeft /> {t('Back')}</button>
        <div className="review-heading"><h1>{t('Request services')}</h1><p>{t('No room needed. Choose the days, who is coming and what you want. We reply in Messenger to confirm.')}</p></div>
        <div className="review-layout">
          <div>
            <section className="panel" data-tour="reqwhen">
              <h2>{t('When and who')}</h2>
              <div className="bf-grid">
                <label className="input-label">{t('First day')}<input type="date" min={today} value={s.checkIn} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
                <label className="input-label">{t('Last day')}<input type="date" min={s.checkIn} max={addDays(s.checkIn, REQUEST_LIMITS.maxDays - 1)} value={until} onChange={(e) => e.target.value && setUntil(e.target.value)} /></label>
              </div>
              <Party />
              <p className="stay-sub">{guestsText(s.adults, s.kids)}</p>
            </section>
            {view.bundle && choicesOf(view.bundle).length > 0 && <section className="panel package-panel" data-tour="reqchoice"><h2>{t('Choose what is included')}</h2><PackageChoices bundle={view.bundle} /></section>}
            <ExtrasPanel selection={[]} />
            <section className="panel booking-form" data-tour="bookingform">
              <h2>{t('Your details')}</h2>
              <p className="muted-note">{t('Optional. Fill it in and we can prepare your request faster. Only our team sees it.')}</p>
              <div className="bf-grid">
                <label className="input-label bf-wide">{t('Lead guest name')}<input value={s.contactName} onChange={(e) => patchSearch({ contactName: e.target.value.slice(0, 80) })} placeholder={t('Full name of the person booking')} autoComplete="name" /></label>
                <label className="input-label">{t('CP# (mobile number)')}<input type="tel" inputMode="tel" value={s.contactPhone} onChange={(e) => patchSearch({ contactPhone: e.target.value.slice(0, 30) })} placeholder="0917 123 4567" autoComplete="tel" aria-invalid={Boolean(formProblem.phone)} />{formProblem.phone && <small className="field-error">{formProblem.phone}</small>}</label>
                <label className="input-label">Email<input type="email" inputMode="email" value={s.contactEmail} onChange={(e) => patchSearch({ contactEmail: e.target.value.slice(0, 120) })} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(formProblem.email)} />{formProblem.email && <small className="field-error">{formProblem.email}</small>}</label>
              </div>
              <label className="input-label">{t('Anything we should know?')}<textarea value={s.note} onChange={(e) => patchSearch({ note: e.target.value.slice(0, 200) })} placeholder={t('Flight number, pickup place, or anything else. This goes into your Messenger message.')} /></label>
            </section>
          </div>
          <aside className="price-panel panel">
            {view.bundle && (
              <div className={`package-chip${view.missing.length ? ' package-chip--off' : ''}`} role="status">
                <div><strong>{t('Package')}: {view.bundle.name}</strong>
                  {view.missing.length === 0 ? <small>{t('You save {amount} ({percent}%)', { amount: peso(view.saving), percent: view.percent })}</small> : <small>{view.missing.map((m) => t(m)).join(' · ')}</small>}</div>
                <button type="button" className="link-btn" onClick={() => patchSearch({ bundleId: '' })}>{t('Remove package')}</button>
              </div>
            )}
            <span className="eyebrow">{t('Price breakdown')}</span><h2>{t('Your total')}</h2>
            {!extras && <p className="muted-note">{t('Add a service to see the price.')}</p>}
            {share ? <PackageShareLines name={view.bundle?.name} share={share} saving={view.saving} percent={view.percent} /> : <>
            {extras?.lines.map((l) => <div className="price-line" key={`${l.serviceId}/${l.optionId}/${l.date ?? ''}`}><span>{l.service}: {l.option}<small>{[...describeExtra(l, fmtWeekday, clock, false), ...howWithFees(l, peso)].filter(Boolean).join(' · ')}</small></span><strong>+{peso(l.amount)}</strong></div>)}
            {extras?.adjustments?.map((a) => <div className="price-line discount" key={a.id}><span>{a.label}</span><strong>−{peso(-a.amount)}</strong></div>)}
            </>}
            <div className="total-line"><span>{t('Total')}</span><strong>{peso(grand)}</strong></div>
            <p className="price-note"><ShieldCheck /> {t('This is the real price from our current rates. Staff confirm it when they reply.')}</p>
            <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(e) => setTrap(e.target.value)} />
            <div ref={bot.box} className="bot-check" />
            {bot.failed && (
              <Notice tone="warning" title={t('The security check could not load')}>
                <p>{t('You can still reach us: copy your details and send them in Messenger.')}{bot.code ? ` (${t('Code')} ${bot.code})` : ''}</p>
                <Button variant="secondary" onClick={sendByHand}>{t('Copy details and open chat')}</Button>
              </Notice>
            )}
            <Button className="cta-twitch tour-send" disabled={busy || waiting != null || !extras} onClick={() => send(grand)}><MessageCircle size={19} /> {busy || waiting != null ? (busy ? t('Sending…') : t('Checking…')) : t('Send request on Messenger')}</Button>
            <small className="center-note">{t('Nothing is charged. Your message will be ready to send.')}</small>
          </aside>
        </div>
      </div>
      {modal?.kind === 'price' && (
        <Modal title={t('Prices updated')} onClose={() => setModal(null)}>
          <p>{t('Our rates changed while you were on this page. Your new total is')} <strong>{peso(modal.now ?? 0)}</strong>, {t('it was {amount}.', { amount: peso(modal.was ?? 0) })}</p>
          <div className="modal__foot"><Button variant="ghost" onClick={() => setModal(null)}>{t('Review changes')}</Button><Button onClick={() => { setModal(null); void send(modal.now ?? 0) }}>{t('Continue with new total')}</Button></div>
        </Modal>
      )}
    </main>
  )
}
