import { formatDate, formatDelta } from '../dates'
import { changeFrom, count, days, formatNumber, percent } from '../format'
import type { Chip } from '../labels'
import type { Bar, Callout, DetailRow, HistoryRow, ReviewItem, ReviewModel } from '../review'
import { compareUkReturns, ukHistory, ukStats, type UkChange, type UkComparison, type UkStats } from './compare'
import { deptName, ratingLabel, ratingName, ukPeriodLabel, ukProjectLabel, type UkDataset, type UkSnapshot } from './data'

export const UK_KIND_LABELS: Record<string, string> = {
  later: 'End date later',
  quotesOldDate: "Narrative gives last year's date",
  saysUnchanged: 'Narrative says unchanged, no date given',
  earlier: 'End date earlier',
  dateWithheld: 'End date no longer given',
  dateSet: 'End date first published',
  ratingChanged: 'Delivery confidence changed',
  added: 'Joined the portfolio',
  removed: 'Left the portfolio',
}

function bar(s: UkSnapshot | undefined): Bar | undefined {
  if (!s?.end) return undefined
  return s.start && s.start <= s.end ? { start: s.start, finish: s.end } : { start: null, finish: s.end }
}

const endText = (s?: UkSnapshot) => {
  if (!s) return null
  if (!s.end) return s.endNote ?? null
  const [low, high] = s.endRange ?? []
  return low || high ? `${formatDate(s.end)} (range ${low ? formatDate(low) : '?'} – ${high ? formatDate(high) : '?'})` : formatDate(s.end)
}

function chipsFor(c: UkChange): Chip[] {
  const chips: Chip[] = []
  if (c.kinds.includes('added')) chips.push({ text: 'Joined', tone: 'added' })
  if (c.kinds.includes('removed')) chips.push({ text: 'Left portfolio', tone: 'removed' })
  if (c.delta) chips.push({ text: `End ${formatDelta(c.delta)}`, tone: c.delta > 0 ? 'neutral' : 'positive', delta: c.delta })
  if (c.kinds.includes('quotesOldDate')) chips.push({ text: "Gives last year's date", tone: 'warning' })
  if (c.kinds.includes('saysUnchanged')) chips.push({ text: 'Says unchanged', tone: 'neutral' })
  if (c.kinds.includes('dateWithheld')) chips.push({ text: c.after?.endNote?.startsWith('Withheld') ? 'Date withheld' : 'No end date', tone: 'warning' })
  if (c.kinds.includes('dateSet')) chips.push({ text: 'Date published', tone: 'neutral' })
  if (c.kinds.includes('ratingChanged')) chips.push({ text: `${ratingName(c.before!.rating!.value)} → ${ratingName(c.after!.rating!.value)}`, tone: 'neutral' })
  return chips
}

function noteFor(c: UkChange, cmp: UkComparison): Callout | null {
  if (c.mismatches.length > 0) {
    const text = c.mismatches
      .map((m) => {
        const claim = m.quotesOldDate
          ? `says the end date did not change and gives ${formatDate(m.quoted!)}, last year's date`
          : 'says the end date did not change'
        return `The ${ukPeriodLabel(m.period)} ${claim}, but publishes ${formatDate(m.after)}: ${days(m.delta)} later than the ${formatDate(m.before)} in the ${ukPeriodLabel(m.previous)}.\n\nNarrative: “${m.sentence}”`
      })
      .join('\n\n')
    return { title: 'Narrative and date disagree', text, tone: c.group === 'mismatch' ? 'warning' : 'normal' }
  }
  const narrative = c.after?.narrative ?? c.before?.narrative
  if (!narrative) return null
  return { title: `Schedule narrative (${ukPeriodLabel(c.after ? cmp.to : cmp.from)})`, text: narrative, tone: 'normal' }
}

/** First sentence that talks about the end date, trimmed for the history table. */
function narrativeExcerpt(n: string | null): string | null {
  if (!n) return null
  const s = n.split(/(?<=[.;])\s+/).find((x) => /end[- ]?date/i.test(x)) ?? n
  return s.length > 140 ? `${s.slice(0, 139).trimEnd()}…` : s
}

