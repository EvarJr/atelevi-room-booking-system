import type { ReactNode } from 'react'
import { Button, Modal } from '../ui'

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="input-label">{label}{children}{hint && <small className="field-hint">{hint}</small>}</label>
}

export function Card({ title, sub, action, children, className = '' }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`dash-card ${className}`}>
      {(title || action) && <div className="card-title"><div>{title && <h3>{title}</h3>}{sub && <span>{sub}</span>}</div>{action}</div>}
      {children}
    </section>
  )
}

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
