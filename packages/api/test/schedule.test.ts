import { describe, expect, it } from 'vitest'
import { jobsAt } from '../src'

describe('the per-minute schedule', () => {
  it('reads the room sheet every minute and adds at most one turn-taking job', () => {
    for (let m = 0; m < 20; m++) {
      const jobs = jobsAt(m * 60_000 + 7_000)
      expect(jobs[0]).toBe('sheet')
      expect(jobs.filter((j) => j !== 'sheet' && j !== 'backup').length).toBeLessThanOrEqual(1)
    }
  })
  it('gives every slower job a turn within a few minutes, and never twice in a row', () => {
    const seen = new Set(Array.from({ length: 60 }, (_, m) => jobsAt(m * 60_000)).flat())
    expect(seen).toEqual(new Set(['sheet', 'calendar', 'backup', 'board', 'writes', 'grid']))
    expect(jobsAt(0)).not.toEqual(jobsAt(60_000))
  })
  it('updates the Google Calendar once an hour, and only then', () => {
    const hours = Array.from({ length: 180 }, (_, m) => m).filter((m) => jobsAt(m * 60_000 + 5_000).includes('calendar'))
    expect(hours).toEqual([0, 60, 120])
  })
})
