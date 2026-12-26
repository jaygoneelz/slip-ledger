import { tidyName } from '../names'

export interface NycProject {
  key: string
  agency: string
  pid: string
  name: string
  borough: string | null
  category: string | null
  description: string | null
}

export type DateRange = [start: string | null, end: string | null]

export interface NycSnapshot {
  key: string
  phase: string | null
  completion: string | null
  actual: boolean
  /** Days the completion moved since the previous report, as published. */
  variance: number | null
  reason: string | null
  dataDate: string | null
  budget: number | null
  design: DateRange
  procurement: DateRange
  construction: DateRange
  /** Current phase start and forecast end. */
  currentPhase: DateRange
}

export interface NycSource {
  name: string
  publisher: string
  datasets: string[]
  fetchedAt: string
}

export interface NycDataset {
  source: NycSource
  periods: string[]
  projects: Map<string, NycProject>
  byPeriod: Map<string, Map<string, NycSnapshot>>
}

type Nullable<T> = T | null
type RawSnapshot = [
  number,
  Nullable<string>,
  Nullable<string>,
  0 | 1,
  Nullable<number>,
  Nullable<string>,
  Nullable<string>,
  Nullable<number>,
  ...Nullable<string>[],
]

export interface RawNycFile {
  source: NycSource
  periods: string[]
  projects: [string, string, string, Nullable<string>, Nullable<string>, Nullable<string>][]
  snapshots: Record<string, RawSnapshot[]>
}

export function decodeNyc(raw: RawNycFile): NycDataset {
  const keys = raw.projects.map(([agency, pid]) => `${agency}-${pid}`)
  const projects = new Map<string, NycProject>(
    raw.projects.map(([agency, pid, name, borough, category, description], i) => [
      keys[i]!,
      { key: keys[i]!, agency, pid, name: name ? tidyName(name) : `${agency} project ${pid}`, borough, category, description },
    ]),
  )
  const byPeriod = new Map<string, Map<string, NycSnapshot>>()
  for (const period of raw.periods) {
    const map = new Map<string, NycSnapshot>()
    for (const row of raw.snapshots[period] ?? []) {
      const [index, phase, completion, actual, variance, reason, dataDate, budget, ...d] = row
      const key = keys[index]!
      const at = (i: number) => d[i] ?? null
      map.set(key, {
        key,
        phase,
        completion,
        actual: actual === 1,
        variance,
        reason,
        dataDate,
        budget,
        design: [at(0), at(1)],
        procurement: [at(2), at(3)],
        construction: [at(4), at(5)],
        currentPhase: [at(6), at(7)],
      })
    }
    byPeriod.set(period, map)
  }
  return { source: raw.source, periods: raw.periods, projects, byPeriod }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "202605" → "May 2026" */
export function periodLabel(period: string): string {
  return `${MONTHS[Number(period.slice(4, 6)) - 1] ?? period.slice(4, 6)} ${period.slice(0, 4)}`
}

export function projectLabel(p: NycProject): string {
  return `${p.agency} ${p.pid}`
}

const AGENCY_NAMES: Record<string, string> = {
  CUNY: 'City University of New York',
  DCAS: 'Citywide Administrative Services',
  DDC: 'Design and Construction',
  DEP: 'Environmental Protection',
  DHS: 'Homeless Services',
  DOC: 'Correction',
  DOHMH: 'Health and Mental Hygiene',
  DOT: 'Transportation',
  DPR: 'Parks and Recreation',
  DSNY: 'Sanitation',
  EDC: 'Economic Development Corporation',
  FDNY: 'Fire Department',
  NYPD: 'Police Department',
}

export function agencyName(code: string): string {
  return AGENCY_NAMES[code] ? `${code} · ${AGENCY_NAMES[code]}` : code
}

/** "PROJECT DELAYED DUE TO CHANGES IN SCOPE/DESIGN" → "Changes in scope/design" */
export function shortReason(reason: string): string {
  const s = reason
    .trim()
    .replace(/^PROJECT DELAYED\s+/i, '')
    .replace(/^(DUE TO|RESULTING FROM)\s+/i, '')
    .toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}
