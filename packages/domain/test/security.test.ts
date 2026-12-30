import { describe, expect, it } from 'vitest'
import { securityReport, securityStatus, type SecurityEvent } from '../src/security'

const NOW = Date.parse('2026-12-30T08:00:00Z')
const ev = (minAgo: number, kind: SecurityEvent['kind'], n: number, ip = '203.0.113.9', path = '/api/rooms'): SecurityEvent => ({ at: NOW - minAgo * 60_000, kind, n, ips: [{ ip, n }], paths: [{ path, n }] })

describe('security watch', () => {
  it('is quiet with a few refusals', () => expect(securityStatus([ev(5, 'rate-limited', 3), ev(50, 'probe', 2)], NOW).status).toBe('quiet'))
  it('is busy at a few dozen refusals in 15 minutes', () => expect(securityStatus([ev(3, 'rate-limited', 30), ev(8, 'bot-check', 15)], NOW).status).toBe('busy'))
  it('is under pressure at hundreds', () => expect(securityStatus([ev(2, 'rate-limited', 250), ev(9, 'probe', 100)], NOW).status).toBe('pressure'))
  it('treats an old burst as over', () => expect(securityStatus([ev(120, 'rate-limited', 900)], NOW).status).toBe('quiet'))
  it('treats repeated wrong staff passwords as busy', () => expect(securityStatus([ev(20, 'sign-in-failed', 12)], NOW)).toMatchObject({ status: 'busy', summary: expect.stringContaining('guessing') }))
  it('a staff member slipping on a job limit is not pressure', () => expect(securityStatus([ev(1, 'denied', 500)], NOW).status).toBe('quiet'))
  it('reports counts per kind, per hour and per day, and the busiest addresses', () => {
    const r = securityReport([ev(10, 'rate-limited', 40, '203.0.113.9'), ev(30, 'rate-limited', 10, '198.51.100.4'), ev(300, 'probe', 5, '203.0.113.9', '/api/x'), ev(60 * 24 * 3, 'bot-check', 7, '198.51.100.99')], NOW, 7)
    expect(r.kinds.find((k) => k.kind === 'rate-limited')).toMatchObject({ hour: 50, day: 50, period: 50 })
    expect(r.kinds.find((k) => k.kind === 'probe')).toMatchObject({ hour: 0, day: 5, period: 5 })
    expect(r.kinds.find((k) => k.kind === 'bot-check')).toMatchObject({ day: 0, period: 7 })
    expect(r.hours).toHaveLength(24); expect(r.days).toHaveLength(7); expect(r.days.reduce((n, d) => n + d.n, 0)).toBe(62)
    expect(r.topIps[0]).toMatchObject({ ip: '203.0.113.9', n: 45, kinds: ['rate-limited', 'probe'] })
    expect(r.topPaths[0]).toEqual({ path: '/api/rooms', n: 57 })
  })
})
