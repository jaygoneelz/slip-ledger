import { daysBetween } from '../dates'
import { median } from '../nyc/compare'
import type { UkDataset, UkProject, UkSnapshot } from './data'

export type UkChangeKind =
  | 'added'
  | 'removed'
  | 'later'
  | 'earlier'
  | 'quotesOldDate'
  | 'saysUnchanged'
  | 'dateWithheld'
  | 'dateSet'
  | 'ratingChanged'
export type UkGroup = 'mismatch' | 'slip' | 'earlier' | 'other'

/** A year in which the published end date moved later while the narrative said it hadn't. */
export interface Mismatch {
  period: string
  previous: string
  before: string
  after: string
  delta: number
  /** The narrative sentence that claims the end date did not change. */
  sentence: string
  /** A date the sentence quotes, if any. */
  quoted: string | null
  /** The sentence quotes last year's date: the strongest form of the mismatch. */
  quotesOldDate: boolean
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
/** How far a quoted date may sit from a published one and still count as the same date. */
const SAME_DATE_DAYS = 7

// The end date has to be the subject: "end-date at 25/26-Q4 remained the same at …", "no change in project end-date".
const CLAIM =
  /end[- ]?date[^.;]{0,60}?\b(remain(s|ed)?\s+(the\s+same|unchanged|at\b|on\b|as\b|scheduled?\b)|is\s+unchanged|has\s+not\s+changed|did\s+not\s+change|stayed\s+the\s+same)|\bno\s+change\s+(in|to)\s+(the\s+)?(\w+\s+)?end[- ]?date/i
const CHANGED = /increas|delay|slip|extend|re-?baselin|re-?plan|moved|pushed back|later than/i
const END_DATE = /end[- ]?date/i
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const sentences = (n: string) => n.split(/(?<=[.;])\s+/)

function iso(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y
  const s = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const t = new Date(`${s}T00:00:00Z`)
  return t.getUTCMonth() + 1 === m && t.getUTCDate() === d ? s : null
}

/** First full date written in the text: 31/12/2027, 29/03/30, 2030-03-31 or 29 March 2030. */
export function quotedDate(text: string): string | null {
  const found: { at: number; date: string | null }[] = []
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/g)) found.push({ at: m.index, date: iso(+m[3]!, +m[2]!, +m[1]!) })
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) found.push({ at: m.index, date: iso(+m[1]!, +m[2]!, +m[3]!) })
  for (const m of text.matchAll(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/gi)) {
    found.push({ at: m.index, date: iso(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!) })
  }
  return found.filter((f) => f.date).sort((a, b) => a.at - b.at)[0]?.date ?? null
}

export interface EndDateClaim {
  sentence: string
  quoted: string | null
  /** Some other part of the narrative mentions a delay, re-plan or similar. */
  mentionsChange: boolean
}

/** The sentence that says the end date did not change, unless that sentence itself describes a change. */
export function endDateClaim(narrative: string | null): EndDateClaim | null {
  if (!narrative) return null
  const sentence = sentences(narrative).find((s) => CLAIM.test(s) && !CHANGED.test(s))
  return sentence ? { sentence, quoted: quotedDate(sentence), mentionsChange: CHANGED.test(narrative) } : null
}

/** A plain "unchanged" claim: no delay or re-plan mentioned anywhere in the narrative. */
export const saysEndDateUnchanged = (narrative: string | null) => {
  const c = endDateClaim(narrative)
  return c !== null && !c.mentionsChange
}

/** Any date the narrative gives in a sentence about the end date. */
function narrativeEndDate(narrative: string | null): string | null {
  if (!narrative) return null
  for (const s of sentences(narrative)) if (END_DATE.test(s)) return quotedDate(s) ?? null
  return null
}

const near = (a: string, b: string) => Math.abs(daysBetween(a, b)) <= SAME_DATE_DAYS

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
    const claim = endDateClaim(s?.narrative ?? null)
    if (!s?.end || !prev?.snapshot.end || !claim) continue
    const before = prev.snapshot.end
    const delta = daysBetween(before, s.end)
    // When last year gave a range, "unchanged" may describe the range; only a date beyond it counts.
    const ceiling = [before, prev.snapshot.endRange?.[1]].filter((d): d is string => !!d).sort().pop()!
    if (delta < MISMATCH_MIN_DAYS || daysBetween(ceiling, s.end) <= 0) continue

    const quotesOldDate = claim.quoted !== null && near(claim.quoted, before)
    // A sentence giving last year's date stands on its own; a vaguer claim needs a narrative that mentions no change at all.
    if (!quotesOldDate && claim.mentionsChange) continue
    // A quote of the new date, or last year's narrative already giving it, points at last year's date column instead.
    const columnSuspect = claim.quoted !== null ? !quotesOldDate : (() => {
      const said = narrativeEndDate(prev.snapshot.narrative)
      return said !== null && near(said, s.end)
    })()
    if (columnSuspect) continue
    out.push({ period, previous: prev.period, before, after: s.end, delta, sentence: claim.sentence, quoted: claim.quoted, quotesOldDate })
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
        if (mismatches.some((m) => m.quotesOldDate)) kinds.push('quotesOldDate')
        else if (mismatches.length > 0) kinds.push('saysUnchanged')
      }
    }
    if (kinds.length === 0) continue

    const group: UkGroup = kinds.includes('quotesOldDate') ? 'mismatch' : kinds.includes('later') ? 'slip' : kinds.includes('earlier') ? 'earlier' : 'other'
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
  /** Later end date while the narrative still gives last year's date. */
  mismatches: UkChange[]
  /** Later end date while the narrative says "unchanged" without quoting a date. */
  unquoted: UkChange[]
  earlier: UkChange[]
  medianSlip: number | null
  /** Department, mismatches, all slips. */
  deptMismatch: [dept: string, mismatches: number, slips: number][]
  added: number
  removed: number
  noLongerDated: number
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
    unquoted: slips.filter((c) => c.kinds.includes('saysUnchanged')),
    earlier: cmp.changes.filter((c) => c.group === 'earlier'),
    medianSlip: median(slips.map((c) => c.delta ?? 0)),
    deptMismatch: [...depts]
      .map(([d, [m, s]]) => [d, m, s] as [string, number, number])
      .filter(([, m]) => m > 0)
      .sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0])),
    added: count('added'),
    removed: count('removed'),
    noLongerDated: count('dateWithheld'),
    ratingChanged: count('ratingChanged'),
  }
}
