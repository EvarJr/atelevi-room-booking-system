import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button, Modal } from '../ui'

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="input-label">{label}{children}{hint && <small className="field-hint">{hint}</small>}</label>
}

/** A short answer shown on a folded card: "Connected", "Off", "2 to check". */
export type CardStatus = { text: string; tone?: 'ok' | 'warn' | 'off' }

/** A card. With `fold` it is one tidy line (title and status) that opens to show the details, so long set-up pages stay readable at a glance. */
export function Card({ title, sub, action, children, className = '', fold = false, status, startOpen = false }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string; fold?: boolean; status?: CardStatus | null; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  if (fold) return (
    <section className={`dash-card fold ${open ? 'is-open' : ''} ${className}`}>
      <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fold-title"><b>{title}</b>{!open && sub && <small>{shortSub(sub)}</small>}</span>
        {status && <em className={`fold-status fold-status--${status.tone ?? 'off'}`}>{status.text}</em>}
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && <div className="fold-body">
        {(sub || action) && <div className="card-title"><div>{sub && <span>{sub}</span>}</div>{action}</div>}
        {children}
      </div>}
    </section>
  )
  return (
    <section className={`dash-card ${className}`}>
      {(title || action) && <div className="card-title"><div>{title && <h3>{title}</h3>}{sub && <span>{sub}</span>}</div>{action}</div>}
      {children}
    </section>
  )
}
/** The first sentence of a long description, for the folded line. */
const shortSub = (t: string) => { const first = t.split(/(?<=[.!?])\s/)[0] ?? t; return first.length > 110 ? first.slice(0, 107).trimEnd() + '…' : first }

export function NoAccess() {
  return <div className="dash-card coming"><h2>You don’t have access to this page</h2><p>Only super admins can open this. Ask one of the owners if you need a change.</p></div>
}

export function Confirm({ title, children, confirmLabel, danger, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      {children}
      <div className="modal__foot"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button></div>
    </Modal>
  )
}

export function download(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 500)
}
export const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
