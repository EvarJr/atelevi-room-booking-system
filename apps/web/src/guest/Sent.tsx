import { lazy, Suspense, useState } from 'react'
import { ErrorBoundary } from '../lib/ErrorBoundary'
import { useStaffMode } from './useStaffMode'
import { Check, Copy, MessageCircle, Phone } from 'lucide-react'
import { app, guestRoomName, LIVE, search } from '../state'
import { Button, go, toast } from '../ui'
import { t } from '../i18n'
import { buildMessage, isPlaceholderPage, messengerLink, whatsappLink } from './message'

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch {
    // older in-app browsers: fall back to a hidden text box
    try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok } catch { return false }
  }
}

const SentStaff = lazy(() => import('../staff/SentStaff'))

export function SentPage() {
  const st = app.use(), s = search.use()
  const q = s.sent ?? st.inquiries.find((i) => i.code === s.lastCode)
  const [tip, setTip] = useState(false), staff = useStaffMode()
  if (!q) return <main className="sent-page"><div className="sent-card"><h1>{t('Nothing to send yet')}</h1><p>{t('Pick your dates and rooms first.')}</p><Button onClick={() => go('/')}>{t('Start a search')}</Button></div></main>
  const message = buildMessage(q, st.rooms.map((r) => ({ ...r, name: guestRoomName(st, r.id) })), st.hotel.name)
  const hasMessenger = !isPlaceholderPage(st.hotel.messengerPage)
  const hasWhatsapp = st.hotel.whatsapp !== ''
  const copy = async (what: string) => toast((await copyText(message)) ? t('{what} copied', { what }) : t('Could not copy. Select the text and copy it.'))
  // Start the copy and open the chat in the same tap. Waiting for the copy first makes phone browsers block the new tab.
  const openMessenger = () => {
    void copyText(message)
    if (!hasMessenger) { setTip(true); return }
    window.open(messengerLink(st.hotel.messengerPage, q.code), '_blank', 'noopener')
  }
  const openWhatsapp = () => { void copyText(message); window.open(whatsappLink(st.hotel.whatsapp, message), '_blank', 'noopener') }
  const apps = hasWhatsapp ? t('Messenger or WhatsApp') : 'Messenger'
  return (
    <main className="sent-page">
      <div className="sent-card">
        <span className="success-icon"><Check /></span>
        <span className="eyebrow">{t('Inquiry ready')}</span>
        <h1>{t('Now, send it in {apps}', { apps })}</h1>
        <p>{t('We saved your inquiry and made a reference so staff can find it quickly.')}</p>
        <div className="reference"><span><small>{t('Your reference')}</small><strong>{q.code}</strong></span><button onClick={() => copy(t('Reference'))}><Copy /> {t('Copy')}</button></div>
        <div className="message-preview"><div><strong>{t('Message preview')}</strong><button onClick={() => copy(t('Message'))}><Copy /> {t('Copy message')}</button></div><pre>{message}</pre></div>
        <Button onClick={openMessenger}><MessageCircle /> {t('Open Messenger')}</Button>
        {hasMessenger && <p className="sent-help">{t('On an iPhone, Messenger may first show a “Get the Messenger app” page. Tap')} <b>Open In Messenger</b>{t(', then paste your message and send. It is already copied.')}</p>}
        {hasWhatsapp && <Button variant="secondary" onClick={openWhatsapp}><Phone /> {t('Open WhatsApp')}</Button>}
        {tip && <p className="sent-tip" role="status">{LIVE ? t('Our Messenger link is not set up yet. Your message is copied: open Messenger, find our page and paste it.') : 'Demo: set your Facebook page name in Content settings and this button opens your Messenger chat. Your message is already copied.'}</p>}
        <div className="other-app">
          <strong>{hasWhatsapp ? t('Messenger or WhatsApp in a different app on your phone?') : t('Messenger in a different app on your phone?')}</strong>
          <p>{t('No problem. Copy the message above and send it to us in {apps}, in whichever app you use. Keep the reference', { apps })} <b>{q.code}</b> {t('and the details in it, so staff can find your inquiry right away.')}</p>
          <Button variant="secondary" onClick={() => copy(t('Message'))}><Copy size={17} /> {t('Copy message')}</Button>
        </div>
        {staff && <ErrorBoundary fallback={() => null}><Suspense fallback={null}><SentStaff code={q.code} /></Suspense></ErrorBoundary>}   {/* only for a signed-in staff member; if it fails to load the guest never notices */}
        <div className="next-steps"><strong>{t('What happens next')}</strong><span><b>1</b> {t('Paste or send your message')}</span><span><b>2</b> {q.rooms.length ? t('Staff checks your rooms') : t('Staff checks your services')}</span><span><b>3</b> {t('Confirm your stay in chat')}</span></div>
        <button className="text-button" onClick={() => { app.get(); go('/') }}>{t('Make another inquiry')}</button>
      </div>
    </main>
  )
}
