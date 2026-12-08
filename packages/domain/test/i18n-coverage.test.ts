import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fmtLong, fmtMonth, fmtRange, fmtShort, fmtWeekday, setDateLocale } from '../src/dates'
import { TL } from '../../../apps/web/src/i18n/tl'

const web = join(__dirname, '../../../apps/web/src')
const files = [...readdirSync(join(web, 'guest')).filter((f) => /\.tsx?$/.test(f)).map((f) => join(web, 'guest', f)), join(web, 'App.tsx'), join(web, 'ui.tsx'), join(web, 'state.ts')]

describe('Tagalog guest site', () => {
  it('has a Tagalog text for every t(\'…\') in the guest pages', () => {
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) {
        const key = (m[1] ?? m[2]).replace(/\\'/g, "'")
        if (!(key in TL)) missing.push(`${f.split('/').pop()}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })
  it('keeps every {placeholder} in the same form as the English', () => {
    const bad = Object.entries(TL).filter(([en, tl]) => [...en.matchAll(/\{\w+\}/g)].map((x) => x[0]).sort().join() !== [...tl.matchAll(/\{\w+\}/g)].map((x) => x[0]).sort().join())
    expect(bad.map(([k]) => k)).toEqual([])
  })
  it('writes dates in Tagalog and goes back to English', () => {
    setDateLocale('tl')
    expect(fmtShort('2027-01-13')).toBe('Ene 13')
    expect(fmtLong('2027-01-13')).toBe('Ene 13, 2027')
    expect(fmtWeekday('2027-01-13')).toBe('Miy, Ene 13')
    expect(fmtMonth('2027-01-13')).toBe('Enero 2027')
    expect(fmtRange('2027-01-13', '2027-01-15')).toBe('Ene 13 hanggang 15')
    expect(fmtRange('2026-12-30', '2027-01-02')).toBe('Dis 30 hanggang Ene 2')
    setDateLocale('en')
    expect(fmtRange('2027-01-13', '2027-01-15')).toBe('Jan 13 to 15')
    expect(fmtWeekday('2027-01-13')).toBe('Wed, Jan 13')
  })
})
