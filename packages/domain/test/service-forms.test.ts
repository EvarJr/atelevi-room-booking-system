import { describe, expect, it } from 'vitest'
import { buildActivityForm, buildTransferForm } from '../../../apps/web/src/lib/serviceForms'
import type { ExtraLine } from '../src/services'

const base = { serviceId: 'transfer', optionId: 'roundtrip', kind: 'transfer', service: 'Transfer', option: 'Round trip', includes: [] as string[], basis: 'unit', unitLabel: 'van', price: 2800, qty: 1, amount: 2800 } as const
const rt: ExtraLine = { ...base, leg: 'both', airport: 'Kalibo Airport', flight: 'Z2 100', date: '2027-01-13', time: '09:00', airport2: 'Kalibo Airport', flight2: 'Z2 101', date2: '2027-01-15', time2: '18:45', adults: 2, kids45: 1, kids3: 0, foreignIds: 1 }
const act: ExtraLine = { serviceId: 'act', optionId: 'hop', kind: 'activity', service: 'Activities', option: 'Island hopping', includes: [], basis: 'person', unitLabel: '', price: 800, qty: 3, amount: 2400, date: '2027-01-14', time: '08:00', persons: 3 }
const src = { checkIn: '2027-01-13', adults: 2, kids: [4, 1], contact: { name: 'Maria Santos', phone: '0917 123 4567', email: 'maria@example.com' }, lines: [rt, act] }

describe('the transfer and activity forms', () => {
  it('fills the roundtrip transfer form in the hotel layout', () => {
    expect(buildTransferForm(src, rt, 'Atelevi Guest House')).toBe(`Please fill up this form for ROUNDTRIP TRANSFER
Arrival:
Lead Guest: Maria Santos
Cp #: 0917 123 4567
Email: maria@example.com
Hotel: Atelevi Guest House
Flight #: Z2 100
Airport: Kalibo Airport
Arrival date/time: Jan 13, 2027 9:00 AM
Adults: 2
No of Foreign ID: holder: 1
Kids(4-5years old): 1
Kids below 3: 0

Departure: (Return Flight)
Airport: Kalibo Airport
Flight #: Z2 101
Departure Date/Time: Jan 15, 2027 6:45 PM
Hotel name: Atelevi Guest House

ACTIVITY DETAILS:

Day2(Activity/date): Island hopping 8:00 AM, Jan 14, 2027`)
  })
  it('an arrival-only or departure-only transfer has just its part', () => {
    const a = buildTransferForm({ ...src, lines: [] }, { ...rt, leg: 'arrival' }, 'H'); expect(a).toContain('ARRIVAL TRANSFER'); expect(a).not.toContain('Departure:')
    const d = buildTransferForm({ ...src, lines: [] }, { ...rt, leg: 'departure' }, 'H'); expect(d).toContain('DEPARTURE TRANSFER'); expect(d).toContain('Departure Date/Time: Jan 13, 2027 9:00 AM'); expect(d).not.toContain('Arrival:')
  })
  it('kids default from the booking when the guest left them out', () => {
    const t = buildTransferForm({ ...src, lines: [] }, { ...rt, adults: undefined, kids45: undefined, kids3: undefined }, 'H')
    expect(t).toContain('Adults: 2'); expect(t).toContain('Kids(4-5years old): 1'); expect(t).toContain('Kids below 3: 1')
  })
  it('fills the activity form, and leaves blanks for what the guest did not give', () => {
    expect(buildActivityForm(src, act, 'Atelevi Guest House')).toBe(`Please fill up for ACTIVITY

Name: Maria Santos
Cp#: 0917 123 4567
Email: maria@example.com
Hotel: Atelevi Guest House
Activity date/time: Jan 14, 2027 8:00 AM
No. of person: 3
Activity: Island hopping`)
    expect(buildActivityForm({ ...src, contact: undefined }, act, 'H')).toContain('Name: \nCp#: \nEmail: \n')
  })
})