function historyFor(ds: UkDataset, key: string, cmp: UkComparison): HistoryRow[] {
  return ukHistory(ds, key)
    .filter((h) => h.snapshot)
    .map(({ period, snapshot: s, change }) => ({
      period,
      label: ukPeriodLabel(period),
      completion: s!.end,
      actual: false,
      phase: null,
      change,
      reason: narrativeExcerpt(s!.narrative) ?? s!.endNote,
      reasonsCollected: true,
      inWindow: period === cmp.from ? 'from' : period === cmp.to ? 'to' : period > cmp.from && period < cmp.to ? 'between' : null,
    }))
}

function itemFor(ds: UkDataset, cmp: UkComparison, c: UkChange, order: number): ReviewItem {
  const b = c.before
  const a = c.after
  const p = c.project
  const latest = a ?? b!
  const cost = (s?: UkSnapshot) => (s?.wholeLifeCost != null ? `£${formatNumber(Math.round(s.wholeLifeCost))}m` : null)
  const rows: DetailRow[] = [
    {
      label: 'End date',
      before: endText(b),
      after: endText(a),
      change: c.delta ? { text: formatDelta(c.delta), tone: c.delta > 0 ? 'late' : 'early' } : undefined,
    },
    { label: 'Start date', before: b?.start ? formatDate(b.start) : null, after: a?.start ? formatDate(a.start) : null },
    {
      label: 'Delivery confidence',
      before: b?.rating ? ratingLabel(b.rating) : null,
      after: a?.rating ? ratingLabel(a.rating) : null,
      change: c.kinds.includes('ratingChanged') ? { text: 'Changed', tone: 'neutral' } : undefined,
    },
    { label: 'Whole-life cost', before: cost(b), after: cost(a) },
  ]
  const chips = chipsFor(c)
  return {
    id: c.key,
    label: ukProjectLabel(p),
    name: p.name,
    owner: p.dept,
    group: c.group,
    kinds: c.kinds,
    chips,
    headerChips: chips,
    delta: c.delta,
    before: bar(b),
    after: bar(a),
    added: !b,
    removed: !a,
    order,
    meta: [deptName(p.dept), p.category, latest.wholeLifeCost != null ? `£${formatNumber(Math.round(latest.wholeLifeCost))}m whole-life cost` : null].filter(
      (m): m is string => !!m,
    ),
    description: p.description ?? undefined,
    rows,
    note: noteFor(c, cmp),
    history: historyFor(ds, c.key, cmp),
    search: `${ukProjectLabel(p)} ${p.key} ${p.name} ${p.dept} ${p.category ?? ''} ${p.description ?? ''}`.toLowerCase(),
  }
}

export function buildUkSummary(cmp: UkComparison, s: UkStats, nameOf: (key: string) => string): string {
  const to = ukPeriodLabel(cmp.to)
  const from = ukPeriodLabel(cmp.from)
  const lines = [`${to} compared with the ${from} (UK Government Major Projects Portfolio, ${formatNumber(cmp.projectsAfter)} projects).`]

  if (s.slips.length === 0) lines.push('No project has a later end date than in the earlier return.')
  else {
    lines.push(
      `${formatNumber(s.slips.length)} projects now have a later end date (median ${days(s.medianSlip ?? 0)}). ` +
        `For ${formatNumber(s.mismatches.length)} of them (${percent(s.mismatches.length, s.slips.length)}), the department's schedule narrative says the end date did not change and still gives last year's date.`,
    )
  }
  if (s.mismatches.length > 0) {
    lines.push(`Largest of those: ${s.mismatches.slice(0, 3).map((c) => `${nameOf(c.key)} (+${days(c.delta ?? 0)})`).join('; ')}.`)
  }
  if (s.unquoted.length > 0) {
    lines.push(
      s.unquoted.length === 1
        ? 'One more says the end date did not change without giving a date; it is marked but not counted above.'
        : `Another ${formatNumber(s.unquoted.length)} say the end date did not change without giving a date; they are marked but not counted above.`,
    )
  }
  if (s.deptMismatch.length > 0) {
    lines.push(`By department: ${s.deptMismatch.slice(0, 3).map(([d, m, t]) => `${d} (${m} of ${t} later end dates)`).join(', ')}.`)
  }
  const other = [
    s.earlier.length ? `${formatNumber(s.earlier.length)} moved earlier` : null,
    s.noLongerDated ? `${formatNumber(s.noLongerDated)} no longer give an end date` : null,
    s.added ? `${formatNumber(s.added)} joined the portfolio` : null,
    s.removed ? `${formatNumber(s.removed)} left it` : null,
  ].filter((x): x is string => !!x)
  if (other.length > 0) {
    const last = other.pop()!
    lines.push(`Also: ${other.length ? `${other.join(', ')} and ${last}` : last}.`)
  }
  return lines.join('\n\n')
}

