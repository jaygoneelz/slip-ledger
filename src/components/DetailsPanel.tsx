import { useEffect, useRef, type ReactNode } from 'react'
import { formatDate, formatDelta, pluralDays } from '../lib/dates'
import { changeChips } from '../lib/labels'
import type { ScheduleDiff, Task } from '../lib/types'

interface Props {
  diff: ScheduleDiff
  selectedId: string | null
  onSelect: (id: string) => void
}

function Delta({ value, unit = 'd' }: { value: number | null | undefined; unit?: string }) {
  if (value === null || value === undefined || value === 0) return <span className="muted">—</span>
  return <span className={value > 0 ? 'delta delta--late' : 'delta delta--early'}>{formatDelta(value, unit)}</span>
}

function preds(task: Task | undefined): ReactNode {
  if (!task) return <span className="muted">—</span>
  return task.predecessors.length ? task.predecessors.join(', ') : <span className="muted">None</span>
}

export function DetailsPanel({ diff, selectedId, onSelect }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [selectedId])

  if (!selectedId) {
    return (
      <section className="details panel" aria-labelledby="details-heading">
        <h2 id="details-heading">Details</h2>
        <p className="muted details__empty">Select a change or a task to see its baseline and updated values.</p>
      </section>
    )
  }

  const change = diff.changeById.get(selectedId)
  const before = change ? change.before : diff.baseline.tasks.find((t) => t.id === selectedId)
  const after = change ? change.after : diff.update.tasks.find((t) => t.id === selectedId)
  const task = after ?? before
  if (!task) return null

  const floatBefore = before ? diff.baselineFloat.get(before.id) : undefined
  const floatAfter = after ? diff.updateFloat.get(after.id) : undefined
  const successors = change?.affectedSuccessors ?? []
  const successorSource = after ? 'update' : 'baseline'
  const value = (t: Task | undefined, render: (t: Task) => ReactNode) => (t ? render(t) : <span className="muted">—</span>)
  const fmtFloat = (f: number | undefined) => (f === undefined ? <span className="muted">—</span> : f <= 0 ? `Critical (${f}d)` : `${f}d`)

  return (
    <section className="details panel" aria-labelledby="details-heading">
      <div className="details__scroll" ref={scrollRef}>
        <div className="details__head">
          <h2 id="details-heading">
            <span className="task-id">{task.id}</span> {task.name}
          </h2>
          <p className="details__owner">{task.owner}</p>
          <div className="chips">
            {change ? (
              changeChips(change).map((chip) => (
                <span key={chip.text} className={`chip chip--${chip.tone}`}>
                  {chip.text}
                </span>
              ))
            ) : (
              <span className="chip chip--neutral">No change</span>
            )}
            {change?.impact === 'finish' && <span className="chip chip--critical">Drives project finish</span>}
          </div>
        </div>

        <table className="compare">
          <caption className="visually-hidden">Baseline and updated values for {task.id}</caption>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">{diff.baseline.name}</th>
              <th scope="col">{diff.update.name}</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Start</th>
              <td>{value(before, (t) => formatDate(t.start))}</td>
              <td>{value(after, (t) => formatDate(t.start))}</td>
              <td>
                <Delta value={change?.startDelta} />
              </td>
            </tr>
            <tr>
              <th scope="row">Finish</th>
              <td>{value(before, (t) => formatDate(t.finish))}</td>
              <td>{value(after, (t) => formatDate(t.finish))}</td>
              <td>
                <Delta value={change?.finishDelta} />
              </td>
            </tr>
            <tr>
              <th scope="row">Duration</th>
              <td>{value(before, (t) => `${t.duration}d`)}</td>
              <td>{value(after, (t) => `${t.duration}d`)}</td>
              <td>
                <Delta value={change?.durationDelta} />
              </td>
            </tr>
            <tr>
              <th scope="row">Predecessors</th>
              <td>{preds(before)}</td>
              <td>{preds(after)}</td>
              <td>
                {change && (change.predecessorsAdded.length > 0 || change.predecessorsRemoved.length > 0) ? (
                  <span className="pred-change">
                    {change.predecessorsAdded.map((p) => (
                      <span key={`+${p}`} className="delta delta--late">
                        +{p}
                      </span>
                    ))}
                    {change.predecessorsRemoved.map((p) => (
                      <span key={`-${p}`} className="delta delta--early">
                        −{p}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </tr>
            <tr>
              <th scope="row">Total float</th>
              <td>{fmtFloat(floatBefore)}</td>
              <td>{fmtFloat(floatAfter)}</td>
              <td>
                {floatBefore !== undefined && floatAfter !== undefined && floatAfter !== floatBefore ? formatDelta(floatAfter - floatBefore) : <span className="muted">—</span>}
              </td>
            </tr>
            <tr>
              <th scope="row">% complete</th>
              <td>{value(before, (t) => `${t.percentComplete}%`)}</td>
              <td>{value(after, (t) => `${t.percentComplete}%`)}</td>
              <td>
                <span className="muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="details__section details__note">
          <h3>Planner's note</h3>
          {after?.note ? (
            <p>{after.note}</p>
          ) : change?.unexplained ? (
            <p className="callout callout--warning">
              Moved {pluralDays(change.ownSlip ?? 0)} {(change.ownSlip ?? 0) > 0 ? 'later' : 'earlier'} with no note, and no predecessor
              explains the move. Worth asking the planner why.
            </p>
          ) : (
            <p className="muted">{change?.kinds.includes('removed') ? 'Task removed from the update.' : 'No note in the update.'}</p>
          )}
        </div>

        <div className="details__section details__succ">
          <h3>
            Affected successor tasks <span className="muted">({successors.length})</span>
          </h3>
          {successors.length === 0 ? (
            <p className="muted">No tasks depend on this one.</p>
          ) : (
            <>
              <p className="muted small">Everything downstream in the {successorSource} logic.</p>
              <ul className="successors">
                {successors.map((id) => {
                  const sc = diff.changeById.get(id)
                  const t = (successorSource === 'update' ? diff.update : diff.baseline).tasks.find((x) => x.id === id)
                  return (
                    <li key={id}>
                      <button type="button" className="successor" onClick={() => onSelect(id)}>
                        <span className="task-id">{id}</span>
                        <span className="successor__name">{t?.name}</span>
                        <Delta value={sc?.finishDelta} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
