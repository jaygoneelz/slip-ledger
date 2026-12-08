import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { formatDate, formatDelta, fromDay, monthLabel, toDay } from '../lib/dates'
import { nextListId } from '../lib/keyboard'
import { changeChips } from '../lib/labels'
import type { GanttRow } from '../lib/rows'
import type { ScheduleDiff, Task } from '../lib/types'

interface Props {
  diff: ScheduleDiff
  rows: GanttRow[]
  selectedId: string | null
  selectionTick: number
  onSelect: (id: string) => void
}

const DAY_WIDTH = 4
const PAD_BEFORE = 4
const PAD_AFTER = 30

function span(task: Task, origin: number) {
  const start = toDay(task.start)
  return { left: (start - origin) * DAY_WIDTH, width: (toDay(task.finish) - start + 1) * DAY_WIDTH }
}

function rowLabel(row: GanttRow, diff: ScheduleDiff): string {
  const parts = [`${row.id} ${row.name}`]
  const c = row.change
  if (row.before && row.after) {
    parts.push(`Baseline ${formatDate(row.before.start)} to ${formatDate(row.before.finish)}`)
    parts.push(`Update ${formatDate(row.after.start)} to ${formatDate(row.after.finish)}`)
  } else if (row.after) {
    parts.push(`Added, ${formatDate(row.after.start)} to ${formatDate(row.after.finish)}`)
  } else if (row.before) {
    parts.push(`Removed, was ${formatDate(row.before.start)} to ${formatDate(row.before.finish)}`)
  }
  if (row.after && diff.updateCritical.has(row.id)) parts.push('On critical path')
  parts.push(c ? `Changes: ${changeChips(c).map((chip) => chip.text).join(', ')}` : 'No change')
  return parts.join('. ')
}

