import { fromDay, toDay } from './dates'
import type { Task } from './types'

export class ScheduleLogicError extends Error {}

export interface CriticalPathResult {
  projectFinish: string
  /** Total float in calendar days, keyed by task id. */
  totalFloat: Map<string, number>
  critical: Set<string>
  successors: Map<string, string[]>
  /** Task ids in dependency order (predecessors first). */
  order: string[]
}

export function buildSuccessors(tasks: Task[]): Map<string, string[]> {
  const ids = new Set(tasks.map((t) => t.id))
  const successors = new Map<string, string[]>(tasks.map((t) => [t.id, []]))
  for (const t of tasks) {
    for (const p of t.predecessors) {
      if (ids.has(p)) successors.get(p)!.push(t.id)
    }
  }
  return successors
}

export function topologicalOrder(tasks: Task[]): string[] {
  const successors = buildSuccessors(tasks)
  const ids = new Set(tasks.map((t) => t.id))
  const indegree = new Map(tasks.map((t) => [t.id, t.predecessors.filter((p) => ids.has(p)).length]))
  const queue = tasks.filter((t) => indegree.get(t.id) === 0).map((t) => t.id)
  const order: string[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    order.push(id)
    for (const s of successors.get(id)!) {
      const n = indegree.get(s)! - 1
      indegree.set(s, n)
      if (n === 0) queue.push(s)
    }
  }
  if (order.length !== tasks.length) {
    const stuck = tasks.filter((t) => !order.includes(t.id)).map((t) => t.id)
    throw new ScheduleLogicError(`Circular dependency between: ${stuck.join(', ')}`)
  }
  return order
}

/**
 * Date-based critical path. The scheduled dates are taken as the early dates
 * (they already reflect progress and any manual moves), then a backward pass
 * from the project finish gives late dates and total float. Zero or negative
 * float is critical.
 */
export function computeCriticalPath(tasks: Task[]): CriticalPathResult {
  if (tasks.length === 0) throw new ScheduleLogicError('Schedule has no tasks')
  const order = topologicalOrder(tasks)
  const successors = buildSuccessors(tasks)
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const projectFinishDay = Math.max(...tasks.map((t) => toDay(t.finish)))

  const lateStart = new Map<string, number>()
  const totalFloat = new Map<string, number>()
  for (let i = order.length - 1; i >= 0; i--) {
    const task = byId.get(order[i]!)!
    const start = toDay(task.start)
    const finish = toDay(task.finish)
    const succ = successors.get(task.id)!
    const lateFinish = succ.length === 0 ? projectFinishDay : Math.min(...succ.map((s) => lateStart.get(s)! - 1))
    lateStart.set(task.id, lateFinish - (finish - start))
    totalFloat.set(task.id, lateFinish - finish)
  }

  const critical = new Set([...totalFloat].filter(([, f]) => f <= 0).map(([id]) => id))
  return { projectFinish: fromDay(projectFinishDay), totalFloat, critical, successors, order }
}

export function downstreamOf(id: string, successors: Map<string, string[]>): Set<string> {
  const seen = new Set<string>()
  const stack = [...(successors.get(id) ?? [])]
  while (stack.length > 0) {
    const next = stack.pop()!
    if (seen.has(next)) continue
    seen.add(next)
    stack.push(...(successors.get(next) ?? []))
  }
  return seen
}
