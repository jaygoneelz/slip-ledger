import type { ScheduleDiff, Task, TaskChange } from './types'

export interface GanttRow {
  id: string
  name: string
  before?: Task
  after?: Task
  change?: TaskChange
}

/** Update order, with removed tasks placed after the baseline task they followed. */
export function buildRows(diff: ScheduleDiff): GanttRow[] {
  const baseById = new Map(diff.baseline.tasks.map((t) => [t.id, t]))
  const rows: GanttRow[] = diff.update.tasks.map((after) => ({
    id: after.id,
    name: after.name,
    before: baseById.get(after.id),
    after,
    change: diff.changeById.get(after.id),
  }))

  diff.baseline.tasks.forEach((before, i) => {
    if (rows.some((r) => r.id === before.id)) return
    let insertAt = 0
    for (let j = i - 1; j >= 0; j--) {
      const prevId = diff.baseline.tasks[j]!.id
      const idx = rows.findIndex((r) => r.id === prevId)
      if (idx !== -1) {
        insertAt = idx + 1
        break
      }
    }
    rows.splice(insertAt, 0, { id: before.id, name: before.name, before, change: diff.changeById.get(before.id) })
  })
  return rows
}
