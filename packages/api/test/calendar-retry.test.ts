import { describe, it, expect } from 'vitest'
import { MemoryRepository } from '../src/memory'
import { calendarNeedsRetry, CALL_TIMEOUT_MS } from '../src/calendar'

const repo = () => new MemoryRepository({ version: 1, settings: { version: 1, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as never }, [])
const status = (o: object) => ({ at: 1, ok: true, events: 5, created: 0, updated: 0, removed: 0, pending: 0, error: null, hash: 'x', ...o })

describe('calendar retry', () => {
  it('waits longer than the script works, so a slow update is not cut off', () => { expect(CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(45_000) })
  it('retries after a failure or an unfinished update, not after a finished one', async () => {
    const r = repo()
    expect(await calendarNeedsRetry(r)).toBe(false)
    await r.putSetting('calendar_status', status({}), null); expect(await calendarNeedsRetry(r)).toBe(false)
    await r.putSetting('calendar_status', status({ ok: false, error: 'timeout' }), null); expect(await calendarNeedsRetry(r)).toBe(true)
    await r.putSetting('calendar_status', status({ pending: 12 }), null); expect(await calendarNeedsRetry(r)).toBe(true)
  })
})
