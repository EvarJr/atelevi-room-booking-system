/** Small SVG charts for the executive dashboard: grouped bars, horizontal bars and a donut. No library, no network. */
/** The guest house's own colours: ocean for sales, coral for money out, palm green for profit, sun for highlights. */
export const OCEAN = '#106880', SUN = '#f4a919', CORAL = '#c74a50', PALM = '#1e8e5a', LAGOON = '#5fb3c9', SAND = '#cdb57a'
export const PALETTE = [OCEAN, SUN, LAGOON, CORAL, PALM, SAND, '#8a5a00', '#a9b0be']
const GRID = '#ece8da', AXIS = '#5b6578', INK = '#0d1321', TRACK = '#efe9d6'
export const short = (cents: number) => { const p = Math.abs(cents) / 100, s = p >= 1_000_000 ? `${+(p / 1_000_000).toFixed(1)}M` : p >= 1000 ? `${+(p / 1000).toFixed(1)}k` : String(Math.round(p)); return (cents < 0 ? '−' : '') + s }
const nice = (max: number) => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(max, 1)))), n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p }

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return <div className="ex-legend">{items.map((i) => <span key={i.name}><i style={{ background: i.color }} />{i.name}</span>)}</div>
}

export function GroupBars({ cats, series, label }: { cats: string[]; series: { name: string; color: string; values: number[] }[]; label: string }) {
  const W = 640, H = 250, P = { l: 52, r: 10, t: 14, b: 30 }, all = series.flatMap((s) => s.values), top = nice(Math.max(1, ...all)), low = Math.min(0, ...all), span = top - low
  const y = (v: number) => P.t + ((top - v) / span) * (H - P.t - P.b), gw = (W - P.l - P.r) / Math.max(1, cats.length), bw = Math.min(70, (gw * 0.7) / series.length)
  const ticks = [0, 1, 2, 3, 4].map((i) => low + (span * i) / 4)
  return (
    <div>
      <Legend items={series} />
      <svg viewBox={`0 0 ${W} ${H}`} className="ex-svg" role="img" aria-label={label}>
        {ticks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke={GRID} /><text x={P.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS}>{short(t)}</text></g>)}
        {cats.map((c, i) => {
          const x0 = P.l + i * gw + (gw - bw * series.length) / 2
          return <g key={c}>
            {series.map((s, k) => { const v = s.values[i] ?? 0, yy = Math.min(y(v), y(0)), hh = Math.abs(y(v) - y(0)); return <g key={s.name}><rect x={x0 + k * bw} y={yy} width={bw - 2} height={Math.max(hh, v ? 2 : 0)} rx="5" fill={s.color}><title>{`${c} · ${s.name}: ${short(v)}`}</title></rect>{v !== 0 && <text x={x0 + k * bw + (bw - 2) / 2} y={yy - 4} textAnchor="middle" fontSize="10" fontWeight="700" fill={INK}>{short(v)}</text>}</g> })}
            <text x={P.l + i * gw + gw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill={AXIS}>{c.length > 18 ? c.slice(0, 17) + '…' : c}</text>
          </g>
        })}
      </svg>
    </div>
  )
}

export function HBars({ rows, color = OCEAN, label }: { rows: { name: string; cents: number }[]; color?: string; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.cents)), H = Math.max(80, rows.length * 44 + 30), W = 640, L = 170
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ex-svg" role="img" aria-label={label}>
      {rows.map((r, i) => { const w = (r.cents / max) * (W - L - 64), yy = 10 + i * 44; return <g key={r.name}><text x={L - 10} y={yy + 22} textAnchor="end" fontSize="12" fill={INK}>{r.name.length > 24 ? r.name.slice(0, 23) + '…' : r.name}</text><rect x={L} y={yy + 4} width={Math.max(w, 2)} height="28" rx="6" fill={color} /><text x={L + w + 8} y={yy + 23} fontSize="11" fontWeight="700" fill={INK}>{short(r.cents)}</text></g> })}
    </svg>
  )
}

export function Donut({ slices, label, center }: { slices: { name: string; value: number; color: string }[]; label: string; center?: string }) {
  const total = slices.reduce((n, s) => n + s.value, 0), R = 80, r = 50, C = 2 * Math.PI * ((R + r) / 2), sw = R - r
  let acc = 0
  return (
    <div className="ex-donut">
      <svg viewBox="0 0 200 200" role="img" aria-label={label} width="190" height="190">
        <circle cx="100" cy="100" r={(R + r) / 2} fill="none" stroke={TRACK} strokeWidth={sw} />
        {total > 0 && slices.map((s) => { const len = (s.value / total) * C, el = <circle key={s.name} cx="100" cy="100" r={(R + r) / 2} fill="none" stroke={s.color} strokeWidth={sw} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 100 100)"><title>{`${s.name}: ${short(s.value)}`}</title></circle>; acc += len; return el })}
        <text x="100" y="106" textAnchor="middle" fontSize="16" fontWeight="700" fill={INK}>{center ?? ''}</text>
      </svg>
      <Legend items={slices.map((s) => ({ name: s.name, color: s.color }))} />
    </div>
  )
}
