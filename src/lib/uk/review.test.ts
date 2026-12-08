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
    expect(m.figures.find((f) => f.label === 'Later, narrative says unchanged')?.value).toMatch(new RegExp(`^${mismatch} `))
    expect(m.highlights[0]?.ids.every((id) => m.items.some((i) => i.id === id && i.group === 'mismatch'))).toBe(true)
    expect(new Set(m.items.map((i) => i.id)).size).toBe(m.items.length)
  })

  it('explains each mismatch with both dates and the narrative', () => {
    for (const i of m.items.filter((x) => x.group === 'mismatch')) {
      expect(i.note?.tone).toBe('warning')
      expect(i.note?.text).toMatch(/says the end date did not change/)
      expect(i.note?.text).toMatch(/Narrative: “/)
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

  it('has one row per project per return', () => {
    for (const period of raw.periods) {
      const ids = raw.snapshots[period]!.map((r) => r[0])
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
