import { describe, it, expect } from 'vitest'
import { awardFor, levelOf, xpForLevel, streakOf, scoreRoom, newTally, statsOf, profileOf, clock, fmtDuration, manilaDay } from '../src/housegame'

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
    expect(c1.award.xp).toBe(20); expect(t.best).toBe(1200); expect(c1.newBadges).toEqual(expect.arrayContaining(['rooms#1', 'fast#1', 'days#1', 'day#1'])); expect(c1.leveledUp).toBe(false)
    const c2 = scoreRoom(t, { rush: true, secs: null, now: NOW + 1000 })
    expect(t.xp).toBe(35); expect(t.rooms).toBe(2); expect(c2.leveledUp).toBe(false)
    const c3 = scoreRoom(t, { rush: false, secs: null, now: NOW + 2000 })
    expect(t.xp).toBe(45); expect(c3.leveledUp).toBe(true); expect(c3.level).toBe(2)
    expect(profileOf(t, manilaDay(NOW))).toMatchObject({ rooms: 3, today: 3, streak: 1, avgSecs: 1200, bestSecs: 1200 })
  })
  it('keeps the busiest day and the best streak for good', () => {
    const t = newTally('Jo'); for (let i = 0; i < 5; i++) scoreRoom(t, { rush: false, secs: null, now: NOW + i })
    expect(statsOf(t, manilaDay(NOW)).day).toBe(5); expect(statsOf({ ...t, perDay: {} }, '2027-01-30')).toMatchObject({ day: 5, streak: 1, days: 1 })
  })
  it('writes times for people to read', () => {
    expect(clock(247)).toBe('04:07'); expect(clock(3847)).toBe('1:04:07'); expect(fmtDuration(45)).toBe('45 s'); expect(fmtDuration(23 * 60 + 10)).toBe('23 min'); expect(fmtDuration(3900)).toBe('1 h 05 min')
  })
})

import { sizeBonus, sqmOf, targets, awardFor as award2 } from '../src/housegame'
describe('room size', () => {
  it('reads the area from the size text', () => {
    expect(sqmOf('24 sqm')).toBe(24); expect(sqmOf('Approx. 30 m²')).toBe(30); expect(sqmOf('27,5 square meters')).toBe(28); expect(sqmOf('')).toBeNull(); expect(sqmOf('big')).toBeNull(); expect(sqmOf('2 sqm')).toBeNull()
  })
  it('gives more points and more time to bigger rooms', () => {
    expect(sizeBonus(null)).toBe(0); expect(sizeBonus(14)).toBe(0); expect(sizeBonus(20)).toBe(1); expect(sizeBonus(35)).toBe(4); expect(sizeBonus(200)).toBe(8)
    expect(targets(null)).toEqual({ fast: 25, onTime: 40 }); expect(targets(50).fast).toBe(50); expect(targets(5).fast).toBe(15)
    expect(award2({ rush: false, secs: 30 * 60, sqm: 14 }).xp).toBe(10)   // 30 minutes in a small room: on time
    expect(award2({ rush: false, secs: 30 * 60, sqm: 50 }).xp).toBe(10 + 7 + 10) // the same time in a big room is lightning fast
    expect(award2({ rush: false, secs: null, sqm: 30 }).parts.some((p) => p.label.startsWith('Bigger room'))).toBe(true)
  })
})

