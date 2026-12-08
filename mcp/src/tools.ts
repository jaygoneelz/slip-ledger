import { computeCriticalPath } from '../../src/lib/criticalPath'
import { daysBetween } from '../../src/lib/dates'
import { diffSchedules } from '../../src/lib/diff'
import { compareNycPeriods, firstReasonPeriod, nycStats, projectHistory, type NycChange, type NycComparison } from '../../src/lib/nyc/compare'
import { agencyName, periodLabel, projectLabel, shortReason, type NycDataset } from '../../src/lib/nyc/data'
import { buildNycSummary } from '../../src/lib/nyc/review'
import { parseScheduleFile } from '../../src/lib/parse'
import { compareUkReturns, ukStats } from '../../src/lib/uk/compare'
import { deptName, ukPeriodLabel, ukProjectLabel, type UkDataset } from '../../src/lib/uk/data'
import { buildUkSummary } from '../../src/lib/uk/review'
import { buildImpactSummary } from '../../src/lib/summary'

export class ToolInputError extends Error {}

/** Every answer carries where the numbers came from. */
function sourceOf(ds: NycDataset) {
  return {
    dataset: ds.source.name,
    publisher: ds.source.publisher,
    links: ds.source.datasets,
    snapshot: ds.source.fetchedAt,
  }
}

function resolvePeriod(ds: NycDataset, value: string | undefined, fallback: string): string {
  if (!value) return fallback
  const v = value.trim()
  if (ds.periods.includes(v)) return v
  const byLabel = ds.periods.find((p) => periodLabel(p).toLowerCase() === v.toLowerCase())
  if (byLabel) return byLabel
  throw new ToolInputError(`Unknown report "${value}". Available: ${ds.periods.map((p) => `${p} (${periodLabel(p)})`).join(', ')}`)
}

function comparison(ds: NycDataset, from?: string, to?: string): NycComparison {
  const latest = ds.periods[ds.periods.length - 1]!
  const t = resolvePeriod(ds, to, latest)
  const prev = ds.periods[ds.periods.indexOf(t) - 1]
  if (!prev && !from) throw new ToolInputError(`${periodLabel(t)} is the first report; there is nothing earlier to compare with.`)
  const f = resolvePeriod(ds, from, prev!)
  if (f >= t) throw new ToolInputError('"from" must be an earlier report than "to".')
  return compareNycPeriods(ds, f, t)
}

function brief(c: NycChange) {
  return {
    id: c.key,
    project: `${projectLabel(c.project)} ${c.project.name}`,
    agency: c.project.agency,
    borough: c.project.borough,
    phase: c.after?.phase ?? c.before?.phase ?? null,
    completionBefore: c.before?.completion ?? null,
    completionAfter: c.after?.completion ?? null,
    daysMoved: c.delta,
    reasons: c.reasons.map((r) => ({ report: periodLabel(r.period), reason: shortReason(r.reason) })),
    changes: c.kinds,
  }
}

export function listReports(ds: NycDataset) {
  const reasonsFrom = firstReasonPeriod(ds)
  return {
    reports: ds.periods.map((p) => ({
      id: p,
      label: periodLabel(p),
      projects: ds.byPeriod.get(p)?.size ?? 0,
      reasonsRecorded: reasonsFrom !== null && p >= reasonsFrom,
    })),
    note: reasonsFrom
      ? `Agencies only started recording reasons for changed forecasts in the ${periodLabel(reasonsFrom)} report.`
      : 'No reasons are recorded in this snapshot.',
    source: sourceOf(ds),
  }
}

