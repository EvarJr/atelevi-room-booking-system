import { useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { app, LIVE, search } from '../state'
import { Button, go, toast } from '../ui'
import { buildMessage, isPlaceholderPage, messengerLink } from './message'

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch {
    // older in-app browsers: fall back to a hidden text box
    try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok } catch { return false }
  }
}

export function SentPage() {
  const st = app.use(), s = search.use()
  const q = s.sent ?? st.inquiries.find((i) => i.code === s.lastCode)
  const [tip, setTip] = useState(false)
  if (!q) return <main className="sent-page"><div className="sent-card"><h1>Nothing to send yet</h1><p>Pick your dates and rooms first.</p><Button onClick={() => go('/')}>Start a search</Button></div></main>
  const message = buildMessage(q, st.rooms, st.hotel.name)
  const copy = async (what: string) => toast((await copyText(message)) ? `${what} copied` : 'Could not copy. Select the text and copy it.')
  const open = async () => {
    await copyText(message)
    if (isPlaceholderPage(st.hotel.messengerPage)) { setTip(true); return }
    window.open(messengerLink(st.hotel.messengerPage, q.code), '_blank', 'noopener')
  }
  return (
    <main className="sent-page">
      <div className="sent-card">
        <span className="success-icon"><Check /></span>
        <span className="eyebrow">Inquiry ready</span>
        <h1>Now, send it in Messenger</h1>
        <p>We saved your inquiry and made a reference so staff can find it quickly.</p>
        <div className="reference"><span><small>Your reference</small><strong>{q.code}</strong></span><button onClick={() => copy('Reference')}><Copy /> Copy</button></div>
        <div className="message-preview"><div><strong>Message preview</strong><button onClick={() => copy('Message')}><Copy /> Copy message</button></div><pre>{message}</pre></div>
        <Button onClick={open}><MessageCircle /> Open Messenger</Button>
        {tip && <p className="sent-tip" role="status">{LIVE ? 'Our Messenger link is not set up yet. Your message is copied: open Messenger, find our page and paste it.' : 'Demo: set your Facebook page name in Content settings and this button opens your Messenger chat. Your message is already copied.'}</p>}
        <Button variant="secondary" onClick={() => copy('Message')}>I’m already in Messenger: copy message</Button>
        <p className="sent-help">If Messenger does not open, copy the message and paste it into our chat.</p>
        <div className="next-steps"><strong>What happens next</strong><span><b>1</b> Paste or send your message</span><span><b>2</b> Staff checks your rooms</span><span><b>3</b> Confirm your stay in chat</span></div>
        <button className="text-button" onClick={() => { app.get(); go('/') }}>Make another inquiry</button>
      </div>
    </main>
  )
}
