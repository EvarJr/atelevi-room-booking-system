/** What each kind of service asks of the guest and keeps on the priced line. Each kind is one class.
 *  To add a kind (a spa, a meal plan, a car rental): write a class that extends ServiceType, add it to SERVICE_TYPES below,
 *  and add its name to SERVICE_KINDS in services.ts. The guest page, the pricing and the catalog editor need no other change. */
import { SERVICE_LIMITS } from './servicelimits'
import type { ExtraLine, ExtraPick, ExtrasResult, FeeLine, Service, ServiceKind, ServiceOption } from './services'

export type PickFailure = Extract<ExtrasResult, { ok: false }>
/** What a service needs to know about the booking to check a pick. */
export interface PickContext { pax: number; inStay: (day: string | undefined) => boolean }
const fail = (reason: PickFailure['reason'], detail: string): PickFailure => ({ ok: false, reason, detail })
export const isFailure = (x: unknown): x is PickFailure => (x as PickFailure).ok === false
const goodTime = (v?: string) => !v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const clock12 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}` }

export abstract class ServiceType {
  abstract readonly kind: ServiceKind
  /** The answers this kind keeps on the line, checked, or a failure. Most kinds keep none. */
  collect(_s: Service, _o: ServiceOption, _p: ExtraPick, _c: PickContext): Partial<ExtraLine> | PickFailure { return {} }
  /** Extra charges this kind adds to a line (late arrival, foreign ID). */
  fees(_s: Service, _o: ServiceOption, _a: { time?: string; foreignIds?: number }): FeeLine[] { return [] }
}

/** Airport and jetty pick-ups: where from, the flight, the return trip, who is travelling. */
class TransferType extends ServiceType {
  readonly kind = 'transfer' as const
  collect(s: Service, o: ServiceOption, p: ExtraPick, c: PickContext) {
    const extra: Partial<ExtraLine> = {}
    const place = (v: string | undefined) => {
      const t = (v ?? '').replace(/\s+/g, ' ').trim().slice(0, SERVICE_LIMITS.airport)
      return s.airports.length && !s.airports.includes(t) ? null : (t || undefined)
    }
    const a1 = place(p.airport); if (a1 === null) return fail('airport', s.name)
    extra.leg = o.leg; if (a1) extra.airport = a1
    const f1 = (p.flight ?? '').trim().slice(0, SERVICE_LIMITS.flight); if (f1) extra.flight = f1
    if (o.leg === 'both') {
      if (!p.date2) return fail('date-needed', `${s.name} (return)`)
      if (!c.inStay(p.date2)) return fail('date-outside-stay', `${s.name} ${p.date2}`)
      if (!goodTime(p.time2)) return fail('time-format', p.time2 ?? '')
      const a2 = place(p.airport2); if (a2 === null) return fail('airport', s.name)
      extra.date2 = p.date2; if (p.time2) extra.time2 = p.time2; if (a2) extra.airport2 = a2
      const f2 = (p.flight2 ?? '').trim().slice(0, SERVICE_LIMITS.flight); if (f2) extra.flight2 = f2
    }
    for (const k of ['adults', 'kids45', 'kids3', 'foreignIds'] as const) {
      const v = p[k]; if (v == null) continue
      if (!Number.isInteger(v) || v < 0 || v > SERVICE_LIMITS.count) return fail('qty', `${s.name}: ${k}`)
      extra[k] = v
    }
    return extra
  }
  /** Arriving at or after the late time (not for a drop-off only), and foreign ID holders per head. */
  fees(s: Service, o: ServiceOption, a: { time?: string; foreignIds?: number }): FeeLine[] {
    const f = s.fees; if (!f) return []
    const out: FeeLine[] = []
    if (f.lateFee > 0 && f.lateAfter && o.leg !== 'departure' && a.time && a.time >= f.lateAfter) out.push({ label: `Late arrival (${clock12(f.lateAfter)} or later)`, amount: f.lateFee })
    if (f.foreignIdFee > 0 && (a.foreignIds ?? 0) > 0) out.push({ label: `Foreign ID x ${a.foreignIds}`, amount: f.foreignIdFee * a.foreignIds! })
    return out
  }
}
class ActivityType extends ServiceType { readonly kind = 'activity' as const }
class OtherType extends ServiceType { readonly kind = 'other' as const }

/** Every kind of service, by name. */
export const SERVICE_TYPES: ServiceType[] = [new TransferType(), new ActivityType(), new OtherType()]
export const serviceType = (k: ServiceKind): ServiceType => SERVICE_TYPES.find((t) => t.kind === k) ?? SERVICE_TYPES[SERVICE_TYPES.length - 1]
