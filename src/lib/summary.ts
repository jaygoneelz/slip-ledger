import { driverWeight } from './diff'
import { formatDate, pluralDays } from './dates'
import type { ChangeKind, ScheduleDiff, TaskChange } from './types'

const label = (c: TaskChange) => `${c.id} ${c.name}`

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function count(diff: ScheduleDiff, kind: ChangeKind): number {
  return diff.changes.filter((c) => c.kinds.includes(kind)).length
}

function driverSentence(c: TaskChange): string {
  if (c.kinds.includes('added')) {
    return `${label(c)} (${c.owner}) is a new ${pluralDays(c.after?.duration ?? 0)} task on the critical path`
  }
  const slip = c.ownSlip ?? 0
  const why = c.durationDelta && c.durationDelta > 0 ? `its duration grew by ${pluralDays(c.durationDelta)}` : `it was moved later`
  return `${label(c)} (${c.owner}) finishes ${pluralDays(slip)} later because ${why}`
}

/** Deterministic plain-English summary of a schedule comparison. */
export function buildImpactSummary(diff: ScheduleDiff): string {
  const lines: string[] = []
  const { finishDelta } = diff
  const header = `${diff.update.name} compared with ${diff.baseline.name}.`

  if (finishDelta === 0) {
    lines.push(`${header} Project finish is unchanged at ${formatDate(diff.updateFinish)}.`)
  } else {
    lines.push(
      `${header} Project finish moves from ${formatDate(diff.baselineFinish)} to ${formatDate(diff.updateFinish)}, ` +
        `${pluralDays(finishDelta)} ${finishDelta > 0 ? 'later' : 'earlier'}.`,
    )
  }

  const drivers = diff.changes.filter((c) => c.impact === 'finish').sort((a, b) => driverWeight(b) - driverWeight(a))
  if (drivers.length > 0) {
    const shown = drivers.slice(0, 3).map(driverSentence)
    const more = drivers.length > 3 ? ` (and ${drivers.length - 3} more)` : ''
    lines.push(`Main driver${drivers.length > 1 ? 's' : ''}: ${shown.join('; ')}${more}.`)
  } else if (finishDelta > 0) {
    lines.push('No single task change explains the later finish; check logic changes on the critical path.')
  }

  const nowCritical = diff.changes.filter((c) => c.kinds.includes('nowCritical') || (c.kinds.includes('added') && c.isCritical))
  const offCritical = diff.changes.filter((c) => c.kinds.includes('noLongerCritical'))
  if (nowCritical.length > 0) lines.push(`Newly critical: ${nowCritical.map(label).join(', ')}.`)
  if (offCritical.length > 0) lines.push(`No longer critical: ${offCritical.map(label).join(', ')}.`)

  const moved = diff.changes.filter((c) => c.kinds.includes('startMoved') || c.kinds.includes('finishMoved')).length
  const parts = [
    `${count(diff, 'added')} added`,
    `${count(diff, 'removed')} removed`,
    `${moved} with moved dates`,
    `${count(diff, 'durationChanged')} with changed durations`,
    `${count(diff, 'predecessorsChanged')} with changed links`,
  ]
  lines.push(`Tasks: ${listOf(parts)}.`)

  const silent = diff.changes.filter((c) => c.unexplained)
  if (silent.length > 0) {
    const items = silent.map((c) => {
      const d = c.ownSlip ?? 0
      return `${label(c)} (${d > 0 ? '+' : '−'}${pluralDays(d)})`
    })
    lines.push(
      `Check with the planner: ${silent.length === 1 ? 'this task was' : 'these tasks were'} moved with no note and no predecessor driving the move: ${items.join(', ')}.`,
    )
  }

  return lines.join('\n\n')
}
