import { formatDate, formatDelta, toDay } from '../dates'
import { changeFrom, count, days, formatMoney, formatNumber, percent } from '../format'
import type { Chip } from '../labels'
import type { Bar, Callout, DetailRow, HistoryRow, ReviewItem, ReviewModel } from '../review'
import { compareNycPeriods, nycStats, projectHistory, type NycChange, type NycComparison, type NycStats } from './compare'
import { agencyName, periodLabel, projectLabel, shortReason, type NycDataset, type NycSnapshot } from './data'

export const NYC_KIND_LABELS: Record<string, string> = {
  slipped: 'Completion later',
  noReason: 'No reason given',
  earlier: 'Completion earlier',
  phaseChanged: 'Phase changed',
  completed: 'Completed',
  added: 'Added to dashboard',
  removed: 'Dropped from dashboard',
  dateWithdrawn: 'Completion date withdrawn',
  dateSet: 'Completion date first set',
}

const SHORT_PHASE: Record<string, string> = {
  'Pre-Design': 'Pre-design',
  'Construction Procurement': 'Procurement',
  'Close-out': 'Close-out',
}
const shortPhase = (p: string | null) => (p ? (SHORT_PHASE[p] ?? p) : '—')

export function snapshotBar(s: NycSnapshot | undefined): Bar | undefined {
  if (!s) return undefined
  const finish = s.completion ?? s.construction[1] ?? s.currentPhase[1]
  if (!finish) return undefined
  const start = s.design[0] ?? s.procurement[0] ?? s.construction[0] ?? s.currentPhase[0]
  const forecastEnd = (phase: string) => (s.phase === phase ? s.currentPhase[1] : null)
  const ranges = [
    ['design', s.design[0], s.design[1] ?? forecastEnd('Design')],
    ['procurement', s.procurement[0], s.procurement[1] ?? forecastEnd('Construction Procurement')],
    ['construction', s.construction[0], s.construction[1] ?? finish],
  ] as const
  const segments = ranges
    .filter(([, a, b]) => a && b && toDay(b) >= toDay(a))
    .map(([kind, a, b]) => ({ kind, start: a!, finish: b! }))
  if (!start || toDay(start) > toDay(finish)) return { start: null, finish }
  return { start, finish, segments }
}

function chipsFor(c: NycChange): Chip[] {
  const chips: Chip[] = []
  if (c.kinds.includes('added')) chips.push({ text: 'Added', tone: 'added' })
  if (c.kinds.includes('removed')) chips.push({ text: 'Dropped off', tone: 'removed' })
  if (c.delta) chips.push({ text: `Completion ${formatDelta(c.delta)}`, tone: c.delta > 0 ? 'neutral' : 'positive', delta: c.delta })
  if (c.kinds.includes('noReason')) chips.push({ text: 'No reason', tone: 'warning' })
  if (c.reasons.length > 0) chips.push({ text: shortReason(c.reasons[c.reasons.length - 1]!.reason), tone: 'neutral' })
  if (c.kinds.includes('phaseChanged')) chips.push({ text: `${shortPhase(c.before!.phase)} → ${shortPhase(c.after!.phase)}`, tone: 'neutral' })
  if (c.kinds.includes('completed')) chips.push({ text: 'Completed', tone: 'positive' })
  if (c.kinds.includes('dateWithdrawn')) chips.push({ text: 'Date withdrawn', tone: 'warning' })
  if (c.kinds.includes('dateSet')) chips.push({ text: 'Date first set', tone: 'neutral' })
  return chips
}

const fmt = (d: string | null | undefined) => (d ? formatDate(d) : null)

function rangeRow(label: string, phase: string, b?: NycSnapshot, a?: NycSnapshot): DetailRow[] {
  const pick = (s: NycSnapshot) => (phase === 'Design' ? s.design : phase === 'Construction Procurement' ? s.procurement : s.construction)
  const text = (s?: NycSnapshot) => {
    if (!s) return null
    const [start, end] = pick(s)
    if (!start && !end) return null
    return `${fmt(start) ?? 'Start not recorded'} – ${fmt(end) ?? (s.phase === phase ? 'in progress' : 'end not recorded')}`
  }
  const before = text(b)
  const after = text(a)
  if (!before && !after) return []
  return [{ label, before, after, change: before !== after && before && after ? { text: 'Changed', tone: 'neutral' } : undefined }]
}

