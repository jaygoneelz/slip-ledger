import { tidyName } from '../names'

export interface UkProject {
  key: string
  dept: string
  name: string
  category: string | null
  description: string | null
}

export interface UkRating {
  value: string
  /** NISTA (formerly IPA) rating, or the project owner's own when NISTA gave none. */
  by: 'IPA' | 'SRO'
}

export interface UkSnapshot {
  key: string
  start: string | null
  /** The single date, or the mid point when the return gives a range. */
  end: string | null
  /** Low and high ends when the return gives a range. */
  endRange: [low: string | null, high: string | null] | null
  /** Why there is no end date, e.g. an FOI exemption. */
  endNote: string | null
  narrative: string | null
  /** Whole-life cost, £m. The 2025-26 return uses 2024/25 real prices, so years aren't comparable. */
  wholeLifeCost: number | null
  rating: UkRating | null
}

export interface UkSource {
  name: string
  publisher: string
  datasets: string[]
  fetchedAt: string
}

export interface UkDataset {
  source: UkSource
  periods: string[]
  projects: Map<string, UkProject>
  byPeriod: Map<string, Map<string, UkSnapshot>>
}

type N<T> = T | null

export interface RawUkFile {
  source: UkSource
  periods: string[]
  projects: [id: string, dept: string, name: string, category: N<string>, description: N<string>][]
  snapshots: Record<string, [index: number, start: N<string>, end: N<string>, endNote: N<string>, narrative: N<string>, wlc: N<number>, rating: N<string>, endLow?: N<string>, endHigh?: N<string>][]>
}

export function decodeUk(raw: RawUkFile): UkDataset {
  const keys = raw.projects.map(([id]) => id)
  const projects = new Map<string, UkProject>(
    raw.projects.map(([key, dept, name, category, description]) => [key, { key, dept, name: tidyName(name), category, description }]),
  )
  const byPeriod = new Map<string, Map<string, UkSnapshot>>()
  for (const period of raw.periods) {
    const map = new Map<string, UkSnapshot>()
    for (const [index, start, end, endNote, narrative, wholeLifeCost, rating, endLow = null, endHigh = null] of raw.snapshots[period] ?? []) {
      const key = keys[index]!
      const [value, by] = rating?.split('|') ?? []
      map.set(key, {
        key,
        start,
        end,
        endRange: endLow || endHigh ? [endLow, endHigh] : null,
        endNote,
        narrative,
        wholeLifeCost,
        rating: value ? { value, by: by === 'SRO' ? 'SRO' : 'IPA' } : null,
      })
    }
    byPeriod.set(period, map)
  }
  return { source: raw.source, periods: raw.periods, projects, byPeriod }
}

/** "202603" → "2025-26 return" (the snapshot taken at the end of March 2026). */
export function ukPeriodLabel(period: string): string {
  const year = Number(period.slice(0, 4))
  return `${year - 1}-${String(year).slice(2)} return`
}

/** "MOD_0461_2122-Q3" → "MOD 0461". Projects published without an id get "DEFRA (no id)". */
export function ukProjectLabel(p: UkProject): string {
  const num = p.key.split('_')[1]
  return num ? `${p.dept} ${num}` : `${p.dept} (no id)`
}

const DEPT_NAMES: Record<string, string> = {
  CO: 'Cabinet Office',
  DBT: 'Business and Trade',
  DCMS: 'Culture, Media and Sport',
  DEFRA: 'Environment, Food and Rural Affairs',
  DESNZ: 'Energy Security and Net Zero',
  DFE: 'Education',
  DFT: 'Transport',
  DHSC: 'Health and Social Care',
  DSIT: 'Science, Innovation and Technology',
  DWP: 'Work and Pensions',
  FCDO: 'Foreign, Commonwealth and Development Office',
  HMLR: 'HM Land Registry',
  HMRC: 'HM Revenue and Customs',
  HMT: 'HM Treasury',
  HO: 'Home Office',
  MHCLG: 'Housing, Communities and Local Government',
  MOD: 'Ministry of Defence',
  MOJ: 'Ministry of Justice',
  NCA: 'National Crime Agency',
  ONS: 'Office for National Statistics',
  VOA: 'Valuation Office Agency',
}

export function deptName(code: string): string {
  return DEPT_NAMES[code] ? `${code} · ${DEPT_NAMES[code]}` : code
}

/** "AMBER/RED" → "Amber/Red" */
export const ratingName = (value: string) => value.toLowerCase().replace(/(^|\/)\w/g, (m) => m.toUpperCase())

export function ratingLabel(r: UkRating): string {
  return `${ratingName(r.value)} (${r.by === 'IPA' ? 'NISTA' : 'project owner'})`
}