export function Gantt({ diff, rows, selectedId, selectionTick, onSelect }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())

  const { origin, totalDays, months } = useMemo(() => {
    const all = [...diff.baseline.tasks, ...diff.update.tasks]
    const min = Math.min(...all.map((t) => toDay(t.start))) - PAD_BEFORE
    const max = Math.max(...all.map((t) => toDay(t.finish))) + PAD_AFTER
    const ticks: { day: number; label: string }[] = []
    const first = new Date(fromDay(min) + 'T00:00:00Z')
    for (let d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1)); ; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const iso = d.toISOString().slice(0, 10)
      const day = toDay(iso)
      if (day > max) break
      ticks.push({ day, label: monthLabel(iso) })
    }
    return { origin: min, totalDays: max - min + 1, months: ticks }
  }, [diff])

  const x = (iso: string) => (toDay(iso) - origin) * DAY_WIDTH
  const timelineWidth = totalDays * DAY_WIDTH
  const ids = rows.map((r) => r.id)
  const tabStop = selectedId !== null && ids.includes(selectedId) ? selectedId : (ids[0] ?? null)

  useEffect(() => {
    const viewport = viewportRef.current
    const rowEl = selectedId ? rowRefs.current.get(selectedId) : undefined
    if (!viewport || !rowEl || !selectedId) return
    const row = rows.find((r) => r.id === selectedId)
    if (!row) return

    const header = viewport.querySelector<HTMLElement>('.gantt__scale')?.offsetHeight ?? 0
    const labelWidth = rowEl.querySelector<HTMLElement>('.gantt-row__label')?.offsetWidth ?? 0
    const top = rowEl.offsetTop
    let nextTop = viewport.scrollTop
    if (top - header < viewport.scrollTop || top + rowEl.offsetHeight > viewport.scrollTop + viewport.clientHeight) {
      nextTop = Math.max(0, top - header - (viewport.clientHeight - header) / 3)
    }

    const bars = [row.before, row.after].filter((t): t is Task => t !== undefined).map((t) => span(t, origin))
    const barStart = Math.min(...bars.map((b) => b.left))
    const barEnd = Math.max(...bars.map((b) => b.left + b.width))
    const visibleWidth = viewport.clientWidth - labelWidth
    let nextLeft = viewport.scrollLeft
    if (barStart < viewport.scrollLeft || barEnd > viewport.scrollLeft + visibleWidth) {
      nextLeft = Math.max(0, barStart - Math.max(24, (visibleWidth - (barEnd - barStart)) / 2))
    }
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({ top: nextTop, left: nextLeft, behavior: smooth ? 'smooth' : 'auto' })
    // selectionTick re-runs this when the same task is chosen again.
  }, [selectedId, selectionTick, rows, origin])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = nextListId(ids, tabStop, e.key)
    if (next === null) return
    e.preventDefault()
    onSelect(next)
    rowRefs.current.get(next)?.focus({ preventScroll: true })
  }

  const markers = [
    { key: 'data', iso: diff.update.dataDate, label: 'Data date', side: 'right' as const },
    { key: 'base', iso: diff.baselineFinish, label: 'Baseline finish', side: 'left' as const },
    { key: 'upd', iso: diff.updateFinish, label: 'Updated finish', side: 'right' as const },
  ].filter((m): m is { key: string; iso: string; label: string; side: 'left' | 'right' } => !!m.iso)
  if (diff.finishDelta === 0) markers.splice(markers.findIndex((m) => m.key === 'base'), 1)

  return (
    <section className="gantt panel" aria-labelledby="gantt-heading">
      <div className="gantt__head">
        <h2 id="gantt-heading">Schedule</h2>
        <ul className="legend" aria-label="Legend">
          <li>
            <span className="legend__swatch legend__swatch--baseline" aria-hidden="true" /> Baseline
          </li>
          <li>
            <span className="legend__swatch legend__swatch--update" aria-hidden="true" /> Update
          </li>
          <li>
            <span className="legend__swatch legend__swatch--critical" aria-hidden="true" /> Critical (update)
          </li>
        </ul>
      </div>

      <div className="gantt__viewport" ref={viewportRef}>
        <div className="gantt__canvas" style={{ ['--timeline-w' as string]: `${timelineWidth}px` }}>
          <div className="gantt__scale" aria-hidden="true">
            <div className="gantt__corner">Task</div>
            <div className="gantt__axis">
              {months.map((m) => (
                <span key={m.day} className="gantt__month" style={{ left: (m.day - origin) * DAY_WIDTH }}>
                  {m.label}
                </span>
              ))}
              {markers.map((m) => (
                <span key={m.key} className={`gantt__marker-label gantt__marker-label--${m.key} is-${m.side}`} style={{ left: x(m.iso) + DAY_WIDTH }}>
                  {m.label}
                </span>
              ))}
            </div>
          </div>

          <div className="gantt__body">
            <div className="gantt__grid" aria-hidden="true">
              {months.map((m) => (
                <span key={m.day} className="gantt__gridline" style={{ left: (m.day - origin) * DAY_WIDTH }} />
              ))}
              {markers.map((m) => (
                <span key={m.key} className={`gantt__line gantt__line--${m.key}`} style={{ left: x(m.iso) + DAY_WIDTH }} />
              ))}
            </div>

            <div role="listbox" aria-label="Tasks on the schedule chart" className="gantt__rows" onKeyDown={onKeyDown}>
              {rows.map((row) => {
                const selected = row.id === selectedId
                const critical = !!row.after && diff.updateCritical.has(row.id)
                const removed = !row.after
                const added = !row.before
                const end = row.after ?? row.before!
                const delta = row.change?.finishDelta
                return (
                  <div
                    key={row.id}
                    ref={(el) => {
                      if (el) rowRefs.current.set(row.id, el)
                      else rowRefs.current.delete(row.id)
                    }}
                    role="option"
                    aria-selected={selected}
                    aria-label={rowLabel(row, diff)}
                    tabIndex={row.id === tabStop ? 0 : -1}
                    className={`gantt-row${selected ? ' is-selected' : ''}${row.change ? ' is-changed' : ''}`}
                    onClick={() => onSelect(row.id)}
                  >
                    <div className="gantt-row__label">
                      <span className="task-id">{row.id}</span>
                      <span className={`gantt-row__name${removed ? ' is-removed' : ''}`}>{row.name}</span>
                    </div>
                    <div className="gantt-row__track">
                      {row.before && <span className="gantt-bar gantt-bar--baseline" style={span(row.before, origin)} />}
                      {row.after && (
                        <span className={`gantt-bar gantt-bar--update${critical ? ' is-critical' : ''}`} style={span(row.after, origin)} />
                      )}
                      {(removed || added || !!delta) && (
                        <span className="gantt-bar__note" style={{ left: x(end.finish) + DAY_WIDTH + 6 }}>
                          {removed ? 'Removed' : added ? 'New' : formatDelta(delta!)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
      <p className="hint">Click a bar or use ↑ ↓ in the chart. Ghost bars show the baseline.</p>
    </section>
  )
}
