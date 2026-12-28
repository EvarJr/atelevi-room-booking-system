import { describe, it, expect } from 'vitest'
import { awardFor, levelOf, xpForLevel, streakOf, scoreRoom, newTally, earned, profileOf, clock, fmtDuration, manilaDay } from '../src/housegame'

const NOW = Date.parse('2026-12-29T10:00:00+08:00')
describe('housekeeping game', () => {
  it('gives points for a room, more for a rush and for being quick', () => {
    expect(awardFor({ rush: false, secs: null }).xp).toBe(10)
    expect(awardFor({ rush: true, secs: null }).xp).toBe(15)
    expect(awardFor({ rush: false, secs: 20 * 60 }).xp).toBe(20)           // lightning fast
    expect(awardFor({ rush: true, secs: 35 * 60 }).xp).toBe(20)            // rush + on time
    expect(awardFor({ rush: false, secs: 90 * 60 }).xp).toBe(10)           // slow costs nothing
  })
  it('does not count a time that is too quick to be honest', () => {
    const a = awardFor({ rush: false, secs: 20 }); expect(a.xp).toBe(10); expect(a.secs).toBeNull()
  })
  it('levels up as points grow', () => {
    expect(levelOf(0).level).toBe(1); expect(levelOf(39).level).toBe(1); expect(levelOf(40).level).toBe(2); expect(levelOf(120).level).toBe(3)
    expect(xpForLevel(4)).toBe(240); expect(levelOf(60)).toMatchObject({ level: 2, into: 20, need: 80, pct: 25 })
  })
  it('counts a streak of days in a row, and does not lose it before today\'s first room', () => {
    const p = { '2026-12-27': 1, '2026-12-28': 2, '2026-12-29': 1 }
    expect(streakOf(p, '2026-12-29')).toBe(3)
    expect(streakOf({ '2026-12-27': 1, '2026-12-28': 2 }, '2026-12-29')).toBe(2)
    expect(streakOf({ '2026-12-20': 3 }, '2026-12-29')).toBe(0)
  })
  it('scores a room: points, time record, badges and level up', () => {
    const t = newTally('Maria')
    const c1 = scoreRoom(t, { rush: false, secs: 20 * 60, now: NOW })
    expect(c1.award.xp).toBe(20); expect(t.best).toBe(1200); expect(c1.newBadges).toEqual(['first', 'speedy']); expect(c1.leveledUp).toBe(false)
    const c2 = scoreRoom(t, { rush: true, secs: null, now: NOW + 1000 })
    expect(t.xp).toBe(35); expect(t.rooms).toBe(2); expect(c2.leveledUp).toBe(false)
    const c3 = scoreRoom(t, { rush: false, secs: null, now: NOW + 2000 })
    expect(t.xp).toBe(45); expect(c3.leveledUp).toBe(true); expect(c3.level).toBe(2)
    expect(profileOf(t, manilaDay(NOW))).toMatchObject({ rooms: 3, today: 3, streak: 1, avgSecs: 1200, bestSecs: 1200 })
  })
  it('earns the high five and keeps badges for good', () => {
    const t = newTally('Jo'); for (let i = 0; i < 5; i++) scoreRoom(t, { rush: false, secs: null, now: NOW + i })
    expect(earned(t, manilaDay(NOW))).toContain('five_day'); expect(earned({ ...t, perDay: {} }, '2027-01-30')).toContain('five_day')
  })
  it('writes times for people to read', () => {
    expect(clock(247)).toBe('04:07'); expect(clock(3847)).toBe('1:04:07'); expect(fmtDuration(45)).toBe('45 s'); expect(fmtDuration(23 * 60 + 10)).toBe('23 min'); expect(fmtDuration(3900)).toBe('1 h 05 min')
  })
})
