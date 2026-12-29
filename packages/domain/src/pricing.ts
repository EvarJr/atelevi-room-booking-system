// PricingService: pure logic, no screen and no database. Ported from the tested prototype.
// Money rules (found by simulation): whole pesos only; percentages are whole hundredths of a percent
// (basis points); every product is divided once and rounded half up, in integers, so lines always add up.
import { fromDay, toDay } from './dates'
import type { Promo, Quote, QuoteCharge, QuoteLine, QuoteRequest, Season, Settings } from './types'

const bps = (percent: number) => Math.round(percent * 100)
const divRound = (n: number, d: number) => Math.floor((n + d / 2) / d)

/** The smallest guest count a rate table has a price for (the room's starting price). */
export const lowestKey = (t: Record<number, number>): number => { const k = Object.keys(t).map(Number).filter((n) => n >= 1); return k.length ? Math.min(...k) : 1 }

export class PricingService {
  private s: Settings

  // Works on a frozen copy, so later edits to the live settings never change a quote.
  constructor(settings: Settings) {
    this.s = JSON.parse(JSON.stringify(settings))
  }

  get version() { return this.s.version }

  quote(sel: QuoteRequest): Quote {
    const s = this.s
    const nights = toDay(sel.checkOut) - toDay(sel.checkIn)
    const fail = (reason: string, detail?: string | number): Quote => ({ ok: false, reason, detail, settingsVersion: s.version })
    if (!(nights >= 1)) return fail('dates')
    if (!sel.rooms || sel.rooms.length === 0) return fail('no-rooms')
    const seen = new Set<string>(), taken = new Set<string>()
    for (const r of sel.rooms) {
      const a = r.from ?? sel.checkIn, b = r.to ?? sel.checkOut
      if (a < sel.checkIn || b > sel.checkOut || toDay(b) - toDay(a) < 1) return fail('segment-dates', r.roomId)
      const key = `${r.roomId}|${a}|${b}`
      if (taken.has(key)) return fail('duplicate-room', r.roomId)
      taken.add(key); seen.add(r.roomId)
    }

    // minimum stay: the strictest rule that applies to any selected room and the check-in date
    let need = 0
    for (const rule of s.stayRules || []) {
      const covers = (!rule.from || sel.checkIn >= rule.from) && (!rule.to || sel.checkIn <= rule.to)
      const forRoom = rule.scope === 'all' || seen.has(rule.scope) || sel.rooms.some((r) => s.rooms.find((x) => x.id === rule.scope)?.units?.includes(r.roomId))
      if (covers && forRoom) need = Math.max(need, rule.nights)
    }
    if (nights < need) return fail('min-stay', need)

    const lines: QuoteLine[] = []
    for (const [pieceNo, r] of sel.rooms.entries()) {
      const pc = r.slot != null ? { piece: pieceNo } : {}
      const room = s.rooms.find((x) => x.id === r.roomId) ?? s.rooms.find((x) => x.units?.includes(r.roomId)) // an identical unit is priced as its listing
      if (!room) return fail('unknown-room', r.roomId)
      const adults = r.adults, extra = r.extra || 0
      if (!(adults >= 1) || adults > room.capacity) return fail('capacity', r.roomId)
      if (extra < 0 || extra > room.maxExtra) return fail('extra-limit', r.roomId)
      if (room.maxKids != null && (r.kids || []).length > room.maxKids) return fail('kids-limit', r.roomId)
      for (let d = toDay(r.from ?? sel.checkIn); d < toDay(r.to ?? sel.checkOut); d++) {
        const date = fromDay(d)
        const season = this.seasonFor(date)
        const table = (season && season.rates && season.rates[room.id]) || room.rates
        const fee = season && season.extraFee && season.extraFee[room.id] != null ? season.extraFee[room.id] : room.extraFee
        // A room can start its price list at a minimum number of guests: fewer guests pay the starting price.
        const lo = lowestKey(table), priced = Math.max(adults, lo)
        if (table[priced] == null) return fail('no-rate', r.roomId + ':' + priced)
        const mult = 10000 + (season && season.percent ? bps(season.percent) : 0)
        const roomLine = divRound((table[priced] + extra * fee) * mult, 10000)
        lines.push({ ...pc, roomId: room.id, date, kind: 'room', amount: roomLine, adults, extra, seasonName: season?.name, ...(extra ? { extraAmount: roomLine - divRound(table[priced] * mult, 10000) } : {}) })
        for (const age of r.kids || []) {
          const rule = (s.kidRules || []).find((k) => age >= k.from && age <= k.to)
          if (!rule || rule.type === 'free') continue
          const amt = rule.type === 'fixed' ? (rule.value || 0) : divRound(table[lo] * mult * bps(rule.value || 0), 100000000 * lo)   // a percent of one adult's share: the starting price shared by the guests it is priced for (a room priced for 6 guests is shared by 6)
          lines.push({ ...pc, roomId: room.id, date, kind: 'kid', amount: amt })
        }
      }
    }
    const subtotal = lines.reduce((a, l) => a + l.amount, 0)

    // promos: automatic ones, or the one whose code the guest typed. The best single discount wins.
    let best: { id: string; name: string; amount: number } | null = null
    for (const p of s.promos || []) {
      if (p.active === false) continue
      if (p.code && (!sel.promoCode || p.code.toUpperCase() !== String(sel.promoCode).trim().toUpperCase())) continue
      if (sel.checkIn < p.start || sel.checkIn > p.end) continue
      if (p.minNights && nights < p.minNights) continue
      const lead = (id: string) => s.rooms.find((x) => x.units?.includes(id))?.id ?? id
      const scoped = lines.filter((l) => !p.rooms || p.rooms.includes(lead(l.roomId)))
      const base = scoped.reduce((a, l) => a + l.amount, 0)
      if (base === 0) continue
      const amount = p.type === 'percent' ? divRound(base * bps(p.value), 10000) : Math.min(p.value, subtotal)
      if (!best || amount > best.amount || (amount === best.amount && p.id < best.id)) best = { id: p.id, name: p.name, amount }
    }
    const discount = best ? best.amount : 0

    // charges: percent ones use the price after the promo, and never compound on each other
    const base = subtotal - discount
    // person-nights: each guest counts for every night they stay, wherever they sleep
    const personNights = sel.rooms.reduce((a, r) => a + (r.adults + (r.extra || 0)) * (toDay(r.to ?? sel.checkOut) - toDay(r.from ?? sel.checkIn)), 0)
    const charges: QuoteCharge[] = []
    for (const c of s.charges || []) {
      if (c.active === false) continue
      let amount: number
      if (c.type === 'percent') {
        amount = c.mode === 'added' ? divRound(base * bps(c.value), 10000) : base - divRound(base * 10000, 10000 + bps(c.value))
      } else {
        const per = c.per || 'stay'
        amount = c.value * (per === 'night' ? nights : per === 'person' ? personNights : 1)
      }
      charges.push({ id: c.id, name: c.name, mode: c.mode, amount })
    }
    const chargesTotal = charges.filter((c) => c.mode === 'added').reduce((a, c) => a + c.amount, 0)
    return { ok: true, nights, lines, subtotal, promo: best ? best.id : null, promoName: best ? best.name : null, discount, charges, chargesTotal, total: base + chargesTotal, settingsVersion: s.version }
  }

  seasonFor(date: string): Season | null {
    let hit: Season | null = null
    for (const se of this.s.seasons || []) {
      if (date >= se.start && date <= se.end && (!hit || se.priority > hit.priority)) hit = se
    }
    return hit
  }

  // Explains why a code did not apply (used by the promo box on the review page).
  explainCode(code: string, checkIn: string, nights: number): { ok: boolean; promo?: Promo; reason?: string } {
    const p = (this.s.promos || []).find((x) => x.code && x.code.toUpperCase() === code.trim().toUpperCase())
    if (!p || p.active === false) return { ok: false, reason: 'We do not recognise that code.' }
    if (checkIn < p.start || checkIn > p.end) return { ok: false, reason: 'This code is not valid for your check-in date.' }
    if (p.minNights && nights < p.minNights) return { ok: false, reason: `This code needs at least ${p.minNights} nights.` }
    return { ok: true, promo: p }
  }
}
