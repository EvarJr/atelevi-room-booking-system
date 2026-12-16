import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryRepository } from '../src'
import { plannerAdd, plannerEdit, plannerRemove, undoBoardEdit } from '../src/stayedit'
import { plannerView } from '../src/planner'
import { collectEvents } from '../src/calendar'
import { boardPayload } from '../src/board'
import { stayKey } from '@atelevi/domain/ledger'
import type { Settings } from '@atelevi/domain/types'

const settings = { version: 3, rooms: ['twin', 'twin-b', 'tiny'].map((id) => ({ id, capacity: 2, maxExtra: 1, extraFee: 300, rates: { 1: 1500, 2: 1800 } })), seasons: [], kidRules: [], stayRules: [], promos: [], c: 0 } as unknown as Settings
const rooms = ['twin', 'twin-b', 'tiny'].map((id) => ({ id, name: id, floorNote: null, description: null, capacity: 2, maxExtra: 1 }))
const NOW = Date.parse('2026-12-14T04:00:00Z'), TODAY = '2026-12-14'
let repo: MemoryRepository
const view = async () => (await plannerView(repo, TODAY)).stays
const find = async (w: string) => (await view()).find((s) => s.who.startsWith(w))!
beforeEach(async () => {
  repo = new MemoryRepository({ version: 3, settings }, rooms)
  await repo.putSetting('sheet_stays', [{ roomId: 'twin', checkIn: '2026-12-22', checkOut: '2026-12-25', note: 'BO LIM 2 PAX' }], null as never)
  await repo.putSetting('sheet_status', { ok: true }, null as never)
  await repo.putSetting('grid_status', { ok: true }, null as never)
  await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-16', checkOut: '2026-12-19', name: 'CY DEE', pax: 2 }], null as never)
})

