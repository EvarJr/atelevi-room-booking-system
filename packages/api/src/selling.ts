// What guests pay: a hotel's published net rates with the agency's markup added. The first hotel has no markup, so its prices pass through untouched.
import { DEFAULT_HOTEL, withMarkup, type Hotel } from '@atelevi/domain/hotels'
import type { RateTable, Settings } from '@atelevi/domain/types'
import type { Repository } from './repository'

type Markup = Pick<Hotel, 'markupPct' | 'markupFixed'>
const rates = (t: RateTable, m: Markup): RateTable => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, withMarkup(v, m)]))

/** Net rates in, selling rates out. Percent seasons ("peak +20%") act on the marked-up base, so they need no change. */
export function applyMarkup(s: Settings, m: Markup): Settings {
  if (!m.markupPct && !m.markupFixed) return s
  return {
    ...s,
    rooms: s.rooms.map((r) => ({ ...r, extraFee: r.extraFee ? withMarkup(r.extraFee, m) : r.extraFee, rates: rates(r.rates, m) })),
    seasons: s.seasons.map((x) => ({
      ...x,
      ...(x.rates ? { rates: Object.fromEntries(Object.entries(x.rates).map(([id, t]) => [id, rates(t, m)])) } : {}),
      ...(x.extraFee ? { extraFee: Object.fromEntries(Object.entries(x.extraFee).map(([id, v]) => [id, v ? withMarkup(v, m) : v])) } : {}),
    })),
  }
}

/** The live price list as guests (and quotes made for them) see it. */
export async function sellingPrices(repo: Repository): Promise<{ version: number; settings: Settings }> {
  const live = await repo.livePrices()
  if (repo.hotelId === DEFAULT_HOTEL) return live
  const h = (await repo.hotels()).find((x) => x.id === repo.hotelId)
  return h ? { ...live, settings: applyMarkup(live.settings, h) } : live
}