export function compareReports(ds: NycDataset, args: { from?: string; to?: string; agency?: string }) {
  const cmp = comparison(ds, args.from, args.to)
  const inAgency = (key: string) => ds.projects.get(key)?.agency.toLowerCase() === args.agency!.toLowerCase()
  const scoped: NycComparison = args.agency
    ? {
        ...cmp,
        changes: cmp.changes.filter((c) => inAgency(c.key)),
        projectsAfter: [...(ds.byPeriod.get(cmp.to)?.keys() ?? [])].filter(inAgency).length,
      }
    : cmp
  if (args.agency && scoped.changes.length === 0 && ![...ds.projects.values()].some((p) => p.agency.toLowerCase() === args.agency!.toLowerCase())) {
    throw new ToolInputError(`Unknown agency "${args.agency}". Known: ${[...new Set([...ds.projects.values()].map((p) => p.agency))].sort().join(', ')}`)
  }
  const s = nycStats(scoped)
  const nameOf = (key: string) => {
    const p = ds.projects.get(key)!
    return `${projectLabel(p)} ${p.name}`
  }
  return {
    from: periodLabel(cmp.from),
    to: periodLabel(cmp.to),
    agency: args.agency ? agencyName(args.agency.toUpperCase()) : 'All agencies',
    reasonsKnown: cmp.reasonsKnown,
    counts: {
      projectsInLaterReport: scoped.projectsAfter,
      finishingLater: s.slips.length,
      laterWithNoReason: cmp.reasonsKnown ? s.silent.length : null,
      finishingEarlier: s.earlier.length,
      medianSlipDays: s.medianSlip,
      reachedCompletion: s.completed,
      changedPhase: s.phaseChanged,
      addedToDashboard: s.added,
      droppedFromDashboard: s.removed,
    },
    topReasons: s.reasonCounts.slice(0, 5).map(([r, n]) => ({ reason: shortReason(r), projects: n })),
    agenciesByUnexplainedSlips: s.agencySilent.slice(0, 8).map(([a, silent, total]) => ({ agency: a, unexplained: silent, slips: total })),
    summary: args.agency ? undefined : buildNycSummary(cmp, s, nameOf),
    source: sourceOf(ds),
  }
}

export function findSlips(
  ds: NycDataset,
  args: { from?: string; to?: string; agency?: string; borough?: string; reasonGiven?: 'yes' | 'no' | 'any'; minDays?: number; limit?: number },
) {
  const cmp = comparison(ds, args.from, args.to)
  if (args.reasonGiven === 'no' && !cmp.reasonsKnown) {
    throw new ToolInputError(`Reasons were not recorded for the whole window ${periodLabel(cmp.from)}–${periodLabel(cmp.to)}, so "no reason" can't be judged. Pick reports from ${cmp.reasonsFrom ? periodLabel(cmp.reasonsFrom) : 'later'} onwards.`)
  }
  const groups =
    args.reasonGiven === 'no' ? ['silentSlip'] : args.reasonGiven === 'yes' ? ['explainedSlip'] : ['silentSlip', 'explainedSlip', 'unrecordedSlip']
  const eq = (a: string | null | undefined, b?: string) => !b || (a ?? '').toLowerCase() === b.toLowerCase()
  const matches = cmp.changes
    .filter((c) => groups.includes(c.group) && eq(c.project.agency, args.agency) && eq(c.project.borough, args.borough) && (c.delta ?? 0) >= (args.minDays ?? 1))
    .sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))
  const limit = Math.min(Math.max(args.limit ?? 20, 1), 100)
  return {
    from: periodLabel(cmp.from),
    to: periodLabel(cmp.to),
    reasonsKnown: cmp.reasonsKnown,
    total: matches.length,
    showing: Math.min(limit, matches.length),
    projects: matches.slice(0, limit).map(brief),
    source: sourceOf(ds),
  }
}