import { badgeCount, catalog, earnedCount, gained, progress } from '../src/badges'
const ROOMS = [{ id: 'a', name: 'Twin Room' }, { id: 'b', name: 'Suite' }]
describe('badges', () => {
  it('has well over a thousand badges even with no rooms, and more with each room', () => {
    expect(badgeCount([])).toBeGreaterThanOrEqual(1000); expect(badgeCount(ROOMS)).toBe(badgeCount([]) + 2 * (18 + 7))
    const ids = catalog(ROOMS).map((b) => b.id); expect(new Set(ids).size).toBe(ids.length)
  })
  it('gives a first clean and trophies for each room', () => {
    const t = newTally('Maria'), c = scoreRoom(t, { rush: false, secs: null, now: NOW, roomId: 'a', rooms: ROOMS })
    expect(c.newBadges).toContain('room:a#1'); expect(c.newBadges).not.toContain('room:b#1')
    for (let i = 0; i < 4; i++) scoreRoom(t, { rush: false, secs: null, now: NOW + 1000 * (i + 1), roomId: 'a', rooms: ROOMS })
    const five = scoreRoom(t, { rush: false, secs: null, now: NOW + 9000, roomId: 'b', rooms: ROOMS })
    expect(statsOf(t, manilaDay(NOW))['room:a']).toBe(5)
    expect(five.newBadges).toContain('room:b#1'); expect(five.newBadges).toContain('allrooms#1'); expect(five.newBadges).toContain('explored#2')
    expect(catalog(ROOMS).find((b) => b.id === 'room:a#5')).toMatchObject({ trophy: true, icon: '🏆', name: 'Twin Room trophy ×5' })
    expect(catalog(ROOMS).find((b) => b.id === 'room:a#1')).toMatchObject({ trophy: false, icon: '🔑', name: 'First clean: Twin Room' })
  })
  it('counts early birds, weekends, big rooms and beaten records', () => {
    const t = newTally('Jo'), sat = Date.parse('2026-12-26T08:30:00+08:00')
    scoreRoom(t, { rush: false, secs: 30 * 60, now: sat, sqm: 40, roomId: 'a', rooms: ROOMS })
    scoreRoom(t, { rush: false, secs: 20 * 60, now: sat + 86_400_000, sqm: 40, roomId: 'a', rooms: ROOMS })
    expect(t).toMatchObject({ early: 2, weekend: 2, big: 2, biggest: 40, records: 1, fast: 2, days: 2 })
  })
  it('reports progress and the badges gained', () => {
    const p = progress({ rooms: 7 }, []).find((x) => x.family.id === 'rooms')!
    expect(p).toMatchObject({ got: 5, next: 10 }); expect(earnedCount({ rooms: 7 }, [])).toBeGreaterThanOrEqual(5)
    expect(gained({ rooms: 4 }, { rooms: 10 }, [])).toEqual(['rooms#5', 'rooms#10'])
  })
})

import { roomRecords } from '../src/housegame'
describe('room time records', () => {
  it('keeps the fastest, the longest and the average per room, and ignores a forgotten Mark ready', () => {
    const a = newTally('Maria'), b = newTally('Jo')
    scoreRoom(a, { rush: false, secs: 20 * 60, now: NOW, roomId: 'a', rooms: ROOMS })
    scoreRoom(a, { rush: false, secs: 50 * 60, now: NOW + 1000, roomId: 'a', rooms: ROOMS })
    scoreRoom(b, { rush: false, secs: 35 * 60, now: NOW + 2000, roomId: 'a', rooms: ROOMS })
    const forgot = scoreRoom(b, { rush: false, secs: 9 * 3600, now: NOW + 3000, roomId: 'a', rooms: ROOMS })
    expect(forgot.award.secs).toBeNull(); expect(forgot.award.xp).toBe(10)
    const r = roomRecords([a, b], ROOMS)
    expect(r[0]).toMatchObject({ room: 'Twin Room', cleaned: 4, timed: 3, avgSecs: Math.round((20 + 50 + 35) * 60 / 3), fastest: { secs: 1200, by: 'Maria' }, longest: { secs: 3000, by: 'Maria' } })
    expect(r[1]).toMatchObject({ cleaned: 0, fastest: null }); expect(profileOf(a, manilaDay(NOW)).worstSecs).toBe(3000)
  })
})

describe('monthly records, per-person times and thorough cleans', () => {
  it('keeps each month apart and counts a careful clean', () => {
    const t = newTally('Maria'), dec = Date.parse('2026-12-20T10:00:00+08:00'), jan = Date.parse('2027-01-03T10:00:00+08:00')
    scoreRoom(t, { rush: false, secs: 20 * 60, now: dec, roomId: 'a', rooms: ROOMS })
    scoreRoom(t, { rush: false, secs: 38 * 60, now: jan, roomId: 'a', rooms: ROOMS })   // 38 of 40 minutes: thorough
    expect(t.thorough).toBe(1)
    const a = roomRecords([t], ROOMS, '2026-12')[0], b = roomRecords([t], ROOMS, '2027-01')[0]
    expect(a).toMatchObject({ cleaned: 1, fastest: { secs: 1200 }, longest: { secs: 1200 } }); expect(b).toMatchObject({ cleaned: 1, avgSecs: 38 * 60 })
    expect(roomRecords([t], ROOMS)[0].longest?.secs).toBe(38 * 60)
    expect(profileOf(t, '2027-01-03').byRoom).toEqual([{ roomId: 'a', n: 2, timed: 2, avgSecs: 29 * 60, best: 1200, worst: 2280 }])
  })
})
