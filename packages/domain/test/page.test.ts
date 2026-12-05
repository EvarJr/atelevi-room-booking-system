import { describe, expect, it } from 'vitest'
import { pageFromLink } from '../src/page'

describe('pageFromLink', () => {
  it.each([
    ['AteleviGuestHouse', 'AteleviGuestHouse'], ['@AteleviGuestHouse', 'AteleviGuestHouse'], ['  atelevi.gh ', 'atelevi.gh'],
    ['https://www.facebook.com/AteleviGuestHouse/', 'AteleviGuestHouse'], ['facebook.com/AteleviGuestHouse?mibextid=abc', 'AteleviGuestHouse'],
    ['https://m.facebook.com/AteleviGuestHouse/about', 'AteleviGuestHouse'], ['https://m.me/AteleviGuestHouse', 'AteleviGuestHouse'], ['m.me/AteleviGuestHouse?ref=x', 'AteleviGuestHouse'],
    ['https://www.facebook.com/profile.php?id=61555555555', '61555555555'], ['https://www.facebook.com/people/Atelevi-Guest-House/61555555555/', '61555555555'],
    ['https://fb.com/AteleviGuestHouse', 'AteleviGuestHouse'], ['', ''],
  ])('%s -> %s', (i, o) => expect(pageFromLink(i)).toBe(o))
  it.each(['https://evil.example/AteleviGuestHouse', 'https://www.facebook.com/share/abc123/', 'https://www.facebook.com/groups/1234567', 'a b', 'ab', 'https://www.facebook.com/'])('refuses %s', (i) => expect(pageFromLink(i)).toBeNull())
})