export function searchProjects(ds: NycDataset, args: { query: string; limit?: number }) {
  const q = args.query.trim().toLowerCase()
  if (!q) throw new ToolInputError('Give a search term: a project name, id (e.g. "DDC 4180"), agency or borough.')
  const latest = (key: string) => [...ds.periods].reverse().find((p) => ds.byPeriod.get(p)?.has(key))
  const hits = [...ds.projects.values()].filter((p) =>
    `${projectLabel(p)} ${p.key} ${p.name} ${p.borough ?? ''} ${p.description ?? ''}`.toLowerCase().includes(q),
  )
  const limit = Math.min(Math.max(args.limit ?? 15, 1), 50)
  return {
    total: hits.length,
    projects: hits.slice(0, limit).map((p) => {
      const period = latest(p.key)
      const s = period ? ds.byPeriod.get(period)!.get(p.key)! : null
      return {
        id: p.key,
        project: `${projectLabel(p)} ${p.name}`,
        agency: agencyName(p.agency),
        borough: p.borough,
        latestReport: period ? periodLabel(period) : null,
        phase: s?.phase ?? null,
        completion: s?.completion ?? null,
        completionIsActual: s?.actual ?? false,
      }
    }),
    source: sourceOf(ds),
  }
}

function findProject(ds: NycDataset, ref: string) {
  const r = ref.trim().toLowerCase().replace(/\s+/g, ' ')
  const direct = [...ds.projects.values()].find((p) => p.key.toLowerCase() === r.replace(' ', '-') || projectLabel(p).toLowerCase() === r)
  if (direct) return direct
  const byName = [...ds.projects.values()].filter((p) => p.name.toLowerCase().includes(r))
  if (byName.length === 1) return byName[0]!
  if (byName.length > 1) {
    throw new ToolInputError(`"${ref}" matches ${byName.length} projects, e.g. ${byName.slice(0, 5).map((p) => `${projectLabel(p)} ${p.name}`).join('; ')}. Use the id.`)
  }
  throw new ToolInputError(`No project matches "${ref}". Try search_projects first.`)
}

export function projectHistoryTool(ds: NycDataset, args: { project: string }) {
  const p = findProject(ds, args.project)
  const reasonsFrom = firstReasonPeriod(ds)
  const rows = projectHistory(ds, p.key).filter((h) => h.snapshot)
  const first = rows.find((h) => h.snapshot!.completion)
  const last = [...rows].reverse().find((h) => h.snapshot!.completion)
  const totalDrift = first && last ? daysBetween(first.snapshot!.completion!, last.snapshot!.completion!) : null
  return {
    id: p.key,
    project: `${projectLabel(p)} ${p.name}`,
    agency: agencyName(p.agency),
    borough: p.borough,
    description: p.description?.replace(/\r\n?/g, ' ').trim() ?? null,
    totalDriftDays: totalDrift,
    history: rows.map(({ period, snapshot: s }) => ({
      report: periodLabel(period),
      phase: s!.phase,
      completion: s!.completion,
      completionIsActual: s!.actual,
      daysMovedSincePreviousReport: s!.variance,
      reason: s!.reason ? shortReason(s!.reason) : null,
      reasonsCollected: reasonsFrom !== null && period >= reasonsFrom,
      budget: s!.budget,
    })),
    source: sourceOf(ds),
  }
}

export function compareScheduleFiles(baseline: { text: string; name: string }, update: { text: string; name: string }) {
  const b = parseScheduleFile(baseline.text, baseline.name)
  const u = parseScheduleFile(update.text, update.name)
  const diff = diffSchedules(b, u)
  const cp = computeCriticalPath(u.tasks)
  return {
    baselineFinish: diff.baselineFinish,
    updateFinish: diff.updateFinish,
    finishDeltaDays: diff.finishDelta,
    drivers: diff.changes.filter((c) => c.impact === 'finish').map((c) => ({ id: c.id, name: c.name, owner: c.owner, ownSlipDays: c.ownSlip, added: c.kinds.includes('added') })),
    newlyCritical: diff.changes.filter((c) => c.kinds.includes('nowCritical')).map((c) => c.id),
    noLongerCritical: diff.changes.filter((c) => c.kinds.includes('noLongerCritical')).map((c) => c.id),
    unexplainedMoves: diff.changes.filter((c) => c.unexplained).map((c) => ({ id: c.id, name: c.name, ownSlipDays: c.ownSlip })),
    criticalPath: cp.order.filter((id) => cp.critical.has(id)),
    changes: diff.changes.map((c) => ({
      id: c.id,
      name: c.name,
      impact: c.impact,
      kinds: c.kinds,
      startDelta: c.startDelta,
      finishDelta: c.finishDelta,
      durationDelta: c.durationDelta,
      predecessorsAdded: c.predecessorsAdded,
      predecessorsRemoved: c.predecessorsRemoved,
    })),
    summary: buildImpactSummary(diff),
    note: 'Calendar days, finish-to-start links. Critical path uses the scheduled dates as early dates and a backward pass for total float.',
  }
}