function noteFor(c: NycChange, cmp: NycComparison): Callout | null {
  const window = `between the ${periodLabel(cmp.from)} and ${periodLabel(cmp.to)} reports`
  if (c.group === 'silentSlip') {
    return {
      title: 'Reason for change',
      text: `Forecast completion moved ${days(c.delta ?? 0)} later ${window}, and the agency recorded no reason.`,
      tone: 'warning',
    }
  }
  if (c.reasons.length > 0) {
    return {
      title: 'Reason for change',
      text: c.reasons.map((r) => `${periodLabel(r.period)}: ${shortReason(r.reason)}`).join('\n'),
      tone: 'normal',
    }
  }
  if (c.group === 'unrecordedSlip') {
    return {
      title: 'Reason for change',
      text: `NYC started recording reasons in ${cmp.reasonsFrom ? periodLabel(cmp.reasonsFrom) : 'a later report'}, so this window can't say whether one was given.`,
      tone: 'muted',
    }
  }
  return null
}

function historyFor(ds: NycDataset, key: string, cmp: NycComparison): HistoryRow[] {
  const from = cmp.reasonsFrom
  return projectHistory(ds, key)
    .filter((h) => h.snapshot)
    .map(({ period, snapshot: s }) => ({
      period,
      label: periodLabel(period),
      completion: s!.completion,
      actual: s!.actual,
      phase: s!.phase,
      change: s!.variance,
      reason: s!.reason ? shortReason(s!.reason) : null,
      reasonsCollected: from !== null && period >= from,
      inWindow: period === cmp.from ? 'from' : period === cmp.to ? 'to' : period > cmp.from && period < cmp.to ? 'between' : null,
    }))
}

function itemFor(ds: NycDataset, cmp: NycComparison, c: NycChange, order: number): ReviewItem {
  const b = c.before
  const a = c.after
  const p = c.project
  const latest = a ?? b!
  const completion = (s?: NycSnapshot) => (s?.completion ? `${formatDate(s.completion)}${s.actual ? ' (actual)' : ''}` : null)
  const rows: DetailRow[] = [
    {
      label: 'Completion',
      before: completion(b),
      after: completion(a),
      change: c.delta ? { text: formatDelta(c.delta), tone: c.delta > 0 ? 'late' : 'early' } : undefined,
    },
    {
      label: 'Phase',
      before: b?.phase ?? null,
      after: a?.phase ?? null,
      change: c.kinds.includes('phaseChanged') ? { text: 'Moved on', tone: 'neutral' } : undefined,
    },
    {
      label: 'Current phase ends',
      before: fmt(b?.currentPhase[1]) ?? null,
      after: fmt(a?.currentPhase[1]) ?? null,
      change:
        b?.currentPhase[1] && a?.currentPhase[1] && b.phase === a.phase && b.currentPhase[1] !== a.currentPhase[1]
          ? (() => {
              const d = toDay(a.currentPhase[1]!) - toDay(b.currentPhase[1]!)
              return { text: formatDelta(d), tone: d > 0 ? ('late' as const) : ('early' as const) }
            })()
          : undefined,
    },
    ...rangeRow('Design', 'Design', b, a),
    ...rangeRow('Procurement', 'Construction Procurement', b, a),
    ...rangeRow('Construction', 'Construction', b, a),
    { label: 'Budget', before: formatMoney(b?.budget ?? null), after: formatMoney(a?.budget ?? null) },
  ]
  const headerChips = chipsFor(c)
  return {
    id: c.key,
    label: projectLabel(p),
    name: p.name,
    owner: p.agency,
    group: c.group,
    kinds: c.kinds,
    chips: headerChips,
    headerChips,
    delta: c.delta,
    before: snapshotBar(b),
    after: snapshotBar(a),
    added: !b,
    removed: !a,
    order,
    meta: [agencyName(p.agency), p.borough, latest.budget ? `${formatMoney(latest.budget)} budget` : null].filter((m): m is string => !!m),
    description: p.description?.replace(/\r\n?/g, '\n') ?? undefined,
    rows,
    note: noteFor(c, cmp),
    history: historyFor(ds, c.key, cmp),
    search: `${projectLabel(p)} ${p.name} ${p.agency} ${p.borough ?? ''} ${p.description ?? ''}`.toLowerCase(),
  }
}

