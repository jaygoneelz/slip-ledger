import type { Chip } from './labels'

/**
 * What the UI renders. Each data source (NYC reports, task schedules) has an
 * adapter that turns its own comparison into this shape, so the components
 * never know where the data came from.
 */
export interface ReviewModel {
  source: 'nyc' | 'uk' | 'tasks'
  beforeName: string
  afterName: string
  /** The main finding, shown as the page's lead line. */
  headline: { text: string; detail: string }
  figures: Figure[]
  /** Short 'how to read this' lines for first-time readers. */
  guide: string[]
  /** When the data was last fetched and how often the source publishes. */
  updated?: string
  summary: string
  highlights: Highlight[]
  groups: Group[]
  kindLabels: Record<string, string>
  ownerLabel: string
  ownerName?: (owner: string) => string
  items: ReviewItem[]
  /** 'schedule' keeps schedule order in the Gantt; 'list' follows the change list. */
  ganttOrder: 'list' | 'schedule'
  /** Pixels per calendar day. */
  dayWidth: number
  markers: Marker[]
  legend: LegendEntry[]
  itemNoun: string
  searchHint: string
  /** Wording for the per-item history table, where the source has one. */
  historyText?: {
    caption: string
    /** Column headings for the period, the date and the reason. */
    period: string
    date: string
    reason: string
    /** Screen-reader table caption, e.g. "completion by report". */
    tableCaption: string
  }
  /** What the dashed Gantt bars stand for, e.g. "baseline" or "January 2026 report". */
  dashedLabel: string
}

export interface Figure {
  label: string
  value: string
  tone?: 'late' | 'early'
  /** How this compares with the previous pair of reports. */
  note?: string
  /** Plain-language definition for first-time readers. */
  help?: string
}

export interface Highlight {
  label: string
  ids: string[]
  /** Show names, not just ids, in the link text. */
  named: boolean
}

export interface Group {
  id: string
  label: string
  tone: 'critical' | 'warning' | 'neutral' | 'positive'
  /** A tag every row in this group carries; the heading already says it. */
  implies?: string
}

export interface Marker {
  key: string
  label: string
  date: string
  tone: 'data' | 'baseline' | 'finish'
  side: 'left' | 'right'
}

export interface LegendEntry {
  key: 'baseline' | 'update' | 'critical' | 'design' | 'procurement' | 'construction'
  label: string
  /** Drawn in the pale fill used for bars without phase dates. */
  pale?: boolean
}

export type SegmentKind = 'design' | 'procurement' | 'construction'

export interface Bar {
  /** Null when only the finish is known; drawn as a marker. */
  start: string | null
  finish: string
  critical?: boolean
  segments?: { kind: SegmentKind; start: string; finish: string }[]
}

export interface DetailRow {
  label: string
  before: string | null
  after: string | null
  change?: { text: string; tone: 'late' | 'early' | 'neutral' }
}

export interface Callout {
  title: string
  text: string
  tone: 'normal' | 'warning' | 'muted'
}

export interface LinkList {
  title: string
  caption: string
  empty: string
  items: { id: string; label: string; name: string; delta: number | null }[]
}

export interface HistoryRow {
  period: string
  label: string
  completion: string | null
  actual: boolean
  phase: string | null
  change: number | null
  reason: string | null
  /** False for reports published before NYC collected reasons. */
  reasonsCollected: boolean
  inWindow: 'from' | 'to' | 'between' | null
}

export interface ReviewItem {
  id: string
  /** Short reference shown in monospace, e.g. "T08" or "DDC 4180". */
  label: string
  name: string
  owner: string
  /** Null for unchanged rows that only appear in the Gantt. */
  group: string | null
  kinds: string[]
  chips: Chip[]
  headerChips: Chip[]
  delta: number | null
  before?: Bar
  after?: Bar
  added: boolean
  removed: boolean
  order: number
  meta: string[]
  description?: string
  rows: DetailRow[]
  note: Callout | null
  links?: LinkList
  history?: HistoryRow[]
  search: string
}
