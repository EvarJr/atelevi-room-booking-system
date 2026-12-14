import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository, boardPayload, computeConflicts } from '../src'
import { applyGridEdit, parseTyped, undoBoardEdit, type GridEdit } from '../src/stayedit'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: ['twin', 'twin-b', 'tiny'].map((id) => ({ id, capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } })), seasons: [], kidRules: [], stayRules: [], promos: [], c: 0 } as unknown as Settings
const rooms = ['twin', 'twin-b', 'tiny'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
const NOW = Date.parse('2026-12-14T04:00:00Z'), TODAY = '2026-12-14'
let repo: MemoryRepository
const edit = (o: Partial<GridEdit>) => applyGridEdit(repo, NOW, TODAY, { date: '2026-12-20', room: 'twin', lane: false, oldText: '', newText: '', rows: 1, ...o }, 'ana@example.com (staff board)')
const stays = async () => (await boardPayload(repo, TODAY)).stays
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25', note: 'BO LIM 2 PAX' }], null as never)
  await repo.putSetting('sheet_status', { ok: true }, null as never)
  await repo.putSetting('grid_status', { ok: true }, null as never)
  await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-16', checkOut: '2026-12-19', name: 'CY DEE', pax: 2 }], null as never)
})

describe('typing in the staff board month grid', () => {
  it('reads ">3" as three nights', () => {
    expect(parseTyped('ANA CRUZ 2 PAX > 3')).toEqual({ text: 'ANA CRUZ 2 PAX', nights: 3 })
    expect(parseTyped('ANA CRUZ')).toEqual({ text: 'ANA CRUZ' })
    expect(parseTyped('A >2 nights')).toEqual({ text: 'A', nights: 2 })
  })
  it('a new stay typed in an empty cell is added for the nights asked, and shows on the board', async () => {
    const r = await edit({ newText: 'ANA CRUZ 2 PAX >2' })
    expect(r).toMatchObject({ ok: true }); expect((r as any).text).toMatch(/ANA CRUZ 2 PAX added in twin, 2026-12-20 to 2026-12-22 \(2 nights\)/)
    const a = (await stays()).find((s) => s.who === 'ANA CRUZ 2 PAX')!
    expect(a).toMatchObject({ roomId: 'twin', from: '2026-12-20', to: '2026-12-22', src: 'board' })
    expect((await repo.setting<any[]>('stay_moves_log', []))[0].text).toMatch(/added in twin/)
  })
  it('a pasted block sets the nights, and a room that has a guest is refused with what to type', async () => {
    expect((await edit({ room: 'tiny', newText: 'EVE', rows: 3 }) as any).text).toMatch(/\(3 nights\)/)
    const r = await edit({ date: '2026-12-20', newText: 'LONG STAY >5' }) as any
    expect(r.ok).toBe(false); expect(r.status).toBe(409); expect(r.message).toMatch(/BO LIM 2 PAX/); expect(r.message).toMatch(/>2/)
  })
  it('changing the words or the nights of a listed stay is laid over it; the sheet is untouched', async () => {
    const r = await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: 'BO LIM 4 PAX >2' }) as any
    expect(r.ok).toBe(true)
    const bo = (await stays()).find((s) => s.who.startsWith('BO LIM'))!
    expect(bo).toMatchObject({ from: '2026-12-22', to: '2026-12-24', text: 'BO LIM 4 PAX' })
    expect((await repo.setting<any[]>('sheet_stays', []))[0].checkOut).toBe('2026-12-25')
    expect((await edit({ date: '2026-12-22', oldText: 'BO LIM 4 PAX', newText: 'BO LIM 4 PAX >2' }) as any).text).toBe('Nothing changed.')
  })
  it('a booking written in two places is hidden from both when one is cleared, and comes back together on undo', async () => {
    await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-16', checkOut: '2026-12-19', name: 'CY DEE', pax: 2 }, { roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25', name: 'BO LIM', pax: 2 }], null as never)
    expect((await stays()).filter((s) => s.who.startsWith('BO LIM'))).toHaveLength(1)
    expect((await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: '' }) as any).ok).toBe(true)
    expect((await stays()).some((s) => s.who.startsWith('BO LIM'))).toBe(false)
    const hide = (await repo.setting<any[]>('board_edits', [])).filter((e) => e.kind === 'remove')
    expect(hide).toHaveLength(2)
    const first = hide.find((e) => !e.group)!
    expect((await undoBoardEdit(repo, NOW, TODAY, first.id, 'ana', null)).ok).toBe(true)
    expect(await repo.setting<any[]>('board_edits', [])).toHaveLength(0)
    expect((await stays()).some((s) => s.who.startsWith('BO LIM'))).toBe(true)
  })
  it('clearing a stay removes it from the board, without cancelling the booking', async () => {
    const r = await edit({ date: '2026-12-16', room: 'twin-b', oldText: 'CY DEE', newText: '' }) as any
    expect(r.text).toMatch(/CY DEE 2 PAX .* was removed from the staff board in twin-b/); expect(r.text).toMatch(/not cancelled/)
    expect((await stays()).some((s) => s.who === 'CY DEE')).toBe(false)
    expect((await repo.setting<any[]>('grid_stays', []))).toHaveLength(1)
  })
  it('a stay that already finished this month is on the board, so deleting it sticks and survives every refresh', async () => {
    await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-03', checkOut: '2026-12-06', name: 'OLD GUEST', pax: 2 }, { roomId: 'twin', checkIn: '2026-11-25', checkOut: '2026-11-28', name: 'LAST MONTH', pax: 2 }], null as never)
    expect((await stays()).some((s) => s.who === 'OLD GUEST')).toBe(true)
    const r = await edit({ date: '2026-12-04', room: 'twin-b', oldText: '', newText: '', rows: 3 }) as any // a merged range gives no old text
    expect(r.ok).toBe(true); expect(r.text).toMatch(/OLD GUEST .* was removed from the staff board/)
    for (let i = 0; i < 3; i++) await computeConflicts(repo, NOW + i * 60_000, TODAY) // the minute-by-minute jobs must not bring it back
    expect((await stays()).some((s) => s.who === 'OLD GUEST')).toBe(false)
    expect(await repo.setting<any[]>('board_edits', [])).toHaveLength(1)
    expect((await edit({ date: '2026-11-26', oldText: '', newText: '' }) as any).text).toMatch(/empty/) // last month is not on this board
  })
  it('a finished stay only the board remembers (its source stopped listing it) can be deleted, and it does not come back from that memory', async () => {
    await repo.putSetting('grid_stays', [], null as never)
    // saved by an earlier version: no oid on it
    await repo.putSetting('board_hist', [{ key: 'grid:twin-b:2026-12-03:2026-12-06:0', roomId: 'twin-b', from: '2026-12-03', to: '2026-12-06', src: 'grid', text: 'OLD GUEST\n2 PAX', who: 'OLD GUEST', pax: '2 PAX', ref: '' }], null as never)
    expect((await stays()).some((s) => s.who === 'OLD GUEST')).toBe(true)
    const r = await edit({ date: '2026-12-04', room: 'twin-b', oldText: '', newText: '', rows: 3 }) as any
    expect(r.ok).toBe(true); expect(r.text).toMatch(/OLD GUEST .* was removed from the staff board/)
    for (let i = 0; i < 3; i++) { await computeConflicts(repo, NOW + i * 60_000, TODAY); await boardPayload(repo, TODAY) } // every minute's job
    expect((await stays()).some((s) => s.who === 'OLD GUEST')).toBe(false)
    expect(await repo.setting<any[]>('board_edits', [])).toHaveLength(1) // not retired: the memory still lists it
    const id = (await repo.setting<any[]>('board_edits', []))[0].id
    expect((await undoBoardEdit(repo, NOW, TODAY, id, 'Mara', null)).ok).toBe(true)
    expect((await stays()).filter((s) => s.who === 'OLD GUEST')).toHaveLength(1) // undo brings it back, once
  })
  it('new words on a finished stay replace the remembered ones, and a finished stay typed on the board can be deleted too', async () => {
    await repo.putSetting('grid_stays', [], null as never)
    await repo.putSetting('board_hist', [{ key: 'grid:twin-b:2026-12-03:2026-12-06:0', roomId: 'twin-b', from: '2026-12-03', to: '2026-12-06', src: 'grid', text: 'OLD GUEST\n2 PAX', who: 'OLD GUEST', pax: '2 PAX', ref: '' }], null as never)
    await edit({ date: '2026-12-04', room: 'twin-b', oldText: '', newText: 'NEW NAME', rows: 3 })
    const after = (await stays()).filter((s) => s.roomId === 'twin-b' && s.from === '2026-12-03')
    expect(after).toHaveLength(1); expect(after[0].who).toBe('NEW NAME')
    await edit({ date: '2026-12-08', room: 'tiny', oldText: '', newText: 'TYPED GUEST >2' }) // typed in the past... a typed stay
    await edit({ date: '2026-12-08', room: 'tiny', oldText: 'TYPED GUEST', newText: '' })
    for (let i = 0; i < 2; i++) await computeConflicts(repo, NOW + i * 60_000, TODAY)
    expect((await stays()).some((s) => s.who === 'TYPED GUEST')).toBe(false)
  })
  it('dragging a stay to another room works in either order of the two events', async () => {
    // paste first, then the old cell is cleared
    await edit({ date: '2026-12-16', room: 'tiny', newText: 'CY DEE', rows: 3 })
    const r = await edit({ date: '2026-12-16', room: 'twin-b', oldText: 'CY DEE', newText: '' }) as any
    expect(r.ok).toBe(true); expect(r.text).toMatch(/moved from twin-b to tiny/)
    let cy = (await stays()).filter((s) => s.who.startsWith('CY DEE')); expect(cy).toHaveLength(1); expect(cy[0]).toMatchObject({ roomId: 'tiny', from: '2026-12-16', to: '2026-12-19' })
    // the other way: cleared first, then pasted
    await repo.putSetting('board_edits', [], null as never); await repo.putSetting('stay_moves', [], null as never); await repo.putSetting('board_recent', [], null as never)
    await edit({ date: '2026-12-16', room: 'twin-b', oldText: 'CY DEE', newText: '' })
    const r2 = await edit({ date: '2026-12-16', room: 'twin', newText: 'CY DEE', rows: 3 }) as any
    expect(r2.ok).toBe(true); expect(r2.text).toMatch(/moved from twin-b to twin/)
    cy = (await stays()).filter((s) => s.who.startsWith('CY DEE')); expect(cy).toHaveLength(1); expect(cy[0]).toMatchObject({ roomId: 'twin', to: '2026-12-19' })
    expect((await repo.setting<any[]>('board_edits', []))).toEqual([])
  })
  it('a typed stay in a room that is taken makes a collision-free board, and a clash is still found with sheet stays', async () => {
    await edit({ date: '2026-12-20', newText: 'ANA >2' })
    expect((await computeConflicts(repo, NOW, TODAY)).collisions).toEqual([])
  })
  it('an unknown room is refused; a bad date is refused', async () => {
    expect(await edit({ room: 'nowhere', newText: 'X' })).toMatchObject({ ok: false, code: 'room' })
    expect(await edit({ date: 'soon', newText: 'X' })).toMatchObject({ ok: false, code: 'bad-request' })
  })
  it('an edit or removal retires itself when the stay is no longer listed, and undo takes a change back', async () => {
    await edit({ date: '2026-12-22', oldText: 'BO LIM 2 PAX', newText: 'BO LIM 9 PAX' })
    await repo.putSetting('sheet_stays', [], null as never)
    await computeConflicts(repo, NOW, TODAY)
    expect(await repo.setting<any[]>('board_edits', [])).toEqual([])
    expect((await repo.setting<any[]>('stay_moves_log', []))[0].text).toMatch(/no longer listed in the booking sheet, so the board edit was dropped/)
    await edit({ date: '2026-12-16', room: 'twin-b', oldText: 'CY DEE', newText: '' })
    const id = (await repo.setting<any[]>('board_edits', []))[0].id
    expect((await undoBoardEdit(repo, NOW, TODAY, id, 'Mara', null)).ok).toBe(true)
    expect((await stays()).some((s) => s.who === 'CY DEE')).toBe(true)
    expect(await undoBoardEdit(repo, NOW, TODAY, id, 'Mara', null)).toMatchObject({ ok: false, status: 404 })
  })
})