describe('the planner', () => {
  it('lists each booking once, with the rooms', async () => {
    const v = await plannerView(repo, TODAY)
    expect(v.rooms.map((r) => r.id)).toEqual(['twin', 'twin-b', 'tiny']); expect(v.floor).toBe('2026-12-01')
    expect(v.stays.map((s) => s.who)).toEqual(expect.arrayContaining(['CY DEE', 'BO LIM 2 PAX']))
  })
  it('moves a stay to a free room and back, leaving the sheet alone', async () => {
    const s = await find('BO LIM'), r = await plannerEdit(repo, NOW, TODAY, s.id, { roomId: 'tiny' }, 'ana', null) as any
    expect(r.ok).toBe(true); expect(r.before.roomId).toBe('twin')
    expect((await find('BO LIM')).roomId).toBe('tiny')
    expect((await repo.setting<any[]>('sheet_stays', []))[0].roomId).toBe('twin')
    const back = await plannerEdit(repo, NOW, TODAY, r.id, { roomId: 'twin' }, 'ana', null) as any
    expect(back.ok).toBe(true); expect((await find('BO LIM')).roomId).toBe('twin')
    expect(await repo.setting<any[]>('stay_moves', [])).toHaveLength(0)
  })
  it('changes the dates, and putting them back drops the overlay', async () => {
    const s = await find('BO LIM')
    expect((await plannerEdit(repo, NOW, TODAY, s.id, { from: '2026-12-21', to: '2026-12-26' }, 'ana', null) as any).ok).toBe(true)
    expect(await find('BO LIM')).toMatchObject({ from: '2026-12-21', to: '2026-12-26' })
    const t = await find('BO LIM')
    await plannerEdit(repo, NOW, TODAY, t.id, { from: '2026-12-22', to: '2026-12-25' }, 'ana', null)
    expect(await find('BO LIM')).toMatchObject({ from: '2026-12-22', to: '2026-12-25' })
    expect(await repo.setting<any[]>('board_edits', [])).toHaveLength(0)
  })
  it('refuses a clash, a backwards stay and a finished stay', async () => {
    const s = await find('CY DEE'), c = await plannerEdit(repo, NOW, TODAY, s.id, { roomId: 'twin', from: '2026-12-23', to: '2026-12-24' }, 'ana', null) as any
    expect(c.status).toBe(409); expect(c.message).toMatch(/BO LIM/)
    expect(((await plannerEdit(repo, NOW, TODAY, s.id, { to: '2026-12-15' }, 'ana', null)) as any).status).toBe(400)
    await repo.putSetting('grid_stays', [{ roomId: 'twin-b', checkIn: '2026-12-03', checkOut: '2026-12-06', name: 'OLD', pax: 2 }], null as never)
    const o = await find('OLD'); expect(((await plannerEdit(repo, NOW, TODAY, o.id, { roomId: 'tiny' }, 'ana', null)) as any).status).toBe(409)
  })
  it('adds a booking by its nights with a price, moves it, and removes it', async () => {
    const a = await plannerAdd(repo, NOW, TODAY, { roomId: 'tiny', from: '2026-12-20', to: '2026-12-22', text: 'EVE 2 PAX', cents: 350000 }, 'ana', null) as any
    expect(a.ok).toBe(true)
    expect((await plannerAdd(repo, NOW, TODAY, { roomId: 'tiny', from: '2026-12-21', to: '2026-12-23', text: 'X', cents: null }, 'ana', null) as any).status).toBe(409)
    const key = stayKey('tiny', '2026-12-20', '2026-12-22', 'EVE 2 PAX')
    expect(Object.keys(await repo.setting('ledger', {}))).toContain(key)
    const m = await plannerEdit(repo, NOW, TODAY, a.id, { from: '2026-12-21', to: '2026-12-24' }, 'ana', null) as any
    expect(m.ok).toBe(true)
    expect(Object.keys(await repo.setting('ledger', {}))).toContain(stayKey('tiny', '2026-12-21', '2026-12-24', 'EVE 2 PAX'))
    expect(Object.keys(await repo.setting('ledger', {}))).not.toContain(key)
    const r = await plannerRemove(repo, NOW, TODAY, m.id, 'ana', null) as any
    expect(r.ok).toBe(true); expect((await view()).some((s) => s.who.startsWith('EVE'))).toBe(false)
  })
  it('removing a listed stay hides it, and undo brings it back', async () => {
    const s = await find('CY DEE'), r = await plannerRemove(repo, NOW, TODAY, s.id, 'ana', null) as any
    expect(r.ok).toBe(true); expect((await view()).some((x) => x.who.startsWith('CY'))).toBe(false)
    expect((await undoBoardEdit(repo, NOW, TODAY, r.editId, 'ana', null)).ok).toBe(true)
    expect((await view()).some((x) => x.who.startsWith('CY'))).toBe(true)
  })
})

