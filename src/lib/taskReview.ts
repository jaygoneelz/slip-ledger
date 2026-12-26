import { formatDate, formatDelta } from './dates'
import { count, days } from './format'
import { CHANGE_KIND_LABELS, changeChips, IMPACT_LABELS, type Chip } from './labels'
import type { DetailRow, ReviewItem, ReviewModel } from './review'
import { buildRows } from './rows'
import { buildImpactSummary } from './summary'
import type { ScheduleDiff, Task } from './types'

function deltaChange(value: number | null | undefined): DetailRow['change'] {
  if (!value) return undefined
  return { text: formatDelta(value), tone: value > 0 ? 'late' : 'early' }
}

function floatText(f: number | undefined): string | null {
  if (f === undefined) return null
  return f <= 0 ? `Critical (${f}d)` : `${f}d`
}

/** Adapts a task-level schedule diff (with critical path) to the review model. */
export function taskReviewModel(diff: ScheduleDiff): ReviewModel {
  const rows = buildRows(diff)
  const taskName = (id: string, inUpdate: boolean) =>
    (inUpdate ? diff.update : diff.baseline).tasks.find((t) => t.id === id)?.name ?? id

  const items: ReviewItem[] = rows.map((row, order) => {
    const c = row.change
    const before: Task | undefined = row.before
    const after: Task | undefined = row.after
    const task = (after ?? before)!
    const floatBefore = before ? diff.baselineFloat.get(before.id) : undefined
    const floatAfter = after ? diff.updateFloat.get(after.id) : undefined
    const headerChips: Chip[] = c ? changeChips(c) : [{ text: 'No change', tone: 'neutral' }]
    if (c?.impact === 'finish') headerChips.push({ text: 'Drives project finish', tone: 'critical' })

    const predChange =
      c && (c.predecessorsAdded.length || c.predecessorsRemoved.length)
        ? { text: [...c.predecessorsAdded.map((p) => `+${p}`), ...c.predecessorsRemoved.map((p) => `−${p}`)].join(' '), tone: 'neutral' as const }
        : undefined

    const detailRows: DetailRow[] = [
      { label: 'Start', before: before ? formatDate(before.start) : null, after: after ? formatDate(after.start) : null, change: deltaChange(c?.startDelta) },
      { label: 'Finish', before: before ? formatDate(before.finish) : null, after: after ? formatDate(after.finish) : null, change: deltaChange(c?.finishDelta) },
      { label: 'Duration', before: before ? `${before.duration}d` : null, after: after ? `${after.duration}d` : null, change: deltaChange(c?.durationDelta) },
      {
        label: 'Predecessors',
        before: before ? before.predecessors.join(', ') || 'None' : null,
        after: after ? after.predecessors.join(', ') || 'None' : null,
        change: predChange,
      },
      {
        label: 'Total float',
        before: floatText(floatBefore),
        after: floatText(floatAfter),
        change:
          floatBefore !== undefined && floatAfter !== undefined && floatAfter !== floatBefore
            ? { text: formatDelta(floatAfter - floatBefore), tone: 'neutral' }
            : undefined,
      },
      { label: '% complete', before: before ? `${before.percentComplete}%` : null, after: after ? `${after.percentComplete}%` : null },
    ]

    let note: ReviewItem['note'] = null
    if (after?.note) note = { title: "Planner's note", text: after.note, tone: 'normal' }
    else if (c?.unexplained) {
      const s = c.ownSlip ?? 0
      note = {
        title: "Planner's note",
        text: `Moved ${days(s)} ${s > 0 ? 'later' : 'earlier'} with no note, and no predecessor explains the move. Worth asking the planner why.`,
        tone: 'warning',
      }
    } else if (c) {
      note = { title: "Planner's note", text: c.kinds.includes('removed') ? 'Task removed from the update.' : 'No note in the update.', tone: 'muted' }
    }

    const successorsInUpdate = !!after
    const successors = c?.affectedSuccessors ?? []

    return {
      id: row.id,
      label: row.id,
      name: row.name,
      owner: task.owner,
      group: c ? c.impact : null,
      kinds: c?.kinds ?? [],
      chips: c ? changeChips(c) : [],
      headerChips,
      delta: c?.finishDelta ?? null,
      before: before ? { start: before.start, finish: before.finish } : undefined,
      after: after ? { start: after.start, finish: after.finish, critical: diff.updateCritical.has(after.id) } : undefined,
      added: !before,
      removed: !after,
      order,
      meta: [task.owner],
      rows: detailRows,
      note,
      links: c
        ? {
            title: 'Affected successor tasks',
            caption: `Everything downstream in the ${successorsInUpdate ? 'update' : 'baseline'} logic.`,
            empty: 'No tasks depend on this one.',
            items: successors.map((id) => ({
              id,
              label: id,
              name: taskName(id, successorsInUpdate),
              delta: diff.changeById.get(id)?.finishDelta ?? null,
            })),
          }
        : undefined,
      search: `${row.id} ${row.name} ${task.owner}`.toLowerCase(),
    }
  })

  const drivers = diff.changes.filter((c) => c.impact === 'finish')
  const newlyCritical = diff.changes.filter((c) => c.kinds.includes('nowCritical') || (c.kinds.includes('added') && c.isCritical))
  const delta = diff.finishDelta

  return {
    source: 'tasks',
    beforeName: diff.baseline.name,
    afterName: diff.update.name,
    headline: {
      text: delta === 0 ? 'The programme finish has not moved' : `The programme now finishes ${days(delta)} ${delta > 0 ? 'later' : 'earlier'}`,
      detail: `${diff.update.name} compared with ${diff.baseline.name}: ${count(diff.changes.length, 'task')} changed, ${drivers.length} of them pushing the finish.`,
    },
    guide: [
      'This compares two versions of one task-level programme: a baseline and an update.',
      'Tasks that push the finish date sit on the critical path. The list shows which tasks moved, by how much, and whether a note explains the move.',
      'In the chart, the dashed bar is the baseline and the solid bar the update. Use “Compare your own schedules” to check your own files the same way.',
    ],
    figures: [
      { label: 'Baseline finish', value: formatDate(diff.baselineFinish) },
      { label: 'Updated finish', value: formatDate(diff.updateFinish) },
      {
        label: 'Finish change',
        value: delta === 0 ? 'No change' : `${days(delta)} ${delta > 0 ? 'later' : 'earlier'}`,
        tone: delta > 0 ? 'late' : delta < 0 ? 'early' : undefined,
        help: 'How far the end of the whole programme moved between the two files.',
      },
      { label: 'Changed tasks', value: String(diff.changes.length) },
    ],
    summary: buildImpactSummary(diff),
    highlights: [
      { label: 'Drivers', ids: drivers.map((c) => c.id), named: true },
      { label: 'Newly critical', ids: newlyCritical.map((c) => c.id), named: false },
    ].filter((h) => h.ids.length > 0),
    groups: (['finish', 'critical', 'other'] as const).map((id) => ({
      id,
      label: IMPACT_LABELS[id],
      tone: id === 'other' ? 'neutral' : 'critical',
    })),
    kindLabels: CHANGE_KIND_LABELS,
    ownerLabel: 'Subcontractor',
    items,
    ganttOrder: 'schedule',
    dayWidth: 4,
    markers: [
      ...(diff.update.dataDate ? [{ key: 'data', label: 'Data date', date: diff.update.dataDate, tone: 'data' as const, side: 'right' as const }] : []),
      ...(delta !== 0 ? [{ key: 'base', label: 'Baseline finish', date: diff.baselineFinish, tone: 'baseline' as const, side: 'left' as const }] : []),
      { key: 'upd', label: 'Updated finish', date: diff.updateFinish, tone: 'finish', side: 'right' },
    ],
    legend: [
      { key: 'baseline', label: 'Baseline' },
      { key: 'update', label: 'Update' },
      { key: 'critical', label: 'Critical (update)' },
    ],
    itemNoun: 'task',
    searchHint: 'Task id, name or company',
    dashedLabel: 'baseline',
  }
}