export function buildNycSummary(cmp: NycComparison, s: NycStats, nameOf: (key: string) => string): string {
  const lines: string[] = []
  const to = periodLabel(cmp.to)
  const from = periodLabel(cmp.from)
  lines.push(
    `${to} report compared with ${from} (NYC Capital Projects Dashboard, ${formatNumber(cmp.projectsAfter)} projects with a published schedule).`,
  )

  if (s.slips.length === 0) {
    lines.push('No project is forecast to finish later than in the earlier report.')
  } else {
    const med = s.medianSlip ?? 0
    let slipLine = `${formatNumber(s.slips.length)} projects are now forecast to finish later (median ${days(med)}).`
    if (cmp.reasonsKnown) {
      slipLine += ` ${formatNumber(s.silent.length)} of them (${percent(s.silent.length, s.slips.length)}) have no reason recorded for the change.`
    } else {
      slipLine += ` NYC only started recording reasons in ${cmp.reasonsFrom ? periodLabel(cmp.reasonsFrom) : 'a later report'}, so this window can't separate explained from unexplained slips.`
    }
    lines.push(slipLine)
  }

  if (s.silent.length > 0) {
    const top = s.silent.slice(0, 3).map((c) => `${nameOf(c.key)} (+${days(c.delta ?? 0)})`)
    lines.push(`Largest unexplained slips: ${top.join('; ')}.`)
  }

  if (s.reasonCounts.length > 0) {
    lines.push(`Most common reasons given: ${s.reasonCounts.slice(0, 3).map(([r, n]) => `${shortReason(r).toLowerCase()} (${n})`).join(', ')}.`)
  }

  const agencies = s.agencySilent.filter(([, silent]) => silent > 0).slice(0, 3)
  if (agencies.length > 0) {
    lines.push(`Agencies with the most unexplained slips: ${agencies.map(([a, silent, total]) => `${a} (${silent} of ${total} slips)`).join(', ')}.`)
  }

  const other = [
    s.earlier.length ? `${formatNumber(s.earlier.length)} moved earlier` : null,
    s.completed ? `${formatNumber(s.completed)} reached completion` : null,
    s.phaseChanged ? `${formatNumber(s.phaseChanged)} moved to a new phase` : null,
    s.added ? `${formatNumber(s.added)} were added to the dashboard` : null,
    s.removed ? `${formatNumber(s.removed)} dropped off it` : null,
  ].filter((x): x is string => !!x)
  if (other.length > 0) {
    const last = other.pop()!
    lines.push(`Also: ${other.length ? `${other.join(', ')} and ${last}` : last}.`)
  }
  return lines.join('\n\n')
}

function previousSilent(ds: NycDataset, from: string, now: NycStats): string | undefined {
  const prev = ds.periods[ds.periods.indexOf(from) - 1]
  if (!prev) return undefined
  const cmp = compareNycPeriods(ds, prev, from)
  if (!cmp.reasonsKnown) return undefined
  const s = nycStats(cmp)
  return changeFrom(now.silent.length, now.slips.length, s.silent.length, s.slips.length, `in the ${periodLabel(from)} report`)
}

