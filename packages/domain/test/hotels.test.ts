import { describe, it, expect } from 'vitest'
import { hotelSlug, withMarkup, roomIdFor, DEFAULT_HOTEL } from '../src/hotels'

describe('hotels', () => {
  it('makes a web-safe id from a name', () => { expect(hotelSlug('Sunset Palms Hotel!')).toBe('sunset-palms-hotel'); expect(hotelSlug('  Café del Mar ')).toBe('cafe-del-mar') })
  it('adds the markup to the net rate', () => { expect(withMarkup(1000, { markupPct: 10, markupFixed: 0 })).toBe(1100); expect(withMarkup(1000, { markupPct: 0, markupFixed: 150 })).toBe(1150); expect(withMarkup(999, { markupPct: 12.5, markupFixed: 0 })).toBe(1124) })
  it('keeps room ids unique across hotels', () => { expect(roomIdFor(DEFAULT_HOTEL, 'twin')).toBe('twin'); expect(roomIdFor('sunset', 'twin')).toBe('sunset--twin') })
})
