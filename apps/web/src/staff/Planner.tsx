import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Lock, Maximize2, Minimize2, Search, Undo2, X } from 'lucide-react'
import { Button, Notice, toast } from '../ui'
import { staffApi, type PlanStay, type PlannerData } from '../lib/staffApi'
import { StayPanel, NewPanel } from './planner/Panels'
import { useFullScreen } from './planner/useFullScreen'
import { ROW, HEAD, ROOMCOL, ZOOMS, addDays, diff, dow, monthName, msg, overlap, short, SRC_NAME } from './planner/time'
import { useAccess } from './access'

type Pending = { kind: 'move' | 'start' | 'end'; id: string; dx: number; dy: number; room: number } | { kind: 'create'; room: number; a: number; b: number } | null
type Undo = { label: string; run: () => Promise<unknown> }

/** The planner: every room as a row, every day as a column. Drag a booking to move it, drag its ends to change the nights, drag across free nights to add one. */
export function StaffPlanner() {
  const { can } = useAccess(), edit = can('planner', 'edit')
  const [data, setData] = useState<PlannerData | null>(null), [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState<number>(31), [start, setStart] = useState(''), [find, setFind] = useState('')
  const [sel, setSel] = useState<string | null>(null), [draft, setDraft] = useState<{ roomId: string; from: string; to: string } | null>(null)
  const [pend, setPend] = useState<Pending>(null), [undo, setUndo] = useState<Undo[]>([]), [shake, setShake] = useState('')
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(900)
  // full screen: on an upright phone it turns the planner sideways (phones with rotation lock on never turn by themselves)
  const { full, setFull, portrait } = useFullScreen()

  const load = useCallback(async () => { try { const d = await staffApi.planner(); setData(d); setStart((s) => s || d.today); setBad('') } catch (e) { setBad(msg(e)) } }, [])
  useEffect(() => { void load(); const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000); return () => clearInterval(t) }, [load])
  useEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth); return () => ro.disconnect()
  }, [data !== null, full, portrait])

  const rooms = data?.rooms ?? [], stays = data?.stays ?? []
  const first = start && data ? (start < data.floor ? data.floor : start) : '', last = first ? addDays(first, zoom) : ''
  const dw = Math.max(zoom === 92 ? 12 : 30, Math.floor((width - ROOMCOL) / zoom)), touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches, rot = full && portrait && touch
  const days = useMemo(() => (first ? Array.from({ length: zoom }, (_, i) => addDays(first, i)) : []), [first, zoom])
  const rowOf = useMemo(() => new Map(rooms.map((r, i) => [r.id, i])), [rooms])
  const sx = (d: string) => diff(first, d) * dw + dw / 2 // a stay starts and ends at mid-day, so a check-out and the next check-in meet
  const selected = stays.find((s) => s.id === sel) ?? null
  const match = find.trim() ? stays.filter((s) => s.who.toLowerCase().includes(find.trim().toLowerCase())).map((s) => s.id) : []

  const free = (roomId: string, from: string, to: string, ignore: string[]) => !stays.some((s) => !ignore.includes(s.id) && s.roomId === roomId && overlap(s, { from, to }))
  /** where a drag would put a stay */
  const landing = (s: PlanStay, p: NonNullable<Pending>) => {
    if (p.kind === 'create') return null
    const n = Math.round(p.dx / dw)
    let from = s.from, to = s.to, ri = rowOf.get(s.roomId) ?? 0
    if (p.kind === 'move') { from = addDays(s.from, n); to = addDays(s.to, n); ri = Math.max(0, Math.min(rooms.length - 1, p.room)) }
    else if (p.kind === 'start') from = addDays(s.from, n)
    else to = addDays(s.to, n)
    const roomId = rooms[ri]?.id ?? s.roomId
    const edge = data?.editFrom ?? '', dated = from !== s.from || to !== s.to
    const ok = to > from && to > edge && free(roomId, from, to, [s.id]) && (!dated || (!s.datesLocked && from >= edge))
    return { roomId, from, to, ok }
  }

  const pushUndo = (u: Undo) => setUndo((l) => [...l.slice(-9), u])
  const apply = async (s: PlanStay, patch: { roomId?: string; from?: string; to?: string }) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await staffApi.plannerStay({ id: s.id, ...patch })
      if (r.before && r.id) {
        let id = r.id; const back = r.before
        pushUndo({ label: r.text, run: async () => { const u = await staffApi.plannerStay({ id, ...back }); if (u.id) id = u.id } })
        if (sel === s.id) setSel(r.id)
      }
      toast(r.text); await load()
    } catch (e) { toast(msg(e)); setShake(s.id); setTimeout(() => setShake(''), 500) } finally { setBusy(false) }
  }
  const runUndo = async () => {
    const u = undo[undo.length - 1]; if (!u || busy) return
    setBusy(true)
    try { await u.run(); setUndo((l) => l.slice(0, -1)); toast('Undone: ' + u.label); await load() } catch (e) { toast(msg(e)) } finally { setBusy(false) }
  }

  // ---- pointer handling: one gesture at a time, committed on release ----
  const gesture = useRef<{ kind: string; id?: string; x: number; y: number; room: number; day: number; moved: boolean; pid: number } | null>(null)
  const roomAt = (clientY: number) => { const r = box.current?.querySelector('.pl-rows')?.getBoundingClientRect(); return r ? Math.floor((clientY - r.top) / ROW) : 0 }
  const dayAt = (clientX: number) => { const r = box.current?.querySelector('.pl-rows')?.getBoundingClientRect(); return r ? Math.floor((clientX - r.left - ROOMCOL) / dw) : 0 }
  const begin = (e: React.PointerEvent, kind: 'move' | 'start' | 'end' | 'create', id?: string) => {
    if (!edit || busy || e.button !== 0 || (e.pointerType === 'touch' && kind !== 'create')) return
    if (e.pointerType === 'touch') return
    e.stopPropagation(); (e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    const room = Math.max(0, Math.min(rooms.length - 1, roomAt(e.clientY))), day = dayAt(e.clientX)
    gesture.current = { kind, id, x: e.clientX, y: e.clientY, room, day, moved: false, pid: e.pointerId }
    if (kind === 'create') setPend({ kind: 'create', room, a: day, b: day })
  }
  const track = (e: React.PointerEvent) => {
    const g = gesture.current; if (!g) return
    const dx = e.clientX - g.x, dy = e.clientY - g.y
    if (!g.moved && Math.abs(dx) + Math.abs(dy) > 5) g.moved = true
    if (!g.moved && g.kind !== 'create') return
    if (g.kind === 'create') setPend({ kind: 'create', room: g.room, a: g.day, b: dayAt(e.clientX) })
    else setPend({ kind: g.kind as 'move', id: g.id!, dx, dy, room: g.room + Math.round(dy / ROW) })
  }
  const finish = () => {
    const g = gesture.current; gesture.current = null
    const p = pend; setPend(null)
    if (!g) return
    if (!p && g.kind !== 'create') { if (!g.moved && g.id) { setDraft(null); setSel(g.id) } return }
    if (!p) return
    if (p.kind === 'create') {
      const a = Math.min(p.a, p.b), b = Math.max(p.a, p.b) + 1, from = addDays(first, a), to = addDays(first, b), roomId = rooms[p.room]?.id
      if (!roomId) return
      if (from < (data?.editFrom ?? '')) { toast('Pick dates from the last week on. Older days are read-only.'); return }
      if (!free(roomId, from, to, [])) { toast('Those nights are taken. Drag across free nights.'); return }
      setSel(null); setDraft({ roomId, from, to }); return
    }
    const s = stays.find((x) => x.id === g.id)
    if (!s) return
    if (!g.moved) { setDraft(null); setSel(s.id); return }
    const l = landing(s, p)
    if (!l || !l.ok) { toast(s.datesLocked && (l?.from !== s.from || l?.to !== s.to) ? 'This booking came from the site. Change its dates on the inquiry. You can still move it to another room.' : 'That spot is not free.'); setShake(s.id); setTimeout(() => setShake(''), 500); return }
    void apply(s, { ...(l.roomId !== s.roomId ? { roomId: l.roomId } : {}), ...(l.from !== s.from ? { from: l.from } : {}), ...(l.to !== s.to ? { to: l.to } : {}) })
  }
  const key = (e: React.KeyboardEvent, s: PlanStay) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDraft(null); setSel(s.id); return }
    if (!edit || s.readOnly) return
    const ri = rowOf.get(s.roomId) ?? 0
    if (e.key === 'ArrowRight' && !s.datesLocked) { e.preventDefault(); void apply(s, { from: addDays(s.from, 1), to: addDays(s.to, 1) }) }
    else if (e.key === 'ArrowLeft' && !s.datesLocked) { e.preventDefault(); void apply(s, { from: addDays(s.from, -1), to: addDays(s.to, -1) }) }
    else if (e.key === 'ArrowDown' && rooms[ri + 1]) { e.preventDefault(); void apply(s, { roomId: rooms[ri + 1].id }) }
    else if (e.key === 'ArrowUp' && rooms[ri - 1]) { e.preventDefault(); void apply(s, { roomId: rooms[ri - 1].id }) }
  }

  if (bad && !data) return <Notice tone="danger" title="That did not work">{bad}</Notice>
  if (!data) return <p className="muted-note" aria-busy="true">Loading…</p>
  const todayX = data.today >= first && data.today < last ? sx(data.today) : null
  const shown = stays.filter((s) => s.to > first && s.from < last)
  const months: { label: string; x: number }[] = []
  days.forEach((d, i) => { if (i === 0 || d.endsWith('-01')) months.push({ label: monthName(d), x: i * dw }) })
  const g = pend && pend.kind !== 'create' ? stays.find((s) => s.id === pend.id) : null
  const land = g && pend && pend.kind !== 'create' ? landing(g, pend) : null

  return (
    <div className={`pl${full ? ' pl-full' : ''}${rot ? ' rot' : ''}`}>
      <div className="pl-bar">
        <div className="pl-nav">
          <Button variant="secondary" aria-label="Earlier" onClick={() => setStart(addDays(first, -Math.ceil(zoom * 0.75)))}><ChevronLeft size={16} /></Button>
          <Button variant="secondary" onClick={() => setStart(data.today)}>Today</Button>
          <Button variant="secondary" aria-label="Later" onClick={() => setStart(addDays(first, Math.ceil(zoom * 0.75)))}><ChevronRight size={16} /></Button>
          <h2>{monthName(first)}{days.length && monthName(last) !== monthName(first) ? ` – ${monthName(addDays(last, -1))}` : ''}</h2>
        </div>
        <div className="pl-tools">
          <div className="pl-seg" role="group" aria-label="How much to show">{ZOOMS.map((z) => <button key={z.id} type="button" className={zoom === z.id ? 'on' : ''} aria-pressed={zoom === z.id} onClick={() => setZoom(z.id)}>{z.label}</button>)}</div>
          <label className="pl-find"><Search size={14} aria-hidden /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a guest" aria-label="Find a guest" />{find && <button type="button" aria-label="Clear" onClick={() => setFind('')}><X size={13} /></button>}</label>
          <Button variant="secondary" onClick={() => setFull(!full)} aria-pressed={full} title={full ? 'Back to the page' : 'Full screen. On a phone it turns the planner sideways.'}>{full ? <><Minimize2 size={15} /> Exit</> : <><Maximize2 size={15} /> Full screen</>}</Button>
          {edit && <Button variant="secondary" onClick={() => void runUndo()} disabled={!undo.length || busy} title={undo.length ? 'Undo: ' + undo[undo.length - 1].label : 'Nothing to undo yet'}><Undo2 size={15} /> Undo</Button>}
        </div>
      </div>
      <p className="pl-hint">{edit ? (touch ? 'Tap a booking to change it. Tap an empty night to add one.' : 'Drag a booking to move it. Drag its ends to change the nights. Drag across empty nights to add one.') : 'You can look but not change bookings.'}{find && <b> {match.length} found.</b>}</p>
      <ul className="pl-legend" aria-label="Colors">{(['site', 'sheet', 'grid', 'board'] as const).map((k) => <li key={k}><i className={`pl-dot pl-${k}`} />{SRC_NAME[k]}</li>)}<li><Lock size={12} /> dates fixed on the inquiry</li></ul>

      <div className="pl-scroll" ref={box}>
        <div className="pl-canvas" style={{ width: ROOMCOL + zoom * dw }} onPointerMove={track} onPointerUp={finish} onPointerCancel={() => { gesture.current = null; setPend(null) }}>
          <div className="pl-head" style={{ height: HEAD }}>
            <div className="pl-corner" style={{ width: ROOMCOL }} />
            <div className="pl-days" style={{ width: zoom * dw }}>
              {months.map((m) => <span key={m.x} className="pl-month" style={{ left: m.x }}>{m.label}</span>)}
              {days.map((d, i) => <span key={d} className={`pl-day${dow(d) === 0 || dow(d) === 6 ? ' wk' : ''}${d === data.today ? ' today' : ''}`} style={{ left: i * dw, width: dw }}>{dw >= 26 ? <><small>{'SMTWTFS'[dow(d)]}</small>{Number(d.slice(8))}</> : [1, 6, 11, 16, 21, 26].includes(Number(d.slice(8))) ? Number(d.slice(8)) : ''}</span>)}
            </div>
          </div>
          <div className="pl-rows" style={{ height: rooms.length * ROW }}>
            {rooms.map((r, ri) => (
              <div key={r.id} className="pl-row" style={{ top: ri * ROW, height: ROW }}>
                <div className="pl-room" style={{ width: ROOMCOL }}><b>{r.name}</b>{r.fits ? <small>fits {r.fits}</small> : null}</div>
                <div className="pl-lane" style={{ left: ROOMCOL, width: zoom * dw }} onPointerDown={(e) => begin(e, 'create')}>
                  {days.map((d, i) => <span key={d} className={`pl-cell${dow(d) === 0 || dow(d) === 6 ? ' wk' : ''}${d < data.editFrom ? ' past' : d < data.today ? ' recent' : ''}${d.endsWith('-01') ? ' ms' : ''}`} style={{ left: i * dw, width: dw }} onClick={() => { if (touch && edit && d >= data.today && free(r.id, d, addDays(d, 1), [])) { setSel(null); setDraft({ roomId: r.id, from: d, to: addDays(d, 1) }) } }} />)}
                </div>
              </div>
            ))}
            {todayX !== null && <div className="pl-today" style={{ left: ROOMCOL + todayX }} aria-hidden />}
            {shown.map((s) => {
              const ri = rowOf.get(s.roomId); if (ri === undefined) return null
              const moving = pend && pend.kind !== 'create' && pend.id === s.id && gesture.current?.moved
              const l = Math.max(sx(s.from), 0), r = Math.min(sx(s.to), zoom * dw), clipL = sx(s.from) < 0, clipR = sx(s.to) > zoom * dw
              const dim = find && !match.includes(s.id)
              return (
                <div key={s.id} role="button" tabIndex={0} aria-label={`${s.who}, ${short(s.from)} to ${short(s.to)}, ${rooms[ri].name}${s.datesLocked ? ', from the site' : ''}`}
                  className={`pl-bar-s pl-${s.src}${s.readOnly ? ' past' : s.finished ? ' recent' : ''}${sel === s.id ? ' sel' : ''}${moving ? ' lift' : ''}${dim ? ' dim' : ''}${match.includes(s.id) ? ' hit' : ''}${shake === s.id ? ' shake' : ''}${clipL ? ' cl' : ''}${clipR ? ' cr' : ''}`}
                  style={{ left: ROOMCOL + l, width: Math.max(r - l, 8), top: ri * ROW + 8, height: ROW - 16 }}
                  onPointerDown={(e) => !s.readOnly && begin(e, 'move', s.id)} onClick={(e) => { if (touch || !edit || s.readOnly) { e.stopPropagation(); setDraft(null); setSel(s.id) } }} onKeyDown={(e) => key(e, s)}>
                  {edit && !s.readOnly && !clipL && <span className="pl-grip l" onPointerDown={(e) => begin(e, 'start', s.id)} aria-hidden />}
                  <span className="pl-txt">{s.datesLocked && <Lock size={11} aria-hidden />}<b>{s.who}</b>{(r - l) > 120 && <small>{short(s.from)} – {short(s.to)}</small>}</span>
                  {edit && !s.readOnly && !clipR && <span className="pl-grip r" onPointerDown={(e) => begin(e, 'end', s.id)} aria-hidden />}
                </div>
              )
            })}
            {g && land && gesture.current?.moved && (() => { const ri = rowOf.get(land.roomId) ?? 0, l = sx(land.from), r = sx(land.to); return <div className={`pl-ghost ${land.ok ? 'ok' : 'no'}`} style={{ left: ROOMCOL + l, width: Math.max(r - l, 8), top: ri * ROW + 8, height: ROW - 16 }}><small>{short(land.from)} – {short(land.to)} · {diff(land.from, land.to)} night{diff(land.from, land.to) === 1 ? '' : 's'}</small></div> })()}
            {pend && pend.kind === 'create' && (() => { const a = Math.min(pend.a, pend.b), b = Math.max(pend.a, pend.b) + 1, okc = free(rooms[pend.room]?.id, addDays(first, a), addDays(first, b), []) && addDays(first, a) >= data.today; return <div className={`pl-ghost ${okc ? 'ok' : 'no'}`} style={{ left: ROOMCOL + a * dw + dw / 2, width: (b - a) * dw, top: pend.room * ROW + 8, height: ROW - 16 }}><small>{b - a} night{b - a === 1 ? '' : 's'}</small></div> })()}
            {draft && (() => { const ri = rowOf.get(draft.roomId) ?? 0; return <div className="pl-ghost ok" style={{ left: ROOMCOL + sx(draft.from), width: Math.max(sx(draft.to) - sx(draft.from), 8), top: ri * ROW + 8, height: ROW - 16 }} /> })()}
          </div>
        </div>
      </div>

      {selected && <StayPanel key={selected.id + selected.from + selected.to + selected.roomId} s={selected} data={data} free={free} edit={edit} busy={busy}
        onClose={() => setSel(null)}
        onSave={(p) => apply(selected, p)}
        onRemove={async () => {
          setBusy(true)
          try {
            const r = await staffApi.plannerRemove(selected.id)
            if (r.editId) { const eid = r.editId; pushUndo({ label: r.text, run: () => staffApi.plannerUndo(eid) }) }
            else if (r.restore) { const b = r.restore; pushUndo({ label: r.text, run: () => staffApi.plannerAdd({ roomId: b.roomId, from: b.from, to: b.to, text: b.text }) }) }
            toast(r.text); setSel(null); await load()
          } catch (e) { toast(msg(e)) } finally { setBusy(false) }
        }} />}
      {draft && <NewPanel draft={draft} data={data} free={free} busy={busy} onClose={() => setDraft(null)} onSave={async (b) => {
        setBusy(true)
        try {
          const r = await staffApi.plannerAdd(b)
          if (r.id) { let id = r.id; pushUndo({ label: r.text, run: async () => { await staffApi.plannerRemove(id); id = '' } }) }
          toast(r.text); setDraft(null); await load()
        } catch (e) { toast(msg(e)) } finally { setBusy(false) }
      }} />}
    </div>
  )
}
