import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isIsoDate } from '../dates'
import { decodeUk, ukPeriodLabel, ukProjectLabel, type RawUkFile } from './data'
import { ukReviewModel } from './review'

const raw = JSON.parse(readFileSync('public/data/uk.json', 'utf8')) as RawUkFile
const ds = decodeUk(raw)

describe('UK labels', () => {
  it('names returns by financial year and projects by department and number', () => {
    expect(ukPeriodLabel('202603')).toBe('2025-26 return')
    expect(ukProjectLabel({ key: 'MOD_0461_2122-Q3', dept: 'MOD', name: '', category: null, description: null })).toBe('MOD 0461')
    expect(ukProjectLabel({ key: 'DFE__childrens-homes', dept: 'DFE', name: '', category: null, description: null })).toBe('DFE (no id)')
  })
})

describe('UK review model', () => {
  const m = ukReviewModel(ds, '202503', '202603')

  it('keeps figures, groups and highlights consistent with the items', () => {
    const groupIds = new Set(m.groups.map((g) => g.id))
    expect(m.items.every((i) => i.group !== null && groupIds.has(i.group))).toBe(true)
    const later = m.items.filter((i) => i.group === 'mismatch' || i.group === 'slip').length
    const mismatch = m.items.filter((i) => i.group === 'mismatch').length
    expect(m.figures.find((f) => f.label === 'End date later')?.value).toBe(String(later))
    expect(m.figures.find((f) => f.label === "Narrative gives last year's date")?.value).toMatch(new RegExp(`^${mismatch} `))
    expect(m.highlights[0]?.ids.every((id) => m.items.some((i) => i.id === id && i.group === 'mismatch'))).toBe(true)
    expect(new Set(m.items.map((i) => i.id)).size).toBe(m.items.length)
  })

  it('explains each mismatch with both dates and the narrative', () => {
    for (const i of m.items.filter((x) => x.group === 'mismatch')) {
      expect(i.note?.tone).toBe('warning')
      expect(i.note?.text).toMatch(/says the end date did not change and gives .+, last year's date/)
      expect(i.note?.text).toMatch(/Narrative: “/)
    }
  })

  it('flags exactly the twelve hand-checked cases in the 2025-26 return', () => {
    // Each end-date sentence gives last year's published date while this year's date is later.
    // Found by the detector, then confirmed by searching every later-dated narrative for last year's date in any format.
    expect(m.items.filter((i) => i.group === 'mismatch').map((i) => i.id).sort()).toEqual([
      'HO_0373_2425-Q1',
      'MOD_0055_1112-Q1',
      'MOD_0056_2122-Q3',
      'MOD_0104_1617-Q1',
      'MOD_0107_1617-Q1',
      'MOD_0112_1718-Q1',
      'MOD_0115_1718-Q2',
      'MOD_0116_1718-Q2',
      'MOD_0120_2021-Q2',
      'MOD_0125_2021-Q4',
      'MOD_0137_2122-Q1',
      'MOD_0141_2122-Q1',
    ])
    const byPrefix = (p: string) => m.items.find((i) => i.id.startsWith(p))!
    // The reviewer's counter-examples: last year's date column was the odd one out, or the narrative gives the new date.
    expect(byPrefix('BEIS_0014').group).toBe('slip')
    expect(byPrefix('HO_0332').group).toBe('slip')
    // A range with no mid point is a dated slip, not a withheld date.
    expect(byPrefix('DEFRA_0349').kinds).toContain('later')
  })

  it('finds none in the earlier returns', () => {
    for (const [from, to] of [['202303', '202403'], ['202403', '202503']] as const) {
      expect(ukReviewModel(ds, from, to).items.filter((i) => i.group === 'mismatch')).toEqual([])
    }
  })

  it('agrees with a plain recount of later end dates', () => {
    const before = ds.byPeriod.get('202503')!
    const after = ds.byPeriod.get('202603')!
    let later = 0
    for (const [key, a] of after) {
      const b = before.get(key)
      if (b?.end && a.end && a.end > b.end) later++
    }
    expect(m.figures[1]!.value).toBe(String(later))
  })

  it('shows every return in the history and highlights the compared pair', () => {
    const both = m.items.find((i) => !i.added && !i.removed)!
    expect(both.history?.some((h) => h.inWindow === 'from')).toBe(true)
    expect(both.history?.some((h) => h.inWindow === 'to')).toBe(true)
  })
})

describe('UK snapshot integrity', () => {
  it('has sorted periods, valid project references and valid dates', () => {
    expect([...raw.periods].sort()).toEqual(raw.periods)
    for (const period of raw.periods) {
      for (const row of raw.snapshots[period]!) {
        expect(raw.projects[row[0]]).toBeDefined()
        for (const v of [row[1], row[2], row[7] ?? null, row[8] ?? null]) {
          if (v !== null) expect(isIsoDate(v), `${period} ${String(v)}`).toBe(true)
        }
        // A return either gives an end date or says why it doesn't.
        expect(row[2] !== null || row[3] !== null).toBe(true)
      }
    }
  })

  it('keeps every published row, including projects published without an id', () => {
    // 2025-26: 189 rows, two of them (DEFRA flood programme, DFE children's homes) with a blank id.
    expect(raw.snapshots['202603']!.length).toBe(189)
    expect(raw.projects.filter(([id]) => id.includes('__')).map(([, dept]) => dept).sort()).toEqual(['DEFRA', 'DFE'])
  })

  it('has one row per project per return', () => {
    for (const period of raw.periods) {
      const ids = raw.snapshots[period]!.map((r) => r[0])
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
