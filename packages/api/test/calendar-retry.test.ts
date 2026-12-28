import { describe, it, expect } from 'vitest'
import { MemoryRepository } from '../src/memory'
import { calendarNeedsRetry, budgetFor, isQuotaError, CALL_TIMEOUT_MS, BUDGET_MAX_MS, MANUAL_MAX_MS, QUOTA_WAIT_MS } from '../src/calendar'

const repo = () => new MemoryRepository({ version: 1, settings: { version: 1, rooms: [], seasons: [], kidRules: [], stayRules: [], promos: [], charges: [] } as never }, [])
const status = (o: object) => ({ at: 1, ok: true, events: 5, created: 0, updated: 0, removed: 0, pending: 0, error: null, hash: 'x', ...o })

describe('calendar retry', () => {
  it('waits longer than the script works, so a slow update is not cut off', () => { expect(CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(45_000) })
  it('retries after a failure or an unfinished update, not after a finished one', async () => {
    const r = repo()
    const at = 1_000_000, later = at + 5 * 60_000
    expect(await calendarNeedsRetry(r, later)).toBe(false)
    await r.putSetting('calendar_status', status({ at }), null); expect(await calendarNeedsRetry(r, later)).toBe(false)
    await r.putSetting('calendar_status', status({ at, ok: false, error: 'timeout' }), null); expect(await calendarNeedsRetry(r, later)).toBe(true)
    await r.putSetting('calendar_status', status({ at, pending: 12 }), null); expect(await calendarNeedsRetry(r, later)).toBe(true)
  })
  it('does not ask again before the last run could have ended', async () => {
    const r = repo(), at = 1_000_000
    await r.putSetting('calendar_status', status({ at, pending: 3, budget: 120_000 }), null)
    expect(await calendarNeedsRetry(r, at + 60_000)).toBe(false); expect(await calendarNeedsRetry(r, at + 141_000)).toBe(true)
  })
  it("waits an hour when Google's daily limit is reached, instead of trying every minute", async () => {
    const r = repo(), at = 1_000_000
    expect(isQuotaError('script error: Service invoked too many times for one day: calendar.')).toBe(true); expect(isQuotaError('timeout')).toBe(false)
    await r.putSetting('calendar_status', status({ at, ok: false, error: 'script error: Service invoked too many times for one day: calendar. Google limits' }), null)
    expect(await calendarNeedsRetry(r, at + 30 * 60_000)).toBe(false); expect(await calendarNeedsRetry(r, at + QUOTA_WAIT_MS)).toBe(true)
  })
  it('gives an unfinished update more time each try, up to a limit', () => {
    expect(budgetFor(0)).toBeLessThan(budgetFor(1)); expect(budgetFor(1)).toBeLessThan(budgetFor(2)); expect(budgetFor(20)).toBe(BUDGET_MAX_MS)
    expect(budgetFor(5, true)).toBe(MANUAL_MAX_MS)
  })
})
