import { describe, it, expect } from 'vitest'
import { forecast, levelOf, DB_LIMIT_BYTES } from '../src/db-usage'

const MB = 1048576
describe('database free space', () => {
  it('colours the bar by how full it is', () => { expect(levelOf(10)).toBe('ok'); expect(levelOf(70)).toBe('warn'); expect(levelOf(89.9)).toBe('warn'); expect(levelOf(90)).toBe('bad') })
  it('needs a few days of readings before it forecasts', () => {
    expect(forecast([], 10 * MB)).toEqual({ perDayBytes: null, daysLeft: null })
    expect(forecast([{ day: '2026-12-01', bytes: 10 * MB }, { day: '2026-12-02', bytes: 11 * MB }], 11 * MB).daysLeft).toBeNull()
  })
  it('counts the days until 500 MB at the recent pace', () => {
    const f = forecast([{ day: '2026-12-01', bytes: 100 * MB }, { day: '2026-12-11', bytes: 110 * MB }], 110 * MB)
    expect(f.perDayBytes).toBe(MB); expect(f.daysLeft).toBe(Math.floor((DB_LIMIT_BYTES - 110 * MB) / MB))
  })
  it('says nothing about days when the database is not growing', () => {
    const f = forecast([{ day: '2026-12-01', bytes: 100 * MB }, { day: '2026-12-11', bytes: 99 * MB }], 99 * MB)
    expect(f.daysLeft).toBeNull()
  })
})
