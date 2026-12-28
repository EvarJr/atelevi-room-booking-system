import { describe, expect, it } from 'vitest'
import { allowed, AREAS, can, DEFAULT_GRANTS, differences, grantsOf, JOBS, needFor, readRoleSettings } from '../src/roles'

describe('roles', () => {
  it('lets owners do everything and treats an admin with no job as Front desk', () => {
    const o = grantsOf('super', null)
    expect(AREAS.every((a) => can(o, a, 'edit'))).toBe(true)
    expect(grantsOf('admin', null)).toEqual(DEFAULT_GRANTS.front)
    expect(grantsOf('admin', 'nonsense' as never)).toEqual(DEFAULT_GRANTS.front)
  })
  it('keeps the auditor read-only and the front desk away from the money books', () => {
    expect(AREAS.some((a) => DEFAULT_GRANTS.auditor[a] === 'edit')).toBe(false)
    const f = DEFAULT_GRANTS.front
    for (const a of ['dashboard', 'reports', 'balances', 'expenses', 'cashier', 'verify', 'export'] as const) expect(can(f, a)).toBe(false)
  })
  it('never lets the person who records money be a cashier who verifies it', () => expect(DEFAULT_GRANTS.cashier.verify).toBe('none'))
  it('closes anything nobody listed to owners only', () => {
    expect(needFor('GET', '/api/admin/people')).toBe('owner')
    expect(needFor('PUT', '/api/admin/prices/publish')).toBe('owner')
    expect(needFor('POST', '/api/staff/brand-new-thing')).toBe('owner')
    expect(needFor('DELETE', '/api/staff/inquiries/0b9f6c9e-0000-4000-8000-000000000000/payments/pay-abcd1234')).toBe('owner')
    expect(allowed(DEFAULT_GRANTS.manager, false, 'PUT', '/api/admin/capital')).toBe(false)
    expect(allowed(DEFAULT_GRANTS.manager, true, 'PUT', '/api/admin/capital')).toBe(true)
  })
  it('saves only the differences and ignores odd saved values', () => {
    const next = Object.fromEntries(JOBS.map((j) => [j, { ...DEFAULT_GRANTS[j] }])) as never as Record<(typeof JOBS)[number], typeof DEFAULT_GRANTS.front>
    expect(differences(next)).toEqual({})
    next.front = { ...next.front, balances: 'view', dashboard: 'edit' }
    expect(differences(next)).toEqual({ front: { balances: 'view', dashboard: 'view' } })
    expect(readRoleSettings({ front: { balances: 'lots', stock: 'view' }, janitor: { stock: 'edit' }, manager: 7 })).toEqual({ front: { stock: 'view' } })
    expect(readRoleSettings(null)).toEqual({})
  })

  it('a customer representative answers guests but cannot touch money, the planner or the owners\' settings', () => {
    const g = DEFAULT_GRANTS.csr
    expect(g.inquiries).toBe('edit'); expect(g.calendar).toBe('view'); expect(g.planner).toBe('view')
    for (const a of ['payments', 'cashier', 'balances', 'expenses', 'reports', 'dashboard', 'export', 'log'] as const) expect(g[a]).toBe('none')
    expect(JOBS).toContain('csr')
  })
})
