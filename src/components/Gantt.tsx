import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { formatDate, formatDelta, fromDay, monthLabel, toDay } from '../lib/dates'
import { nextListId } from '../lib/keyboard'
import type { Bar, ReviewItem, ReviewModel } from '../lib/review'

interface Props {
  model: ReviewModel
  items: ReviewItem[]
  selectedId: string | null
  selectionTick: number
  onSelect: (id: string) => void
  onClear: () => void
}

const MARKER_W = 10

const span = (b: Bar) => (b.start ? `${formatDate(b.start)} – ${formatDate(b.finish)}` : `finish ${formatDate(b.finish)}`)

/** Extra context for screen readers; the visible text stays part of the accessible name. */
function rowDescription(item: ReviewItem, model: ReviewModel): string {
  const parts: string[] = []
  const range = (b: Bar) => (b.start ? `${formatDate(b.start)} to ${formatDate(b.finish)}` : `finishing ${formatDate(b.finish)}`)
  if (item.before) parts.push(`${model.beforeName}: ${range(item.before)}`)
  if (item.after) parts.push(`${model.afterName}: ${range(item.after)}`)
  if (item.after?.critical) parts.push('On critical path')
  parts.push(item.chips.length ? `Changes: ${item.chips.map((c) => c.text).join(', ')}` : 'No change')
  return `. ${parts.join('. ')}`
}

