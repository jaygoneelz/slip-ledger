import { daysBetween } from '../dates'
import type { NycDataset, NycProject, NycSnapshot } from './data'

export type NycChangeKind =
  | 'added'
  | 'removed'
  | 'slipped'
  | 'earlier'
  | 'phaseChanged'
  | 'completed'
  | 'noReason'
  | 'dateWithdrawn'
  | 'dateSet'
export type NycGroup = 'silentSlip' | 'explainedSlip' | 'unrecordedSlip' | 'earlier' | 'other'

export interface ReasonEntry {
  period: string
  reason: string
}

export interface NycChange {
  key: string
  project: NycProject
  before?: NycSnapshot
  after?: NycSnapshot
  kinds: NycChangeKind[]
  /** Change in completion date (days); null when either date is missing. */
  delta: number | null
  /** Reasons the agency recorded in the reports after `from`, up to and including `to`. */
  reasons: ReasonEntry[]
  group: NycGroup
}

export interface NycComparison {
  from: string
  to: string
  changes: NycChange[]
  projectsBefore: number
  projectsAfter: number
  /** False when part of the window predates reason reporting. */
  reasonsKnown: boolean
  reasonsFrom: string | null
}

const GROUP_ORDER: Record<NycGroup, number> = { silentSlip: 0, explainedSlip: 1, unrecordedSlip: 2, earlier: 3, other: 4 }

/** First report in which agencies recorded a reason for a changed forecast. */
export function firstReasonPeriod(ds: NycDataset): string | null {
  for (const period of ds.periods) {
    for (const s of ds.byPeriod.get(period)?.values() ?? []) if (s.reason) return period
  }
  return null
}

function reasonsBetween(ds: NycDataset, key: string, from: string, to: string): ReasonEntry[] {
  const out: ReasonEntry[] = []
  for (const period of ds.periods) {
    if (period <= from || period > to) continue
    const s = ds.byPeriod.get(period)?.get(key)
    // Only count a reason given for a later forecast in that report.
    if (s?.reason && (s.variance ?? 0) > 0) out.push({ period, reason: s.reason })
  }
  return out
}

export function compareNycPeriods(ds: NycDataset, from: string, to: string): NycComparison {
  if (from >= to) throw new Error('Compare an earlier report with a later one')
  const before = ds.byPeriod.get(from)
  const after = ds.byPeriod.get(to)
  if (!before || !after) throw new Error(`Unknown reporting period ${!before ? from : to}`)

  // Reasons can only be judged missing if every report in the window collected them.
  const reasonsFrom = firstReasonPeriod(ds)
  const windowPeriods = ds.periods.filter((p) => p > from && p <= to)
  const reasonsKnown = reasonsFrom !== null && windowPeriods.every((p) => p >= reasonsFrom)

  const keys = new Set([...before.keys(), ...after.keys()])
  const changes: NycChange[] = []

  for (const key of keys) {
    const project = ds.projects.get(key)
    if (!project) continue
    const b = before.get(key)
    const a = after.get(key)
    const kinds: NycChangeKind[] = []
    let delta: number | null = null
    const reasons = reasonsBetween(ds, key, from, to)

    if (!b) kinds.push('added')
    else if (!a) kinds.push('removed')
    else {
      if (b.completion && a.completion) {
        delta = daysBetween(b.completion, a.completion)
        if (delta > 0) kinds.push('slipped')
        if (delta < 0) kinds.push('earlier')
      } else if (b.completion && !a.completion) {
        kinds.push('dateWithdrawn')
      } else if (!b.completion && a.completion) {
        kinds.push('dateSet')
      }
      if (b.phase && a.phase && b.phase !== a.phase) kinds.push('phaseChanged')
      if (!b.actual && a.actual) kinds.push('completed')
    }
    if (kinds.length === 0) continue

    // A late actual finish is a completed project, not a forecast slip to chase.
    const forecastSlip = kinds.includes('slipped') && !a?.actual
    if (forecastSlip && reasonsKnown && reasons.length === 0) kinds.push('noReason')
    const group: NycGroup = forecastSlip
      ? reasons.length > 0
        ? 'explainedSlip'
        : reasonsKnown
          ? 'silentSlip'
          : 'unrecordedSlip'
      : kinds.includes('earlier')
        ? 'earlier'
        : 'other'

    changes.push({ key, project, before: b, after: a, kinds, delta, reasons, group })
  }

  changes.sort((x, y) => {
    const g = GROUP_ORDER[x.group] - GROUP_ORDER[y.group]
    if (g !== 0) return g
    if (x.group === 'earlier') return (x.delta ?? 0) - (y.delta ?? 0)
    if (x.group !== 'other') return (y.delta ?? 0) - (x.delta ?? 0)
    return x.project.agency.localeCompare(y.project.agency) || Number(x.project.pid) - Number(y.project.pid)
  })

  return { from, to, changes, projectsBefore: before.size, projectsAfter: after.size, reasonsKnown, reasonsFrom }
}

export interface HistoryPoint {
  period: string
  snapshot: NycSnapshot | null
}

export function projectHistory(ds: NycDataset, key: string): HistoryPoint[] {
  return ds.periods.map((period) => ({ period, snapshot: ds.byPeriod.get(period)?.get(key) ?? null }))
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2)
}

export interface NycStats {
  slips: NycChange[]
  silent: NycChange[]
  earlier: NycChange[]
  medianSlip: number | null
  reasonCounts: [reason: string, count: number][]
  agencySilent: [agency: string, silent: number, slips: number][]
  added: number
  removed: number
  completed: number
  phaseChanged: number
}

export function nycStats(cmp: NycComparison): NycStats {
  const slips = cmp.changes.filter((c) => c.group === 'silentSlip' || c.group === 'explainedSlip' || c.group === 'unrecordedSlip')
  const silent = slips.filter((c) => c.group === 'silentSlip')
  const reasonCounts = new Map<string, number>()
  for (const c of slips) {
    for (const r of new Set(c.reasons.map((e) => e.reason))) reasonCounts.set(r, (reasonCounts.get(r) ?? 0) + 1)
  }
  const agencies = new Map<string, [number, number]>()
  for (const c of slips) {
    const v = agencies.get(c.project.agency) ?? [0, 0]
    agencies.set(c.project.agency, [v[0] + (c.group === 'silentSlip' ? 1 : 0), v[1] + 1])
  }
  const count = (k: NycChange['kinds'][number]) => cmp.changes.filter((c) => c.kinds.includes(k)).length
  return {
    slips,
    silent,
    earlier: cmp.changes.filter((c) => c.group === 'earlier'),
    medianSlip: median(slips.map((c) => c.delta ?? 0)),
    reasonCounts: [...reasonCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    agencySilent: [...agencies]
      .map(([a, [s, t]]) => [a, s, t] as [string, number, number])
      .sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0])),
    added: count('added'),
    removed: count('removed'),
    completed: count('completed'),
    phaseChanged: count('phaseChanged'),
  }
}