export function nycReviewModel(ds: NycDataset, from: string, to: string): ReviewModel {
  const cmp = compareNycPeriods(ds, from, to)
  const stats = nycStats(cmp)
  const items = cmp.changes.map((c, i) => itemFor(ds, cmp, c, i))
  const nameOf = (key: string) => {
    const p = ds.projects.get(key)!
    return `${projectLabel(p)} ${p.name}`
  }
  const latestDataDate = [...(ds.byPeriod.get(to)?.values() ?? [])].reduce<string | null>(
    (m, s) => (s.dataDate && (!m || s.dataDate > m) ? s.dataDate : m),
    null,
  )

  return {
    source: 'nyc',
    beforeName: `${periodLabel(from)} report`,
    afterName: `${periodLabel(to)} report`,
    headline: {
      text:
        stats.slips.length === 0
          ? 'No project is forecast to finish later'
          : !cmp.reasonsKnown
            ? `${count(stats.slips.length, 'project')} now forecast to finish later`
            : stats.silent.length === 0
              ? 'Every project that slipped gave a reason'
              : `${count(stats.silent.length, 'project')} slipped with no reason given`,
      detail: `${periodLabel(to)} report compared with ${periodLabel(from)}.`,
    },
    figures: [
      { label: 'Projects reported', value: formatNumber(cmp.projectsAfter) },
      { label: 'Finishing later', value: formatNumber(stats.slips.length), help: 'Projects whose forecast completion date is later than in the earlier report.' },
      cmp.reasonsKnown
        ? {
            label: 'Later, no reason given',
            value: `${formatNumber(stats.silent.length)} (${percent(stats.silent.length, stats.slips.length)})`,
            tone: stats.silent.length ? 'late' : undefined,
            note: previousSilent(ds, from, stats),
            help: 'Of the projects finishing later, those where the agency left the delay reason blank. NYC began collecting reasons in January 2024.',
          }
        : { label: 'Later, no reason given', value: 'Not recorded', help: 'NYC began collecting delay reasons in January 2024, so this pair of reports has none.' },
      { label: 'Median slip', value: stats.medianSlip === null ? '—' : days(stats.medianSlip), help: 'Half the projects that finish later moved by more than this, half by less.' },
    ],
    guide: [
      'Each row is a New York City capital project. Slip Ledger lines up two of the city’s published reports and shows what changed between them.',
      'A project has slipped when its forecast completion date moved later. Agencies are asked for a reason for each delay; “no reason given” means that field was left blank.',
      'In the chart, the dashed bar is the earlier report and the solid bar the later one, coloured by phase. Pick a project to see every report it appears in.',
    ],
    updated: `Data updated ${formatDate(ds.source.fetchedAt.slice(0, 10))}. NYC publishes a new report three times a year, and this page checks for one every week.`,
    summary: buildNycSummary(cmp, stats, nameOf),
    highlights: [{ label: 'Largest unexplained slips', ids: stats.silent.slice(0, 3).map((c) => c.key), named: true }].filter((h) => h.ids.length > 0),
    groups: [
      { id: 'silentSlip', label: 'Later, no reason given', tone: 'warning', implies: 'No reason' },
      { id: 'explainedSlip', label: 'Later, reason given', tone: 'critical' },
      { id: 'unrecordedSlip', label: 'Later, before reasons were recorded', tone: 'critical' },
      { id: 'earlier', label: 'Earlier', tone: 'positive' },
      { id: 'other', label: 'Other changes', tone: 'neutral' },
    ],
    kindLabels: NYC_KIND_LABELS,
    ownerLabel: 'Agency',
    ownerName: agencyName,
    items,
    ganttOrder: 'list',
    dayWidth: 0.3,
    markers: latestDataDate ? [{ key: 'data', label: `${periodLabel(to)} data`, date: latestDataDate, tone: 'data', side: 'right' }] : [],
    legend: [
      { key: 'baseline', label: `${periodLabel(from)} report` },
      { key: 'update', label: `${periodLabel(to)}, no phase dates`, pale: true },
      { key: 'design', label: 'Design' },
      { key: 'procurement', label: 'Procurement' },
      { key: 'construction', label: 'Construction' },
    ],
    itemNoun: 'project',
    searchHint: 'Project, id, agency or borough',
    historyText: {
      caption: 'Completion date in every report this project appears in. The compared reports are highlighted.',
      period: 'Report',
      date: 'Completion',
      reason: 'Reason given',
      tableCaption: 'completion by report',
    },
    dashedLabel: `${periodLabel(from)} report`,
  }
}
