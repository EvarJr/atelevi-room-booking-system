import { describe, expect, it } from 'vitest'
import { groupStays, type LooseStay } from '../src/bookings'
import { stayKey } from '@atelevi/domain/ledger'

const st = (src: LooseStay['src'], roomId: string, from: string, to: string, who: string, extra = ''): LooseStay => ({ src, roomId, from, to, who, text: who + (extra ? `\n${extra}` : '') })
const name = (id: string) => id
const run = (stays: LooseStay[], inquiries: Parameters<typeof groupStays>[1] = [], used: string[] = [], ledger = {}) => groupStays(stays, inquiries, new Set(used), name, ledger)

describe('matching bookings across sources', () => {
  it('counts the same booking once when sheet 1 and sheet 2 both list it', () => {
    expect(run([st('sheet', 'twin', '2026-12-20', '2026-12-22', 'Maria Santos', '2 PAX'), st('grid', 'twin', '2026-12-20', '2026-12-22', 'MARIA SANTOS', '2 PAX')])).toHaveLength(1)
  })
  it('still matches when the sheets disagree by a night or write the name shorter', () => {
    const r = run([st('sheet', 'twin', '2026-12-20', '2026-12-22', 'Maria Santos'), st('grid', 'twin', '2026-12-20', '2026-12-23', 'Maria')])
    expect(r).toHaveLength(1); expect(r[0].source).toBe('sheet'); expect(r[0].to).toBe('2026-12-22')
  })
  it('keeps two different guests, and the same guest on separate trips, apart', () => {
    expect(run([st('sheet', 'twin', '2026-12-20', '2026-12-22', 'Maria Santos'), st('sheet', 'family', '2026-12-20', '2026-12-22', 'Juan Dela Cruz')])).toHaveLength(2)
    expect(run([st('sheet', 'twin', '2026-03-10', '2026-03-12', 'Maria Santos'), st('sheet', 'twin', '2026-12-20', '2026-12-22', 'Maria Santos')])).toHaveLength(2)
  })
  it('does not list a stay that is a site inquiry, by reference, by name, or by the same dates', () => {
    const q = [{ ref: 'BQ-AB12', label: 'Ana Cruz BQ-AB12', spans: [{ roomId: 'twin', from: '2026-12-20', to: '2026-12-22' }] }]
    expect(run([st('sheet', 'family', '2026-12-20', '2026-12-22', 'x', 'BQ-AB12')], q)).toHaveLength(0)
    expect(run([st('sheet', 'twin', '2026-12-20', '2026-12-23', 'Ana Cruz')], q)).toHaveLength(0)
    expect(run([st('grid', 'twin', '2026-12-20', '2026-12-22', '')], q)).toHaveLength(0)
    expect(run([st('sheet', 'twin', '2026-12-25', '2026-12-27', 'Ana Cruz')], q)).toHaveLength(1) // a later trip is its own booking
  })
  it('keeps the key that already holds a price or payment', () => {
    const grid = stayKey('twin', '2026-12-20', '2026-12-23', 'Maria')
    const r = run([st('sheet', 'twin', '2026-12-20', '2026-12-22', 'Maria Santos'), st('grid', 'twin', '2026-12-20', '2026-12-23', 'Maria')], [], [grid], { [grid]: { cents: 900000, by: 'x', at: 1 } })
    expect(r[0].id).toBe(grid); expect(r[0].totalCents).toBe(900000)
  })
})