function ukReturn(ds: UkDataset, value: string | undefined, fallback: string): string {
  if (!value) return fallback
  const v = value.trim().toLowerCase()
  const hit = ds.periods.find((p) => p === v || ukPeriodLabel(p).toLowerCase() === v || ukPeriodLabel(p).toLowerCase() === `${v} return`)
  if (hit) return hit
  throw new ToolInputError(`Unknown return "${value}". Available: ${ds.periods.map((p) => `${p} (${ukPeriodLabel(p)})`).join(', ')}`)
}

export function compareUkReturnsTool(ds: UkDataset, args: { from?: string; to?: string; department?: string; limit?: number }) {
  const to = ukReturn(ds, args.to, ds.periods[ds.periods.length - 1]!)
  const prev = ds.periods[ds.periods.indexOf(to) - 1]
  if (!prev && !args.from) throw new ToolInputError(`${ukPeriodLabel(to)} is the first return; there is nothing earlier to compare with.`)
  const from = ukReturn(ds, args.from, prev!)
  if (from >= to) throw new ToolInputError('"from" must be an earlier return than "to".')

  const dept = args.department?.trim().toUpperCase()
  if (dept && ![...ds.projects.values()].some((p) => p.dept === dept)) {
    throw new ToolInputError(`Unknown department "${args.department}". Known: ${[...new Set([...ds.projects.values()].map((p) => p.dept))].sort().join(', ')}`)
  }
  const full = compareUkReturns(ds, from, to)
  const cmp = dept ? { ...full, changes: full.changes.filter((c) => c.project.dept === dept) } : full
  const s = ukStats(cmp)
  const limit = Math.min(Math.max(args.limit ?? 25, 1), 100)
  return {
    from: ukPeriodLabel(from),
    to: ukPeriodLabel(to),
    department: dept ? deptName(dept) : 'All departments',
    counts: {
      endDateLater: s.slips.length,
      laterNarrativeGivesLastYearsDate: s.mismatches.length,
      endDateEarlier: s.earlier.length,
      medianSlipDays: s.medianSlip,
      noLongerGiveEndDate: s.noLongerDated,
      joinedPortfolio: s.added,
      leftPortfolio: s.removed,
    },
    mismatches: s.mismatches.slice(0, limit).map((c) => ({
      id: c.key,
      project: `${ukProjectLabel(c.project)} ${c.project.name}`,
      department: deptName(c.project.dept),
      daysMoved: c.delta,
      evidence: c.mismatches.map((m) => ({
        return: ukPeriodLabel(m.period),
        previousReturn: ukPeriodLabel(m.previous),
        publishedEndBefore: m.before,
        publishedEndAfter: m.after,
        narrativeSentence: m.sentence,
        dateGivenInNarrative: m.quoted,
      })),
    })),
    unquotedClaims: s.unquoted.length,
    largestSlips: s.slips.slice(0, limit).map((c) => ({
      id: c.key,
      project: `${ukProjectLabel(c.project)} ${c.project.name}`,
      department: c.project.dept,
      daysMoved: c.delta,
      narrativeGivesLastYearsDate: c.group === 'mismatch',
    })),
    summary: dept ? undefined : buildUkSummary(cmp, s, (key) => ds.projects.get(key)!.name),
    source: { dataset: ds.source.name, publisher: ds.source.publisher, links: ds.source.datasets, snapshot: ds.source.fetchedAt },
  }
}
