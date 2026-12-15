import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository } from '../src'
import { checkAvailability, guestClosed } from '../src/availability-check'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: ['twin', 'twin-b'].map((id) => ({ id, capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } })), seasons: [], kidRules: [], stayRules: [], promos: [] } as unknown as Settings
const rooms = ['twin', 'twin-b'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
const NOW = Date.parse('2026-12-14T04:00:00Z')
let repo: MemoryRepository
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  const stay = { roomId: 'twin', checkIn: '2026-12-15', checkOut: '2026-12-16', note: 'ANA' }
  await repo.putSetting('sheet_stays', [stay], null as never); await repo.replaceSheetBlocks([stay])
  await repo.putSetting('sheet', { url: 'https://script.google.com/macros/s/x/exec' }, null as never)
  await repo.putSetting('sheet_status', { at: NOW - 60000, ok: true, rows: 1, applied: 1, unmatched: [], bad: [], error: null, sheetRooms: [], missingInSheet: [], listsAllRooms: true, coverage: [] }, null as never)
})
describe('double-checking availability', () => {
  it('a stay on 12-15 closes that room for a search 14 to 17, and the checker says why', async () => {
    expect((await guestClosed(repo, '2026-12-14', '2026-12-17')).filter((n) => n.roomId === 'twin')).toHaveLength(1)
    const c = await checkAvailability(repo, '2026-12-14', '2026-12-17', NOW)
    const twin = c.rooms.find((r) => r.roomId === 'twin')!, other = c.rooms.find((r) => r.roomId === 'twin-b')!
    expect(twin.verdict).toBe('partly'); expect(twin.sheetStays[0].note).toBe('ANA'); expect(other.verdict).toBe('free')
    expect(c.health[0]).toMatchObject({ level: 'ok' })
  })
  it('warns when the sheet is not being read (master switch), a read failed, or rooms do not match', async () => {
    await repo.putSetting('master', { on: true, since: NOW, by: 'x' }, null as never)
    expect((await checkAvailability(repo, '2026-12-14', '2026-12-17', NOW)).health[0].text).toContain('NOT read')
    await repo.putSetting('master', { on: false }, null as never)
    await repo.putSetting('sheet_status', { at: NOW - 3600000, ok: false, error: 'Google answered 500', unmatched: ['ROOM 9'], bad: [], missingInSheet: [], coverage: [] }, null as never)
    const t = (await checkAvailability(repo, '2026-12-14', '2026-12-17', NOW)).health.map((h) => h.text).join(' | ')
    expect(t).toContain('failed'); expect(t).toContain('ROOM 9')
  })
  it('warns loudly when the sheet is read with the last coloured row as the leaving day', async () => {
    await repo.putSetting('sheet', { url: 'https://script.google.com/macros/s/x/exec', checkout: 'leave' }, null as never)
    const h = (await checkAvailability(repo, '2026-12-14', '2026-12-17', NOW)).health[0]
    expect(h.level).toBe('bad'); expect(h.text).toContain('one night too short')
  })
  it('a board edit that freed the nights is named as the reason', async () => {
    await repo.putSetting('board_overlay', { at: NOW, freed: [{ roomId: 'twin', from: '2026-12-15', to: '2026-12-16' }], taken: [] }, null as never)
    const c = await checkAvailability(repo, '2026-12-14', '2026-12-17', NOW)
    expect(c.rooms.find((r) => r.roomId === 'twin')!.verdict).toBe('free')
    expect(c.health.some((h) => h.text.includes('Board edits freed'))).toBe(true)
  })
})
