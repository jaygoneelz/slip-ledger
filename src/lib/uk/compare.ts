import { daysBetween } from '../dates'
import { median } from '../nyc/compare'
import type { UkDataset, UkProject, UkSnapshot } from './data'

export type UkChangeKind = 'added' | 'removed' | 'later' | 'earlier' | 'saysUnchanged' | 'dateWithheld' | 'dateSet' | 'ratingChanged'
export type UkGroup = 'mismatch' | 'slip' | 'earlier' | 'other'

/** A year in which the published end date moved later while the narrative said it hadn't. */
export interface Mismatch {
  period: string
  previous: string
  before: string
  after: string
  delta: number
}

export interface UkChange {
  key: string
  project: UkProject
  before?: UkSnapshot
  after?: UkSnapshot
  kinds: UkChangeKind[]
  delta: number | null
  mismatches: Mismatch[]
  group: UkGroup
}

export interface UkComparison {
  from: string
  to: string
  changes: UkChange[]
  projectsBefore: number
  projectsAfter: number
}

/** Shorter moves are usually a date convention (31 Dec vs 1 Jan), not a slip worth flagging. */
export const MISMATCH_MIN_DAYS = 28

const END_DATE = /end[- ]?date/i
const UNCHANGED = /\b(remain(s|ed)?|unchanged|no change|not changed|stayed the same)\b/i
const CHANGED = /increas|delay|slip|extend|re-?baselin|re-?plan|moved|pushed back|later than/i

/** True when the narrative states the end date didn't change and describes no change elsewhere. */
export function saysEndDateUnchanged(narrative: string | null): boolean {
  if (!narrative || CHANGED.test(narrative)) return false
  return narrative.split(/(?<=[.;])\s+/).some((s) => END_DATE.test(s) && UNCHANGED.test(s))
}

const GROUP_ORDER: Record<UkGroup, number> = { mismatch: 0, slip: 1, earlier: 2, other: 3 }

function previousReturn(ds: UkDataset, key: string, period: string): { period: string; snapshot: UkSnapshot } | null {
  for (let i = ds.periods.indexOf(period) - 1; i >= 0; i--) {
    const p = ds.periods[i]!
    const s = ds.byPeriod.get(p)?.get(key)
    if (s) return { period: p, snapshot: s }
  }
  return null
}

function mismatchesBetween(ds: UkDataset, key: string, from: string, to: string): Mismatch[] {
  const out: Mismatch[] = []
  for (const period of ds.periods) {
    if (period <= from || period > to) continue
    const s = ds.byPeriod.get(period)?.get(key)
    const prev = previousReturn(ds, key, period)
    if (!s?.end || !prev?.snapshot.end || !saysEndDateUnchanged(s.narrative)) continue
    // When last year gave a range, "unchanged" may describe the range; only flag a date beyond it.
    const ceiling = [prev.snapshot.end, prev.snapshot.endRange?.[1]].filter((d): d is string => !!d).sort().pop()!
    const delta = daysBetween(prev.snapshot.end, s.end)
    if (delta >= MISMATCH_MIN_DAYS && daysBetween(ceiling, s.end) > 0) out.push({ period, previous: prev.period, before: prev.snapshot.end, after: s.end, delta })
  }
  return out
}

export function compareUkReturns(ds: UkDataset, from: string, to: string): UkComparison {
  if (from >= to) throw new Error('Compare an earlier return with a later one')
  const before = ds.byPeriod.get(from)
  const after = ds.byPeriod.get(to)
  if (!before || !after) throw new Error(`Unknown return ${!before ? from : to}`)

  const changes: UkChange[] = []
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const project = ds.projects.get(key)
    if (!project) continue
    const b = before.get(key)
    const a = after.get(key)
    const kinds: UkChangeKind[] = []
    let delta: number | null = null
    let mismatches: Mismatch[] = []

    if (!b) kinds.push('added')
    else if (!a) kinds.push('removed')
    else {
      if (b.end && a.end) {
        delta = daysBetween(b.end, a.end)
        if (delta > 0) kinds.push('later')
        if (delta < 0) kinds.push('earlier')
      } else if (b.end && !a.end) kinds.push('dateWithheld')
      else if (!b.end && a.end) kinds.push('dateSet')
      if (b.rating && a.rating && b.rating.value !== a.rating.value) kinds.push('ratingChanged')
      if (delta && delta > 0) {
        mismatches = mismatchesBetween(ds, key, from, to)
        if (mismatches.length > 0) kinds.push('saysUnchanged')
      }
    }
    if (kinds.length === 0) continue

    const group: UkGroup = kinds.includes('saysUnchanged') ? 'mismatch' : kinds.includes('later') ? 'slip' : kinds.includes('earlier') ? 'earlier' : 'other'
    changes.push({ key, project, before: b, after: a, kinds, delta, mismatches, group })
  }

  changes.sort((x, y) => {
    const g = GROUP_ORDER[x.group] - GROUP_ORDER[y.group]
    if (g !== 0) return g
    if (x.group === 'earlier') return (x.delta ?? 0) - (y.delta ?? 0)
    if (x.group !== 'other') return (y.delta ?? 0) - (x.delta ?? 0)
    return x.project.dept.localeCompare(y.project.dept) || x.key.localeCompare(y.key)
  })

  return { from, to, changes, projectsBefore: before.size, projectsAfter: after.size }
}

export interface UkHistoryPoint {
  period: string
  snapshot: UkSnapshot | null
  /** Days the end date moved since the last return the project appeared in. */
  change: number | null
}

export function ukHistory(ds: UkDataset, key: string): UkHistoryPoint[] {
  return ds.periods.map((period) => {
    const snapshot = ds.byPeriod.get(period)?.get(key) ?? null
    const prev = snapshot ? previousReturn(ds, key, period) : null
    const change = snapshot?.end && prev?.snapshot.end ? daysBetween(prev.snapshot.end, snapshot.end) : null
    return { period, snapshot, change: change || null }
  })
}

export interface UkStats {
  slips: UkChange[]
  mismatches: UkChange[]
  earlier: UkChange[]
  medianSlip: number | null
  /** Department, slips whose narrative says unchanged, all slips. */
  deptMismatch: [dept: string, mismatches: number, slips: number][]
  added: number
  removed: number
  withheld: number
  ratingChanged: number
}

export function ukStats(cmp: UkComparison): UkStats {
  const slips = cmp.changes.filter((c) => c.group === 'mismatch' || c.group === 'slip')
  const depts = new Map<string, [number, number]>()
  for (const c of slips) {
    const v = depts.get(c.project.dept) ?? [0, 0]
    depts.set(c.project.dept, [v[0] + (c.group === 'mismatch' ? 1 : 0), v[1] + 1])
  }
  const count = (k: UkChangeKind) => cmp.changes.filter((c) => c.kinds.includes(k)).length
  return {
    slips,
    mismatches: slips.filter((c) => c.group === 'mismatch'),
    earlier: cmp.changes.filter((c) => c.group === 'earlier'),
    medianSlip: median(slips.map((c) => c.delta ?? 0)),
    deptMismatch: [...depts]
      .map(([d, [m, s]]) => [d, m, s] as [string, number, number])
      .filter(([, m]) => m > 0)
      .sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0])),
    added: count('added'),
    removed: count('removed'),
    withheld: count('dateWithheld'),
    ratingChanged: count('ratingChanged'),
  }
}
