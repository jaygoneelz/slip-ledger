import { fromDay, toDay } from './dates'
import type { Schedule, Task } from './types'

const DAY0 = toDay('2027-01-01')

/** Builds a task from day offsets; dates are inclusive. */
export function task(id: string, startOffset: number, duration: number, predecessors: string[] = [], extra: Partial<Task> = {}): Task {
  return {
    id,
    name: `Task ${id}`,
    start: fromDay(DAY0 + startOffset),
    finish: fromDay(DAY0 + startOffset + duration - 1),
    duration,
    predecessors,
    owner: extra.owner ?? 'Sub A',
    percentComplete: 0,
    ...extra,
  }
}

export function schedule(name: string, tasks: Task[]): Schedule {
  return { name, tasks }
}
