import { useEffect, useState } from 'react'
import { contactProblem, grandTotal, reachTried, search, sendInquiry } from '../state'
import { go, toast } from '../ui'
import { retryCheck, turnstileEnabled, useTurnstile } from './Turnstile'
import { t } from '../i18n'
import { trackSendFail, trackSendTry } from '../lib/activity'

export type SendModal = null | { kind: 'price' | 'room'; was?: number; now?: number }

/** Sending an inquiry from the review page or the services request page: the security check, the send, and what to say when it does not go through.
 *  `formBad` stops the send while the booking form has a mistake. `sendByHand` runs when the security check cannot load (copy the details and open the chat). */
export function useSend(formBad: boolean, sendByHand: () => void) {
  const bot = useTurnstile()
  const [busy, setBusy] = useState(false), [trap, setTrap] = useState(''), [modal, setModal] = useState<SendModal>(null), [waiting, setWaiting] = useState<number | null>(null)
  const send = async (shown: number) => {
    if (busy) return
    if (waiting == null) trackSendTry()   // a press of the button (not the automatic send once the security check is done)
    if (formBad) {
      trackSendFail('form'); reachTried.set(true)
      const missing = contactProblem(search.get()).reach
      toast(missing ?? t('Please check the phone number and email in the booking form.'))
      if (missing) { const box = document.getElementById('reach'); box?.scrollIntoView({ block: 'center', behavior: 'smooth' }); box?.querySelector('input')?.focus({ preventScroll: true }) }
      return
    }
    if (turnstileEnabled && !bot.token && bot.failed) { trackSendFail('check-failed'); sendByHand(); return }
    if (turnstileEnabled && !bot.token) { setWaiting(shown); return } // the check finishes in a moment: send by itself as soon as it does
    setWaiting(null); setBusy(true)
    const r = await sendInquiry(shown, { turnstileToken: bot.token ?? undefined, website: trap })
    setBusy(false)
    if (r.ok) { bot.reset(); go('/sent'); return }
    bot.reset()
    trackSendFail(r.reason === 'price-changed' || r.reason === 'extras-changed' || r.reason === 'room-unavailable' || r.reason === 'slow-down' || r.reason === 'bot-check' || r.reason === 'maintenance' || r.reason === 'network' ? r.reason : 'invalid')
    if (r.reason === 'price-changed') setModal({ kind: 'price', was: r.shown, now: r.quote ? grandTotal(r.quote) : undefined })
    else if (r.reason === 'extras-changed') toast(t('One of your extra services is no longer available. Please review them and send again.'))
    else if (r.reason === 'room-unavailable') setModal({ kind: 'room' })
    else if (r.reason === 'slow-down') toast(t('Too many tries. Please wait a minute and send again.'))
    else if (r.reason === 'bot-check') toast(t('The security check did not pass. Please try again.'))
    else if (r.reason === 'maintenance') toast(t('We are making improvements. Please message us on Messenger.'))
    else if (r.reason === 'network') toast(t('We could not reach the server. Check your connection and try again.'))
    else toast(t('Something in your inquiry needs a second look. Go back and check your dates and rooms.'))
  }
  useEffect(() => { if (waiting != null && bot.token) void send(waiting) }, [waiting, bot.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (waiting != null && bot.failed) setWaiting(null) }, [waiting, bot.failed])
  // the security check is normally done in a moment. If it is not, ask for a new one, and after a while stop waiting and say so (never an endless "Sending…")
  useEffect(() => {
    if (waiting == null || bot.token) return
    const again = setTimeout(retryCheck, 8000)
    const stop = setTimeout(() => { setWaiting(null); trackSendFail('check-slow'); toast(t('The security check is taking too long. Tap Send again, or message us on Messenger.')) }, 20000)
    return () => { clearTimeout(again); clearTimeout(stop) }
  }, [waiting, bot.token])
  return { bot, busy, trap, setTrap, modal, setModal, waiting, send }
}
