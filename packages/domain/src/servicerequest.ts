import type { Inquiry, QuoteOk } from './types'

/** A request for services (and packages made only of services) with no room. It is stored like any inquiry, with no rooms and a room price of nothing. */
export const REQUEST_LIMITS = { maxDays: 60 } as const

/** The room part of a services-only request: nothing, so the whole price is the services. */
export function serviceOnlyQuote(settingsVersion: number): QuoteOk {
  return { ok: true, nights: 0, lines: [], subtotal: 0, promo: null, promoName: null, discount: 0, charges: [], chargesTotal: 0, total: 0, settingsVersion }
}

/** True for an inquiry that asks for services only. */
export const isServiceOnly = (i: Pick<Inquiry, 'rooms'>) => i.rooms.length === 0
