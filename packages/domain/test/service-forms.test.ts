import { describe, expect, it } from 'vitest'
import { bold, DEFAULT_FORMATS, readFormats, unknownTokens } from '../src/formats'
import { buildActivityForm, buildServiceForms, buildTransferForm } from '../../../apps/web/src/lib/serviceForms'
import type { ExtraLine } from '../src/services'

const base = { serviceId: 'transfer', optionId: 'roundtrip', kind: 'transfer', service: 'Transfer', option: 'Round trip', includes: [] as string[], basis: 'unit', unitLabel: 'van', price: 2800, qty: 1, amount: 2800 } as const
const rt: ExtraLine = { ...base, leg: 'both', airport: 'Kalibo Airport', flight: 'Z2 100', date: '2027-01-13', time: '09:00', airport2: 'Kalibo Airport', flight2: 'Z2 101', date2: '2027-01-15', time2: '18:45', adults: 2, kids45: 1, kids3: 0, foreignIds: 1 }
const act: ExtraLine = { serviceId: 'act', optionId: 'hop', kind: 'activity', service: 'Activities', option: 'Island hopping', includes: [], basis: 'person', unitLabel: '', price: 800, qty: 3, amount: 2400, date: '2027-01-14', time: '08:00', persons: 3 }
const src = { checkIn: '2027-01-13', adults: 2, kids: [4, 1], contact: { name: 'Maria Santos', phone: '0917 123 4567', email: 'maria@example.com' }, lines: [rt, act] }

describe('the transfer and activity forms', () => {
  it('fills the roundtrip transfer form in the hotel layout: bold headings, italic labels', () => {
    expect(buildTransferForm(src, rt, 'Atelevi Guest House')).toBe(`𝐏𝐥𝐞𝐚𝐬𝐞 𝐅𝐢𝐥𝐥 𝐮𝐩 𝐭𝐡𝐢𝐬 𝐟𝐨𝐫𝐦 𝐟𝐨𝐫 𝐑𝐎𝐔𝐍𝐃𝐓𝐑𝐈𝐏 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑
𝐀𝐫𝐫𝐢𝐯𝐚𝐥:
𝐿𝑒𝑎𝑑 𝐺𝑢𝑒𝑠𝑡: Maria Santos
𝐶𝑝 #: 0917 123 4567
Email: maria@example.com
𝐻𝑜𝑡𝑒𝑙: Atelevi Guest House
𝐹𝑙𝑖𝑔ℎ𝑡 #: Z2 100
𝐴𝑖𝑟𝑝𝑜𝑟𝑡: Kalibo Airport
𝐴𝑟𝑟𝑖𝑣𝑎𝑙 𝑑𝑎𝑡𝑒/𝑡𝑖𝑚𝑒: Jan 13, 2027 9:00 AM
𝐴𝑑𝑢𝑙𝑡𝑠: 2
No of Foreign ID: holder: 1
𝐾𝑖𝑑𝑠(4-5𝑦𝑒𝑎𝑟𝑠 𝑜𝑙𝑑): 1
𝐾𝑖𝑑𝑠 𝑏𝑒𝑙𝑜𝑤 3: 0

𝐃𝐞𝐩𝐚𝐫𝐭𝐮𝐫𝐞: (Return Flight)
𝐴𝑖𝑟𝑝𝑜𝑟𝑡: Kalibo Airport
𝐹𝑙𝑖𝑔ℎ𝑡 #: Z2 101
𝐷𝑒𝑝𝑎𝑟𝑡𝑢𝑟𝑒 𝐷𝑎𝑡𝑒/𝑇𝑖𝑚𝑒: Jan 15, 2027 6:45 PM
𝐻𝑜𝑡𝑒𝑙 name: Atelevi Guest House

ACTIVITY DETAILS:

Day2(Activity/date): Island hopping 8:00 AM, Jan 14, 2027`)
  })
  it('an arrival-only or departure-only transfer has just its part', () => {
    const a = buildTransferForm({ ...src, lines: [] }, { ...rt, leg: 'arrival' }, 'H'); expect(a).toContain('𝐀𝐑𝐑𝐈𝐕𝐀𝐋 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑'); expect(a).not.toContain('Return Flight')
    const d = buildTransferForm({ ...src, lines: [] }, { ...rt, leg: 'departure' }, 'H'); expect(d).toContain('𝐃𝐄𝐏𝐀𝐑𝐓𝐔𝐑𝐄 𝐓𝐑𝐀𝐍𝐒𝐅𝐄𝐑'); expect(d).toContain('𝐷𝑒𝑝𝑎𝑟𝑡𝑢𝑟𝑒 𝐷𝑎𝑡𝑒/𝑇𝑖𝑚𝑒: Jan 13, 2027 9:00 AM'); expect(d).toContain('𝐿𝑒𝑎𝑑 𝐺𝑢𝑒𝑠𝑡: Maria Santos'); expect(d).not.toContain('𝐀𝐫𝐫𝐢𝐯𝐚𝐥')
  })
  it('kids default from the booking when the guest left them out', () => {
    const t = buildTransferForm({ ...src, lines: [] }, { ...rt, adults: undefined, kids45: undefined, kids3: undefined }, 'H')
    expect(t).toContain('𝐴𝑑𝑢𝑙𝑡𝑠: 2'); expect(t).toContain('𝐾𝑖𝑑𝑠(4-5𝑦𝑒𝑎𝑟𝑠 𝑜𝑙𝑑): 1'); expect(t).toContain('𝐾𝑖𝑑𝑠 𝑏𝑒𝑙𝑜𝑤 3: 1')
  })
  it('activities appear once in a message, under the first transfer; an activity alone gets its own form', () => {
    expect(buildServiceForms(src, 'H')).toHaveLength(1); expect(buildServiceForms(src, 'H')[0]).toContain('ACTIVITY DETAILS:')
    expect(buildServiceForms({ ...src, lines: [rt, { ...rt, leg: 'arrival' }, act] }, 'H').filter((f) => f.includes('ACTIVITY DETAILS:'))).toHaveLength(1)
    const only = buildServiceForms({ ...src, lines: [act] }, 'H'); expect(only).toHaveLength(1); expect(only[0]).toContain('Please fill up for ACTIVITY')
    expect(buildServiceForms({ ...src, lines: [] }, 'H')).toEqual([])
  })
  it('a template the super admin edited is used, and bold keeps its tokens', () => {
    const fmt = { ...DEFAULT_FORMATS, transferBoth: `${bold('Hi {{lead_guest}}')}\nFlight: {{flight}} / {{nope}}` }
    expect(buildTransferForm(src, rt, 'H', fmt)).toBe('𝐇𝐢 Maria Santos\nFlight: Z2 100 /')
    expect(unknownTokens('transferBoth', 'x {{nope}} {{hotel}}')).toEqual(['nope']); expect(readFormats({ quotation: '   ', bookingForm: 5 })).toEqual(DEFAULT_FORMATS)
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
