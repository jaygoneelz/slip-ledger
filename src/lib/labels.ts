import { formatDelta } from './dates'
import type { ChangeKind, ImpactGroup, TaskChange } from './types'

export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = {
  added: 'Added',
  removed: 'Removed',
  startMoved: 'Start moved',
  finishMoved: 'Finish moved',
  durationChanged: 'Duration changed',
  predecessorsChanged: 'Predecessors changed',
  nowCritical: 'Now critical',
  noLongerCritical: 'No longer critical',
}

export const IMPACT_LABELS: Record<ImpactGroup, string> = {
  finish: 'Pushes project finish',
  critical: 'On critical path',
  other: 'Other changes',
}

export type ChipTone = 'neutral' | 'critical' | 'added' | 'removed' | 'warning' | 'positive'

export interface Chip {
  text: string
  tone: ChipTone
  /** The date move itself, which the list shows as a plain number. */
  delta?: number
}

/** Short tags for a change, most important first. */
export function changeChips(c: TaskChange): Chip[] {
  const chips: Chip[] = []
  if (c.kinds.includes('added')) chips.push({ text: 'Added', tone: 'added' })
  if (c.kinds.includes('removed')) chips.push({ text: 'Removed', tone: 'removed' })
  if (c.finishDelta) chips.push({ text: `Finish ${formatDelta(c.finishDelta)}`, tone: c.finishDelta > 0 ? 'neutral' : 'positive', delta: c.finishDelta })
  if (c.startDelta) chips.push({ text: `Start ${formatDelta(c.startDelta)}`, tone: 'neutral' })
  if (c.durationDelta) chips.push({ text: `Duration ${formatDelta(c.durationDelta)}`, tone: 'neutral' })
  if (c.kinds.includes('predecessorsChanged')) chips.push({ text: 'Links changed', tone: 'neutral' })
  if (c.kinds.includes('nowCritical')) chips.push({ text: 'Now critical', tone: 'critical' })
  if (c.kinds.includes('noLongerCritical')) chips.push({ text: 'Off critical path', tone: 'neutral' })
  if (c.unexplained) chips.push({ text: 'No note', tone: 'warning' })
  return chips
}
