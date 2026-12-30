import { SECURITY_KIND_KEYS, type SecurityEvent, type SecurityKind } from '@atelevi/domain/security'

const MINUTE = 60_000
/** Ids and long tokens removed, so "the same place" counts as one. */
export const shapeOf = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\/[A-Za-z0-9_-]{20,}/g, '/:token').slice(0, 80)

/**
 * Counts what the site refuses, in memory, and hands it over once a minute. A flood therefore costs one small write a minute, never one per request.
 * It only counts: nothing here refuses anything.
 */
export class SecurityWatch {
  private since = 0
  private seen = new Map<SecurityKind, { n: number; ips: Map<string, number>; paths: Map<string, number> }>()
  /** Remember one refused request. */
  note(kind: SecurityKind, ip: string, path: string) {
    const k = this.seen.get(kind) ?? { n: 0, ips: new Map(), paths: new Map() }
    k.n++
    // only the busiest few are kept: the map is capped so a flood from many addresses cannot grow it
    if (k.ips.size < 30 || k.ips.has(ip)) k.ips.set(ip, (k.ips.get(ip) ?? 0) + 1)
    const p = shapeOf(path); if (k.paths.size < 30 || k.paths.has(p)) k.paths.set(p, (k.paths.get(p) ?? 0) + 1)
    this.seen.set(kind, k)
  }
  /** What is waiting, if a minute has passed since the last hand-over; empty otherwise. Taking it clears it. */
  take(now: number): SecurityEvent[] {
    if (!this.since) this.since = now   // the first minute starts with the first request
    if (!this.seen.size || now - this.since < MINUTE) return []
    this.since = now
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 5)
    const out = SECURITY_KIND_KEYS.filter((k) => this.seen.has(k)).map((kind): SecurityEvent => {
      const k = this.seen.get(kind)!
      return { at: now, kind, n: k.n, ips: top(k.ips).map(([ip, n]) => ({ ip, n })), paths: top(k.paths).map(([path, n]) => ({ path, n })) }
    })
    this.seen.clear()
    return out
  }
}
