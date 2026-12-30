import { describe, it, expect } from 'vitest'
import { sourceOf, sourceLabel } from '../src/source'
import { activityReport, type ActivityRow } from '../src/activity'

const own = 'atelevi.com'
describe('where a guest came from', () => {
  it('uses a name put in the link first', () => {
    expect(sourceOf({ src: 'FBPost-1', referrer: 'https://www.google.com/', ownHost: own })).toBe('fbpost-1')
    expect(sourceOf({ src: 'bad name!', referrer: 'https://l.facebook.com/l.php?u=x', ownHost: own })).toBe('facebook')   // not a word: ignored
    expect(sourceOf({ src: '<script>', referrer: '', ownHost: own })).toBe('direct')
  })
  it('knows the usual places', () => {
    const f = (referrer: string) => sourceOf({ referrer, ownHost: own })
    expect(f('https://l.facebook.com/l.php?u=abc&h=secret')).toBe('facebook'); expect(f('https://m.facebook.com/')).toBe('facebook'); expect(f('https://fb.me/x')).toBe('facebook')
    expect(f('https://www.google.com.ph/')).toBe('google'); expect(f('https://www.bing.com/search')).toBe('search')
    expect(f('https://l.instagram.com/?u=x')).toBe('instagram'); expect(f('https://m.me/atelevi')).toBe('messenger'); expect(f('https://wa.me/63')).toBe('whatsapp')
    expect(f('https://www.tiktok.com/@x')).toBe('tiktok'); expect(f('https://youtu.be/x')).toBe('youtube')
    expect(f('https://someblog.example/post')).toBe('other'); expect(f('not a url')).toBe('other'); expect(f('')).toBe('direct')
    expect(f('https://notfacebook.com/')).toBe('other')   // only the real site, not a look-alike name
  })
  it('does not count moving around inside the site', () => {
    expect(sourceOf({ referrer: 'https://atelevi.com/rooms', ownHost: own })).toBe('')
    expect(sourceOf({ referrer: 'https://www.atelevi.com/', ownHost: own })).toBe('')
  })
  it('names a source in words for the team', () => {
    expect(sourceLabel('facebook')).toBe('Facebook'); expect(sourceLabel('fbpost')).toBe('Link “fbpost”')
  })
})

describe('the report by source and by hour', () => {
  const at = (h: number) => Date.parse(`2026-12-01T${String(h).padStart(2, '0')}:10:00+08:00`)
  const row = (visitor: string, kind: ActivityRow['kind'], h: number, src?: string, extra: Partial<ActivityRow> = {}): ActivityRow => ({ at: at(h), visitor, staff: false, kind, ...(src ? { src } : {}), ...extra })
  const search = { checkIn: '2026-12-25', checkOut: '2026-12-27', adults: 2, kids: 0, rooms: 1 }
  const rows: ActivityRow[] = [
    row('a', 'page', 20, 'facebook', { page: 'home' }), row('a', 'search', 20, 'facebook', search), row('a', 'sent', 21, 'facebook'),
    row('b', 'page', 20, 'facebook', { page: 'home' }), row('b', 'search', 20, 'facebook', search),
    row('c', 'page', 10, 'direct', { page: 'home' }),
    row('d', 'page', 10, undefined, { page: 'home' }),
  ]
  it('counts visitors, searchers and senders for each source', () => {
    const a = activityReport(rows, { staff: 'exclude', onlyNotSent: false })
    expect(a.sources).toEqual([
      { src: 'facebook', label: 'Facebook', visitors: 2, searched: 2, sent: 1 },
      { src: 'direct', label: 'Typed the address or saved it', visitors: 1, searched: 0, sent: 0 },
      { src: 'unknown', label: 'Not known (before source tracking)', visitors: 1, searched: 0, sent: 0 },
    ])
    expect(a.journeys.find((j) => j.visitor === 'a')?.src).toBe('facebook')
  })
  it('joins the least common sources when there are many', () => {
    const many = Array.from({ length: 20 }, (_, i) => row('v' + i, 'page', 9, 'link' + i, { page: 'home' }))
    const a = activityReport(many, { staff: 'exclude', onlyNotSent: false })
    expect(a.sources).toHaveLength(12); expect(a.sources[11]).toMatchObject({ src: 'more', label: 'Other links', visitors: 9 })
  })
  it('counts the guests on the site in each hour of the day (Manila time)', () => {
    const a = activityReport(rows, { staff: 'exclude', onlyNotSent: false })
    expect(a.byHour).toHaveLength(24)
    expect(a.byHour[20]).toEqual({ hour: 20, visitors: 2, searched: 2, sent: 0 })
    expect(a.byHour[21]).toEqual({ hour: 21, visitors: 1, searched: 0, sent: 1 })
    expect(a.byHour[10]).toEqual({ hour: 10, visitors: 2, searched: 0, sent: 0 })
    expect(a.byHour[3].visitors).toBe(0)
  })
})