export function Gantt({ model, items, selectedId, selectionTick, onSelect, onClear }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  // The fade at the right edge says there is more to scroll; drop it at the end.
  // Marker labels that would run past the visible edge flip to the other side of their line.
  const markEnd = (v: HTMLDivElement) => {
    v.classList.toggle('is-end', v.scrollLeft + v.clientWidth >= v.scrollWidth - 2)
    const edge = v.getBoundingClientRect().right - 40
    v.querySelectorAll<HTMLElement>('.gantt__marker-label.is-right').forEach((label) => {
      label.classList.remove('is-flipped')
      if (label.getBoundingClientRect().right > edge) label.classList.add('is-flipped')
    })
  }
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const dw = model.dayWidth

  // The scale covers every item in the model so it stays put while filtering.
  const { origin, totalDays, ticks } = useMemo(() => {
    const dates: number[] = []
    for (const i of model.items) {
      for (const b of [i.before, i.after]) {
        if (!b) continue
        dates.push(toDay(b.finish))
        if (b.start) dates.push(toDay(b.start))
      }
    }
    for (const m of model.markers) dates.push(toDay(m.date))
    const pad = Math.ceil(24 / dw)
    const min = Math.min(...dates) - pad
    const max = Math.max(...dates) + Math.ceil(96 / dw)
    const yearly = dw < 1
    const out: { day: number; label: string }[] = []
    const first = new Date(fromDay(min) + 'T00:00:00Z')
    const cursor = yearly ? new Date(Date.UTC(first.getUTCFullYear() + 1, 0, 1)) : new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1))
    while (true) {
      const day = toDay(cursor.toISOString().slice(0, 10))
      if (day > max) break
      out.push({
        day,
        label: yearly ? String(cursor.getUTCFullYear()) : monthLabel(cursor.toISOString().slice(0, 10)),
      })
      if (yearly) cursor.setUTCFullYear(cursor.getUTCFullYear() + 1)
      else cursor.setUTCMonth(cursor.getUTCMonth() + 1)
    }
    return { origin: min, totalDays: max - min + 1, ticks: out }
  }, [model, dw])

  const x = (iso: string) => (toDay(iso) - origin) * dw
  const endX = (iso: string) => x(iso) + Math.max(dw, 1)
  const box = (b: Bar): CSSProperties =>
    b.start ? { left: x(b.start), width: Math.max(endX(b.finish) - x(b.start), 3) } : { left: endX(b.finish) - MARKER_W / 2, width: MARKER_W }

  const ids = items.map((r) => r.id)
  const tabStop = selectedId !== null && ids.includes(selectedId) ? selectedId : (ids[0] ?? null)

  useEffect(() => {
    const viewport = viewportRef.current
    const rowEl = selectedId ? rowRefs.current.get(selectedId) : undefined
    const item = items.find((r) => r.id === selectedId)
    if (!viewport || !rowEl || !item) return

    const header = viewport.querySelector<HTMLElement>('.gantt__scale')?.offsetHeight ?? 0
    const labelWidth = rowEl.querySelector<HTMLElement>('.gantt-row__label')?.offsetWidth ?? 0
    // Rows are positioned below the sticky scale, so add its height to get the true offset.
    const top = rowEl.offsetTop + header
    let nextTop = viewport.scrollTop
    if (top < viewport.scrollTop + header || top + rowEl.offsetHeight > viewport.scrollTop + viewport.clientHeight) {
      nextTop = Math.max(0, top - header - (viewport.clientHeight - header) / 3)
    }

    const spans = [item.before, item.after].filter((b): b is Bar => !!b).map((b) => box(b) as { left: number; width: number })
    let nextLeft = viewport.scrollLeft
    if (spans.length > 0) {
      const barStart = Math.min(...spans.map((b) => b.left))
      const barEnd = Math.max(...spans.map((b) => b.left + b.width))
      const visibleWidth = viewport.clientWidth - labelWidth
      if (barStart < viewport.scrollLeft || barEnd + 60 > viewport.scrollLeft + visibleWidth) {
        const span = barEnd - barStart
        nextLeft = span + 80 > visibleWidth ? Math.max(0, barEnd + 80 - visibleWidth) : Math.max(0, barStart - (visibleWidth - span) / 2)
        // Keep the data date in view when the bar runs across it; the slip itself is in the label column.
        const anchor = model.markers.find((m) => m.tone === 'data')
        if (anchor && barStart < x(anchor.date)) nextLeft = Math.min(nextLeft, Math.max(0, x(anchor.date) - 12))
      }
    }
    // Long jumps (e.g. opening a shared link deep in the list) go straight there.
    const far = Math.abs(nextTop - viewport.scrollTop) > 1500
    const smooth = !far && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({ top: nextTop, left: nextLeft, behavior: smooth ? 'smooth' : 'auto' })
    if (!smooth) markEnd(viewport)
    // selectionTick re-runs this when the same item is chosen again.
  }, [selectedId, selectionTick])

  // Open on the most recent data rather than the start of the timeline, and again whenever
  // the chart comes back after a filter left it empty.
  const hasRows = items.length > 0
  useEffect(() => {
    const viewport = viewportRef.current
    const anchor = model.markers.find((m) => m.tone === 'data') ?? model.markers[0]
    if (!viewport || !anchor) return
    const labelWidth = viewport.querySelector<HTMLElement>('.gantt__corner')?.offsetWidth ?? 0
    viewport.scrollLeft = Math.max(0, x(anchor.date) - (viewport.clientWidth - labelWidth) * 0.2)
    markEnd(viewport)
  }, [model, hasRows])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = selectedId !== null && ids.includes(selectedId) ? selectedId : tabStop
    const next = nextListId(ids, current, e.key)
    if (next === null) {
      if ((e.key === 'Enter' || e.key === ' ') && tabStop) {
        e.preventDefault()
        onSelect(tabStop)
      }
      return
    }
    e.preventDefault()
    onSelect(next)
    rowRefs.current.get(next)?.focus({ preventScroll: true })
  }

  return (
    <section className="gantt panel" aria-labelledby="gantt-heading">
      <div className="gantt__head">
        <h2 id="gantt-heading">Schedule</h2>
        <ul className="legend" aria-label="Legend">
          {model.legend.map((l) => (
            <li key={l.key}>
              <span className={`legend__swatch legend__swatch--${l.key}${l.pale ? ' is-pale' : ''}`} aria-hidden="true" /> {l.label}
            </li>
          ))}
        </ul>
      </div>

      {items.length === 0 ? (
        <div className="gantt__empty">
          <p>Nothing to chart. No {model.itemNoun}s match these filters.</p>
          <button type="button" className="button" onClick={onClear}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="gantt__viewport" ref={viewportRef} onScroll={(e) => markEnd(e.currentTarget)}>
          <div className="gantt__canvas" style={{ ['--timeline-w' as string]: `${totalDays * dw}px` }}>
            <div className="gantt__scale" aria-hidden="true">
              <div className="gantt__corner">{model.itemNoun[0]!.toUpperCase() + model.itemNoun.slice(1)}</div>
              <div className="gantt__axis">
                {ticks.map((t) => (
                  <span key={t.day} className="gantt__month" style={{ left: (t.day - origin) * dw }}>
                    {t.label}
                  </span>
                ))}
                {model.markers.map((m) => (
                  <span key={m.key} className={`gantt__marker-label gantt__marker-label--${m.tone} is-${m.side}`} style={{ left: endX(m.date) }}>
                    {m.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="gantt__body">
              <div className="gantt__grid" aria-hidden="true">
                {ticks.map((t) => (
                  <span key={t.day} className="gantt__gridline" style={{ left: (t.day - origin) * dw }} />
                ))}
                {model.markers.map((m) => (
                  <span key={m.key} className={`gantt__line gantt__line--${m.tone}`} style={{ left: endX(m.date) }} />
                ))}
              </div>

              <div role="listbox" aria-label={`${model.itemNoun}s on the schedule chart`} className="gantt__rows" onKeyDown={onKeyDown}>
                {items.map((item) => {
                  const selected = item.id === selectedId
                  const noteText = item.removed ? 'Dropped' : item.added ? 'New' : item.delta ? formatDelta(item.delta) : null
                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        if (el) rowRefs.current.set(item.id, el)
                        else rowRefs.current.delete(item.id)
                      }}
                      role="option"
                      aria-selected={selected}
                      tabIndex={item.id === tabStop ? 0 : -1}
                      className={`gantt-row${selected ? ' is-selected' : ''}${item.group ? ' is-changed' : ''}`}
                      onClick={() => onSelect(item.id)}
                    >
                      <div className="gantt-row__label" title={`${item.label} ${item.name}`}>
                        <span className="task-id">{item.label}</span>
                        <span className={`gantt-row__name${item.removed ? ' is-removed' : ''}`}>{item.name}</span>
                        {noteText && <span className={`gantt-row__delta${item.delta && item.delta < 0 ? ' is-early' : ''}`}>{noteText}</span>}
                        <span className="visually-hidden">{rowDescription(item, model)}</span>
                      </div>
                      <div className="gantt-row__track">
                        {item.before && (
                          <span
                            className={`gantt-bar gantt-bar--baseline${item.before.start ? '' : ' is-marker'}`}
                            style={box(item.before)}
                            title={`${model.beforeName}: ${span(item.before)}`}
                          />
                        )}
                        {item.after && (
                          <span
                            className={`gantt-bar gantt-bar--update${item.after.critical ? ' is-critical' : ''}${item.after.start ? '' : ' is-marker'}${
                              item.after.segments?.length ? ' has-segments' : ''
                            }`}
                            style={box(item.after)}
                            title={`${model.afterName}: ${span(item.after)}${
                              item.after.segments?.length ? `\n${item.after.segments.map((g) => `${g.kind[0]!.toUpperCase()}${g.kind.slice(1)}: ${span(g)}`).join('\n')}` : ''
                            }`}
                          >
                            {item.after.start &&
                              item.after.segments?.map((s) => {
                                const barLeft = x(item.after!.start!)
                                const barRight = endX(item.after!.finish)
                                const left = Math.max(x(s.start), barLeft)
                                const right = Math.min(endX(s.finish), barRight)
                                if (right <= left) return null
                                return (
                                  <span
                                    key={s.kind}
                                    className={`gantt-seg gantt-seg--${s.kind}`}
                                    style={{ left: left - barLeft, width: Math.max(right - left, 2) }}
                                  />
                                )
                              })}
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
      )}
      <p className="hint">
        Click a row or use ↑ ↓ in the chart. Dashed bars show the {model.dashedLabel}.
      </p>
    </section>
  )
}
