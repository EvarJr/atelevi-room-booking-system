export function HBars({ rows }: { rows: { label: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n))
  return <div className="hbars">{rows.map((r) => <div key={r.label}><span>{r.label}</span><i style={{ width: `${(r.n / max) * 100}%` }} /><b>{r.n}</b></div>)}</div>
}