describe('the last few days can still be changed', () => {
  const grid = (name: string, from: string, to: string, room = 'twin-b') => repo.putSetting('grid_stays', [{ roomId: room, checkIn: from, checkOut: to, name, pax: 2 }], null as never)
  it('changes a stay that ended in the last 7 days, and refuses one that ended earlier', async () => {
    await grid('RECENT', '2026-12-09', '2026-12-12') // ended 2 days ago
    const r = await find('RECENT'); expect(r.finished).toBe(true); expect(r.readOnly).toBe(false)
    expect(((await plannerEdit(repo, NOW, TODAY, r.id, { roomId: 'tiny' }, 'ana', null)) as any).ok).toBe(true)
    expect((await find('RECENT')).roomId).toBe('tiny')
    const moved = await find('RECENT')
    expect(((await plannerEdit(repo, NOW, TODAY, moved.id, { from: '2026-12-08', to: '2026-12-12' }, 'ana', null)) as any).ok).toBe(true)
    expect(await find('RECENT')).toMatchObject({ from: '2026-12-08', to: '2026-12-12' })
    await grid('ANCIENT', '2026-12-03', '2026-12-06') // ended 8 days ago
    const o = await find('ANCIENT'); expect(o.readOnly).toBe(true)
    expect(((await plannerEdit(repo, NOW, TODAY, o.id, { roomId: 'tiny' }, 'ana', null)) as any).status).toBe(409)
    expect(((await plannerRemove(repo, NOW, TODAY, o.id, 'ana', null)) as any).status).toBe(409)
    expect(((await plannerAdd(repo, NOW, TODAY, { roomId: 'tiny', from: '2026-12-05', to: '2026-12-08', text: 'LATE', cents: null }, 'ana', null)) as any).status).toBe(400)
    expect(((await plannerAdd(repo, NOW, TODAY, { roomId: 'twin', from: '2026-12-10', to: '2026-12-12', text: 'LATE', cents: null }, 'ana', null)) as any).ok).toBe(true)
  })
  it('a change stays when the sheets send the same information again', async () => {
    await grid('RECENT', '2026-12-09', '2026-12-12')
    const r = await find('RECENT')
    await plannerEdit(repo, NOW, TODAY, r.id, { roomId: 'tiny', to: '2026-12-13' }, 'ana', null)
    // the sheet is read again, and again: it still says twin-b, 12-12
    for (let i = 0; i < 3; i++) await grid('RECENT', '2026-12-09', '2026-12-12')
    expect(await find('RECENT')).toMatchObject({ roomId: 'tiny', to: '2026-12-13' })
    expect((await repo.setting<any[]>('grid_stays', []))[0]).toMatchObject({ roomId: 'twin-b', checkOut: '2026-12-12' }) // the sheet itself is never edited
  })
  it('the change reaches the Google Calendar and the staff board', async () => {
    await grid('RECENT', '2026-12-09', '2026-12-12')
    const r = await find('RECENT')
    await plannerEdit(repo, NOW, TODAY, r.id, { roomId: 'tiny', to: '2026-12-13' }, 'ana', null)
    const ev = (await collectEvents(repo, TODAY)).events.find((e) => e.title.startsWith('RECENT'))
    expect(ev).toMatchObject({ roomId: 'tiny', from: '2026-12-09', to: '2026-12-13' })
    const b = (await boardPayload(repo, TODAY)).stays.find((x) => x.who.startsWith('RECENT'))
    expect(b).toMatchObject({ roomId: 'tiny', to: '2026-12-13' })
  })
  it('a finished stay that only the board remembers can be changed too, and the change sticks', async () => {
    await grid('RECENT', '2026-12-09', '2026-12-12')
    await boardPayload(repo, TODAY) // the board remembers it
    await repo.putSetting('grid_stays', [], null as never) // its source stops listing it
    const r = await find('RECENT'); expect(r).toBeTruthy()
    expect(((await plannerEdit(repo, NOW, TODAY, r.id, { roomId: 'tiny' }, 'ana', null)) as any).ok).toBe(true)
    expect(await find('RECENT')).toMatchObject({ roomId: 'tiny' })
    const ev = (await collectEvents(repo, TODAY)).events.find((e) => e.title.startsWith('RECENT'))
    expect(ev).toMatchObject({ roomId: 'tiny' })
    expect((await boardPayload(repo, TODAY)).stays.find((x) => x.who.startsWith('RECENT'))).toMatchObject({ roomId: 'tiny' })
  })
  it('reaches back into last month at the start of a month', async () => {
    const T = '2026-12-03', N = Date.parse('2026-12-03T04:00:00Z')
    await grid('NOVEMBER', '2026-11-27', '2026-11-30')
    const v = await plannerView(repo, T), s = v.stays.find((x) => x.who.startsWith('NOVEMBER'))!
    expect(v.floor).toBe('2026-11-01'); expect(s.readOnly).toBe(false)
    expect(((await plannerEdit(repo, N, T, s.id, { roomId: 'tiny' }, 'ana', null)) as any).ok).toBe(true)
  })
})
