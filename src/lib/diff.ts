import { computeCriticalPath, downstreamOf } from './criticalPath'
import { daysBetween, toDay } from './dates'
import type { ChangeKind, ImpactGroup, Schedule, ScheduleDiff, Task, TaskChange } from './types'

const IMPACT_ORDER: Record<ImpactGroup, number> = { finish: 0, critical: 1, other: 2 }

/**
 * How far a task's finish moved for reasons of its own, rather than because a
 * predecessor finished later. A task that starts the day after its latest
 * predecessor is treated as driven by it.
 */
export function ownSlip(before: Task, after: Task, updateById: Map<string, Task>): number {
  const startDelta = daysBetween(before.start, after.start)
  const finishDelta = daysBetween(before.finish, after.finish)
  const predFinishes = after.predecessors
    .map((p) => updateById.get(p))
    .filter((t): t is Task => t !== undefined)
    .map((t) => toDay(t.finish))
  if (predFinishes.length === 0) return finishDelta

  const drivenStart = Math.max(...predFinishes) + 1
  const afterStart = toDay(after.start)
  let explained = 0
  if (afterStart === drivenStart) {
    explained = startDelta
  } else if (startDelta > 0) {
    explained = Math.min(Math.max(drivenStart - toDay(before.start), 0), startDelta)
  }
  return finishDelta - explained
}

function sameSet(a: string[], b: string[]): { added: string[]; removed: string[] } {
  const sa = new Set(a)
  const sb = new Set(b)
  return { added: b.filter((x) => !sa.has(x)), removed: a.filter((x) => !sb.has(x)) }
}

export function diffSchedules(baseline: Schedule, update: Schedule): ScheduleDiff {
  const base = computeCriticalPath(baseline.tasks)
  const upd = computeCriticalPath(update.tasks)
  const finishDelta = daysBetween(base.projectFinish, upd.projectFinish)
  const baseById = new Map(baseline.tasks.map((t) => [t.id, t]))
  const updById = new Map(update.tasks.map((t) => [t.id, t]))
  const updOrder = new Map(update.tasks.map((t, i) => [t.id, i]))
  const baseOrder = new Map(baseline.tasks.map((t, i) => [t.id, i]))

  const sortDownstream = (ids: Set<string>, order: Map<string, number>) =>
    [...ids].sort((a, b) => order.get(a)! - order.get(b)!)

  const changes: TaskChange[] = []

  for (const after of update.tasks) {
    const before = baseById.get(after.id)
    const kinds: ChangeKind[] = []
    const isCritical = upd.critical.has(after.id)
    const wasCritical = before ? base.critical.has(before.id) : false
    let startDelta: number | null = null
    let finishDelta_: number | null = null
    let durationDelta: number | null = null
    let preds = { added: [] as string[], removed: [] as string[] }
    let slip: number | null = null
    let unexplained = false

    if (!before) {
      kinds.push('added')
    } else {
      startDelta = daysBetween(before.start, after.start)
      finishDelta_ = daysBetween(before.finish, after.finish)
      durationDelta = after.duration - before.duration
      preds = sameSet(before.predecessors, after.predecessors)
      if (startDelta !== 0) kinds.push('startMoved')
      if (finishDelta_ !== 0) kinds.push('finishMoved')
      if (durationDelta !== 0) kinds.push('durationChanged')
      if (preds.added.length > 0 || preds.removed.length > 0) kinds.push('predecessorsChanged')
      if (isCritical && !wasCritical) kinds.push('nowCritical')
      if (!isCritical && wasCritical) kinds.push('noLongerCritical')
      slip = ownSlip(before, after, updById)
      unexplained = slip !== 0 && !after.note?.trim()
    }
    if (kinds.length === 0) continue

    const drives = isCritical && finishDelta > 0 && (before ? (slip ?? 0) > 0 : true)
    const impact: ImpactGroup = drives ? 'finish' : isCritical || wasCritical ? 'critical' : 'other'

    changes.push({
      id: after.id,
      name: after.name,
      owner: after.owner,
      kinds,
      before,
      after,
      startDelta,
      finishDelta: finishDelta_,
      durationDelta,
      predecessorsAdded: preds.added,
      predecessorsRemoved: preds.removed,
      wasCritical,
      isCritical,
      ownSlip: slip,
      unexplained,
      impact,
      affectedSuccessors: sortDownstream(downstreamOf(after.id, upd.successors), updOrder),
    })
  }

  for (const before of baseline.tasks) {
    if (updById.has(before.id)) continue
    const wasCritical = base.critical.has(before.id)
    changes.push({
      id: before.id,
      name: before.name,
      owner: before.owner,
      kinds: ['removed'],
      before,
      startDelta: null,
      finishDelta: null,
      durationDelta: null,
      predecessorsAdded: [],
      predecessorsRemoved: [],
      wasCritical,
      isCritical: false,
      ownSlip: null,
      unexplained: false,
      impact: wasCritical ? 'critical' : 'other',
      affectedSuccessors: sortDownstream(downstreamOf(before.id, base.successors), baseOrder),
    })
  }

  changes.sort((a, b) => {
    const g = IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact]
    if (g !== 0) return g
    if (a.impact === 'finish') {
      const s = driverWeight(b) - driverWeight(a)
      if (s !== 0) return s
    }
    return a.id.localeCompare(b.id, undefined, { numeric: true })
  })

  return {
    baseline,
    update,
    changes,
    changeById: new Map(changes.map((c) => [c.id, c])),
    baselineFinish: base.projectFinish,
    updateFinish: upd.projectFinish,
    finishDelta,
    baselineCritical: base.critical,
    updateCritical: upd.critical,
    baselineFloat: base.totalFloat,
    updateFloat: upd.totalFloat,
  }
}

/** Ranks finish drivers: largest own slip first, added tasks by their duration. */
export function driverWeight(c: TaskChange): number {
  if (c.kinds.includes('added')) return c.after?.duration ?? 0
  return c.ownSlip ?? 0
}
