import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, boardPayload, computeConflicts } from '../src'
import { moveId, type StayMove } from '../src/moves'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: [{ id: 'twin', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }, { id: 'twin-b', capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } }, { id: 'tiny', capacity: 1, maxExtra: 0, extraFee: 0, rates: { 1: 900 } }], seasons: [], kidRules: [], stayRules: [], promos: [], c: 0 } as unknown as Settings
const rooms = ['twin', 'twin-b', 'tiny'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: id === 'tiny' ? 1 : 2, maxExtra: id === 'tiny' ? 0 : 1 }))
const NOW = Date.parse('2026-12-14T04:00:00Z'), TODAY = '2026-12-14'
let repo: MemoryRepository
const bo = { roomId: 'twin', checkIn: '2026-12-20', checkOut: '2026-12-23', note: 'BO LIM 2 PAX' }
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  await repo.putSetting('sheet_stays', [bo], null as never)
  await repo.putSetting('sheet_status', { ok: true }, null as never)
  await repo.putSetting('grid_status', { ok: true }, null as never)
  await repo.putSetting('grid_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-24', name: 'CY DEE', pax: 2 }], null as never)
})
const move = (): StayMove => ({ id: moveId('grid', 'twin', '2026-12-22', '2026-12-24', 'CY DEE'), src: 'grid', roomId: 'twin', from: '2026-12-22', to: '2026-12-24', ident: 'CY DEE', label: 'CY DEE 2 PAX', toRoom: 'twin-b', at: NOW, by: 'Ana' })

describe('moving a stay to another room', () => {
  it('a collision lists the rooms free for the whole stay, skipping a room too small', async () => {
    const c = (await computeConflicts(repo, NOW, TODAY)).collisions
    expect(c).toHaveLength(1)
    const cy = [c[0].a, c[0].b].find((s) => s.label.startsWith('CY'))!
    expect(cy.options!.map((o) => o.id)).toEqual(['twin-b']) // "tiny" takes one guest only
    expect(cy.id).toBe(move().id)
  })
  it('a move puts the stay in the new room on the board and clears the collision', async () => {
    await repo.putSetting('stay_moves', [move()], null as never)
    expect((await computeConflicts(repo, NOW, TODAY)).collisions).toEqual([])
    const p = await boardPayload(repo, TODAY)
    const cy = p.stays.find((s) => s.who === 'CY DEE')!
    expect(cy.roomId).toBe('twin-b'); expect(cy.text).toContain('↪ moved from twin'); expect(cy.notes).toEqual([])
  })
  it('keeps the move while the sheet still says the old room', async () => {
    await repo.putSetting('stay_moves', [move()], null as never)
    await computeConflicts(repo, NOW, TODAY)
    expect(await repo.setting('stay_moves', [])).toHaveLength(1)
  })
  it('finishes the move when the sheet itself now shows the new room, and says so in the log', async () => {
    await repo.putSetting('stay_moves', [move()], null as never)
    await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-22', checkOut: '2026-12-24', name: 'CY DEE', pax: 2 }], null as never)
    await computeConflicts(repo, NOW, TODAY)
    expect(await repo.setting('stay_moves', [])).toEqual([])
    const log = await repo.setting<any[]>('stay_moves_log', [])
    expect(log[0].text).toMatch(/now shows it in twin-b, so the move is finished/)
    const p = await boardPayload(repo, TODAY)
    expect(p.stays.find((s) => s.who === 'CY DEE')!.text).not.toContain('moved')
  })
  it('drops the move when the stay is no longer listed, but not while the sheet is unreadable', async () => {
    await repo.putSetting('stay_moves', [move()], null as never)
    await repo.putSetting('grid_status', { ok: false }, null as never)
    await computeConflicts(repo, NOW, TODAY)
    expect(await repo.setting('stay_moves', [])).toHaveLength(1)
    await repo.putSetting('grid_status', { ok: true }, null as never)
    await repo.putSetting('grid_stays', [], null as never)
    await computeConflicts(repo, NOW, TODAY)
    expect(await repo.setting('stay_moves', [])).toEqual([])
    expect((await repo.setting<any[]>('stay_moves_log', []))[0].text).toMatch(/no longer listed in the second sheet/)
  })
})

describe('rooms in the order staff arranged them', () => {
  it('the board lists rooms in the saved Rooms order, copies included; unsaved rooms follow', async () => {
    await repo.putSetting('room_content', [{ id: 'tiny', name: 'Tiny' }, { id: 'twin-b', name: 'Twin B' }], null as never)
    const p = await boardPayload(repo, TODAY)
    expect(p.rooms.map((r) => r.id)).toEqual(['tiny', 'twin-b', 'twin'])
  })
})
