export interface Task {
  id: string
  name: string
  /** ISO date (YYYY-MM-DD), inclusive */
  start: string
  /** ISO date (YYYY-MM-DD), inclusive */
  finish: string
  /** Calendar days */
  duration: number
  predecessors: string[]
  owner: string
  percentComplete: number
  note?: string
}

export interface Schedule {
  name: string
  dataDate?: string
  tasks: Task[]
}

export type ChangeKind =
  | 'added'
  | 'removed'
  | 'startMoved'
  | 'finishMoved'
  | 'durationChanged'
  | 'predecessorsChanged'
  | 'nowCritical'
  | 'noLongerCritical'

export type ImpactGroup = 'finish' | 'critical' | 'other'

export interface TaskChange {
  id: string
  name: string
  owner: string
  kinds: ChangeKind[]
  before?: Task
  after?: Task
  startDelta: number | null
  finishDelta: number | null
  durationDelta: number | null
  predecessorsAdded: string[]
  predecessorsRemoved: string[]
  wasCritical: boolean
  isCritical: boolean
  /** Finish movement not explained by predecessors moving (days). */
  ownSlip: number | null
  /** Dates moved on their own with no note in the update. */
  unexplained: boolean
  impact: ImpactGroup
  /** All downstream tasks, in schedule order. */
  affectedSuccessors: string[]
}

export interface ScheduleDiff {
  baseline: Schedule
  update: Schedule
  changes: TaskChange[]
  changeById: Map<string, TaskChange>
  baselineFinish: string
  updateFinish: string
  finishDelta: number
  baselineCritical: Set<string>
  updateCritical: Set<string>
  baselineFloat: Map<string, number>
  updateFloat: Map<string, number>
}
