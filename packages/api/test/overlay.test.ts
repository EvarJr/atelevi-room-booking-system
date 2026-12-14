import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, computeConflicts } from '../src'
import { applyOverlay, closedNightsFor, subtractRanges } from '../src/overlay'
import { applyGridEdit, performMove } from '../src/stayedit'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: ['twin', 'twin-b'].map((id) => ({ id, capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } })), seasons: [], kidRules: [], stayRules: [], promos: [], c: 0 } as unknown as Settings
const rooms = ['twin', 'twin-b'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
const NOW = Date.parse('2026-12-14T04:00:00Z'), TODAY = '2026-12-14'
let repo: MemoryRepository
const closed = async (room: string, from = '2026-12-14', to = '2027-01-31') => (await closedNightsFor(repo, from, to)).filter((n) => n.roomId === room).map((n) => `${n.checkIn}..${n.checkOut}`).sort()
const edit = (o: object) => applyGridEdit(repo, NOW, TODAY, { date: '2026-12-20', room: 'twin', lane: false, oldText: '', newText: '', rows: 1, ...o } as never, 'ana')
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  const stay = { roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25', note: 'BO LIM 2 PAX' }
  await repo.putSetting('sheet_stays', [stay], null as never); await repo.putSetting('sheet_status', { ok: true }, null as never)
  await repo.replaceSheetBlocks([stay]) // the guest-facing block the sheet sync makes
})

describe('guest availability follows the staff board', () => {
  it('range arithmetic', () => {
    expect(subtractRanges({ from: '2026-12-22', to: '2026-12-25' }, [{ from: '2026-12-23', to: '2026-12-24' }])).toEqual([{ from: '2026-12-22', to: '2026-12-23' }, { from: '2026-12-24', to: '2026-12-25' }])
    expect(applyOverlay([{ roomId: 'a', checkIn: '2026-12-22', checkOut: '2026-12-25' }], { at: 0, freed: [{ roomId: 'a', from: '2026-12-22', to: '2026-12-25' }], taken: [] }, '2026-12-01', '2027-01-01')).toEqual([])
  })
  it('nothing changes until staff change something on the board', async () => {
    await computeConflicts(repo, NOW, TODAY)
    expect(await closed('twin')).toEqual(['2026-12-22..2026-12-25'])
  })
  it('a stay staff clear on the board frees its room for guests; undoing takes the room again', async () => {
    await edit({ date: '2026-12-23', oldText: 'BO LIM 2 PAX', newText: '' })
    expect(await closed('twin')).toEqual([])
  })
  it('a stay typed on the board takes the room for guests', async () => {
    await edit({ date: '2026-12-18', newText: 'ANA CRUZ >2' })
    expect(await closed('twin')).toEqual(['2026-12-18..2026-12-20', '2026-12-22..2026-12-25'])
  })
  it('a moved stay frees the old room and takes the new one', async () => {
    const oid = 'sheet|twin|2026-12-22|2026-12-25|bo lim 2 pax'
    expect((await performMove(repo, NOW, TODAY, oid, 'twin-b', 'ana', null)).ok).toBe(true)
    expect(await closed('twin')).toEqual([]); expect(await closed('twin-b')).toEqual(['2026-12-22..2026-12-25'])
  })
  it('a shorter or longer stay changes the nights', async () => {
    await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: 'BO LIM 2 PAX >1' })
    expect(await closed('twin')).toEqual(['2026-12-22..2026-12-23'])
    await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: 'BO LIM 2 PAX >5' })
    expect(await closed('twin')).toEqual(['2026-12-22..2026-12-27'])
  })
  it('a freed night stays closed when another stay still holds it', async () => {
    const other = { roomId: 'twin', checkIn: '2026-12-23', checkOut: '2026-12-24', note: 'CY DEE' }
    await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25', note: 'BO LIM 2 PAX' }, other], null as never)
    await repo.replaceSheetBlocks([{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25' }])
    await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: '' })
    expect(await closed('twin')).toEqual(['2026-12-23..2026-12-24'])
  })
})