function previousMismatches(ds: UkDataset, from: string, now: UkStats): string | undefined {
  const prev = ds.periods[ds.periods.indexOf(from) - 1]
  if (!prev) return undefined
  const s = ukStats(compareUkReturns(ds, prev, from))
  return s.mismatches.length === 0
    ? `none in the ${ukPeriodLabel(from)}`
    : changeFrom(now.mismatches.length, now.slips.length, s.mismatches.length, s.slips.length, `in the ${ukPeriodLabel(from)}`)
}

export function ukReviewModel(ds: UkDataset, from: string, to: string): ReviewModel {
  const cmp = compareUkReturns(ds, from, to)
  const stats = ukStats(cmp)
  const nameOf = (key: string) => ds.projects.get(key)!.name
  const items = cmp.changes.map((c, i) => itemFor(ds, cmp, c, i))
  const year = to.slice(0, 4)

  return {
    source: 'uk',
    beforeName: ukPeriodLabel(from),
    afterName: ukPeriodLabel(to),
    headline: {
      text:
        stats.slips.length === 0
          ? 'No project has a later end date'
          : stats.mismatches.length === 0
            ? "No narrative gives last year's end date"
            : `In ${count(stats.mismatches.length, 'project')}, the narrative still gives last year's end date`,
      detail: `${ukPeriodLabel(to)} compared with the ${ukPeriodLabel(from)}.`,
    },
    figures: [
      { label: 'Projects in the return', value: formatNumber(cmp.projectsAfter) },
      { label: 'End date later', value: formatNumber(stats.slips.length), help: 'Projects whose end date in this return is later than in the previous year’s return.' },
      {
        label: "Narrative gives last year's date",
        value: `${formatNumber(stats.mismatches.length)} (${percent(stats.mismatches.length, stats.slips.length)})`,
        tone: stats.mismatches.length ? 'late' : undefined,
        note: previousMismatches(ds, from, stats),
        help: 'The department’s sentence about the end date still quotes last year’s date while the published date is later, so the two disagree. Each one is listed so you can read the wording.',
      },
      { label: 'Median slip', value: stats.medianSlip === null ? '—' : days(stats.medianSlip), help: 'Half the projects that finish later moved by more than this, half by less.' },
    ],
    guide: [
      'Each row is a project in the UK Government Major Projects Portfolio. Every year each department files an end date for its largest projects and a sentence explaining it.',
      'An end date is later when it moved compared with the previous return. Slip Ledger flags narratives that still quote last year’s date, where the sentence and the published date disagree.',
      'In the chart, the dashed bar is the previous return and the solid bar this one. Pick a project to read every return it appears in.',
    ],
    updated: `Data updated ${formatDate(ds.source.fetchedAt.slice(0, 10))}. Departments publish one return a year, and this page checks for a new one every week.`,
    summary: buildUkSummary(cmp, stats, nameOf),
    highlights: [{ label: 'Largest mismatches', ids: stats.mismatches.slice(0, 3).map((c) => c.key), named: true }].filter((h) => h.ids.length > 0),
    groups: [
      { id: 'mismatch', label: "Later, narrative gives last year's date", tone: 'warning', implies: "Gives last year's date" },
      { id: 'slip', label: 'Later', tone: 'critical' },
      { id: 'earlier', label: 'Earlier', tone: 'positive' },
      { id: 'other', label: 'Other changes', tone: 'neutral' },
    ],
    kindLabels: UK_KIND_LABELS,
    ownerLabel: 'Department',
    ownerName: deptName,
    items,
    ganttOrder: 'list',
    dayWidth: 0.3,
    markers: [{ key: 'data', label: `${ukPeriodLabel(to)} date`, date: `${year}-03-31`, tone: 'data', side: 'right' }],
    legend: [
      { key: 'baseline', label: ukPeriodLabel(from) },
      { key: 'update', label: ukPeriodLabel(to) },
    ],
    itemNoun: 'project',
    searchHint: 'Project, id or department',
    historyText: {
      caption: 'End date in every annual return this project appears in. The compared returns are highlighted.',
      period: 'Return',
      date: 'End date',
      reason: 'Narrative',
      tableCaption: 'end date by return',
    },
    dashedLabel: ukPeriodLabel(from),
  }
}
