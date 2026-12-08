import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import baselineJson from '../../data/baseline.json'
import updateJson from '../../data/update.json'
import { isIsoDate } from '../dates'
import { diffSchedules } from '../diff'
import { taskReviewModel } from '../taskReview'
import type { Schedule } from '../types'
import { decodeNyc, type NycSnapshot, type RawNycFile } from './data'
import { nycReviewModel, snapshotBar } from './review'

const snap = (over: Partial<NycSnapshot>): NycSnapshot => ({
  key: 'X-1',
  phase: 'Design',
  completion: '2030-01-01',
  actual: false,
  variance: null,
  reason: null,
  dataDate: null,
  budget: null,
  design: [null, null],
  procurement: [null, null],
  construction: [null, null],
  currentPhase: [null, null],
  ...over,
})

describe('snapshotBar', () => {
  it('spans design start to completion and uses the current phase forecast end', () => {
    const bar = snapshotBar(snap({ design: ['2025-01-01', null], currentPhase: ['2025-01-01', '2026-06-01'] }))
    expect(bar).toEqual({
      start: '2025-01-01',
      finish: '2030-01-01',
      segments: [{ kind: 'design', start: '2025-01-01', finish: '2026-06-01' }],
    })
  })

  it('runs construction to the completion date when it has no end yet', () => {
    const bar = snapshotBar(snap({ phase: 'Construction', design: ['2024-01-01', '2024-12-31'], construction: ['2025-02-01', null] }))
    expect(bar?.segments?.map((s) => [s.kind, s.finish])).toEqual([
      ['design', '2024-12-31'],
      ['construction', '2030-01-01'],
    ])
  })

  it('falls back to a finish marker without a start, and to nothing without a finish', () => {
    expect(snapshotBar(snap({}))).toEqual({ start: null, finish: '2030-01-01' })
    expect(snapshotBar(snap({ completion: null }))).toBeUndefined()
    expect(snapshotBar(undefined)).toBeUndefined()
  })

  it('never draws a start after the finish', () => {
    expect(snapshotBar(snap({ design: ['2031-01-01', null] }))).toEqual({ start: null, finish: '2030-01-01' })
  })
})

describe('review models', () => {
  const ds = decodeNyc(JSON.parse(readFileSync('public/data/nyc.json', 'utf8')) as RawNycFile)

  it('builds the NYC model with consistent figures, groups and items', () => {
    const m = nycReviewModel(ds, '202601', '202605')
    const groupIds = new Set(m.groups.map((g) => g.id))
    expect(m.items.every((i) => i.group !== null && groupIds.has(i.group))).toBe(true)
    expect(m.figures.find((f) => f.label === 'Finishing later')?.value).toBe(
      String(m.items.filter((i) => i.group === 'silentSlip' || i.group === 'explainedSlip').length),
    )
    expect(m.highlights[0]?.ids.every((id) => m.items.some((i) => i.id === id && i.group === 'silentSlip'))).toBe(true)
    expect(new Set(m.items.map((i) => i.id)).size).toBe(m.items.length)
  })

  it('gives every NYC item a history that includes both compared reports when present', () => {
    const m = nycReviewModel(ds, '202601', '202605')
    const both = m.items.find((i) => !i.added && !i.removed)!
    expect(both.history?.some((h) => h.inWindow === 'from')).toBe(true)
    expect(both.history?.some((h) => h.inWindow === 'to')).toBe(true)
  })

  it('marks history rows from before reasons were collected', () => {
    const m = nycReviewModel(ds, '202601', '202605')
    const rows = m.items.flatMap((i) => i.history ?? [])
    expect(rows.filter((h) => h.period < '202401').every((h) => !h.reasonsCollected)).toBe(true)
    expect(rows.filter((h) => h.period >= '202401').every((h) => h.reasonsCollected)).toBe(true)
  })

  it('builds the task model with every schedule row and the driver highlighted', () => {
    const diff = diffSchedules(baselineJson as Schedule, updateJson as Schedule)
    const m = taskReviewModel(diff)
    expect(m.items).toHaveLength(43)
    expect(m.items.filter((i) => i.group === null)).toHaveLength(1)
    expect(m.highlights[0]).toMatchObject({ label: 'Drivers', ids: ['T08'] })
    expect(m.items.find((i) => i.id === 'T32')?.note?.tone).toBe('warning')
  })
})

describe('NYC snapshot integrity', () => {
  const raw = JSON.parse(readFileSync('public/data/nyc.json', 'utf8')) as RawNycFile

  it('has sorted periods, valid project references and valid dates', () => {
    expect([...raw.periods].sort()).toEqual(raw.periods)
    for (const period of raw.periods) {
      for (const row of raw.snapshots[period]!) {
        expect(raw.projects[row[0]]).toBeDefined()
        for (const v of [row[2], row[6], ...row.slice(8)]) {
          if (v !== null) expect(isIsoDate(v as string), `${period} ${String(v)}`).toBe(true)
        }
      }
    }
  })

  it('has at most one snapshot per project per report', () => {
    for (const period of raw.periods) {
      const ids = raw.snapshots[period]!.map((r) => r[0])
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})
