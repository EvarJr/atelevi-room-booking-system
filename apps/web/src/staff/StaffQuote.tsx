import '../staff-ui.css'
import { useEffect, useMemo, useState } from 'react'
import { Copy } from 'lucide-react'
import { app, formats } from '../state'
import { buildQuotation, type QuoteSource } from '../lib/quotation'
import { copyText } from '../guest/Sent'
import { Button, toast } from '../ui'

/** Staff checking rooms for a guest: the quotation to paste in the guest's chat, with nothing saved. The inquiry is only sent once the guest confirms. */
export default function StaffQuote({ source }: { source: QuoteSource }) {
  const st = app.use(), fmt = formats.use()
  const [withForm, setWithForm] = useState(true)
  const roomName = (id: string) => st.rooms.find((r) => r.id === id)?.name ?? id
  const base = useMemo(() => buildQuotation(source, roomName, st.hotel.name, withForm, fmt), [source, withForm, fmt, st]) // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState(base)
  useEffect(() => setText(base), [base])
  return (
    <section className="sent-staff" aria-label="Staff quotation">
      <h2>Quotation for the guest</h2>
      <p className="row-sub">Nothing is saved yet. Copy this and paste it in the guest's chat. When they confirm, send the inquiry below, then mark it Booked in the Inquiries tab.</p>
      <label className="check-row"><input type="checkbox" checked={withForm} onChange={(e) => setWithForm(e.target.checked)} /> Include the booking form</label>
      <textarea aria-label="Quotation text" value={text} rows={Math.min(24, text.split('\n').length + 1)} onChange={(e) => setText(e.target.value)} />
      <div className="sent-staff__actions">
        <Button onClick={async () => toast((await copyText(text)) ? "Quotation copied. Paste it in the guest's chat." : 'Could not copy. Select the text and copy it.')}><Copy size={16} /> Copy quotation</Button>
        {text !== base && <Button variant="ghost" onClick={() => setText(base)}>Undo my changes</Button>}
      </div>
    </section>
  )
}
