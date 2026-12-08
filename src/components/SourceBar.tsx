import type { SourceId } from '../App'
import { formatDate } from '../lib/dates'
import type { ReviewModel } from '../lib/review'

interface Props {
  source: SourceId
  onSource: (s: SourceId) => void
  hasFiles: boolean
  /** Periods the selected public dataset covers, oldest first. */
  available: string[] | null
  labelOf: (period: string) => string
  fetchedAt: string | null
  periods: { from: string; to: string } | null
  onPeriods: (p: { from: string; to: string }) => void
  model: ReviewModel | null
}

export function SourceBar({ source, onSource, hasFiles, available, labelOf, fetchedAt, periods, onPeriods, model }: Props) {
  const all = available ?? []
  const noun = source === 'uk' ? 'return' : 'report'

  const setFrom = (from: string) => {
    if (!periods) return
    const to = periods.to > from ? periods.to : (all.find((p) => p > from) ?? periods.to)
    onPeriods({ from, to })
  }
  const setTo = (to: string) => {
    if (!periods) return
    const from = periods.from < to ? periods.from : ([...all].reverse().find((p) => p < to) ?? periods.from)
    onPeriods({ from, to })
  }

  return (
    <section className="source-bar panel" aria-label="Data and comparison">
      <div className="field">
        <label htmlFor="source">Data</label>
        <select id="source" value={source} onChange={(e) => onSource(e.target.value as SourceId)}>
          <option value="nyc">NYC capital projects (real public data)</option>
          <option value="uk">UK government major projects (real public data)</option>
          <option value="sample">Sample contractor programme (fictional)</option>
          {hasFiles && <option value="files">Your files</option>}
        </select>
      </div>

      {available && periods && (
        <>
          <div className="field">
            <label htmlFor="period-from">Earlier {noun}</label>
            <select id="period-from" value={periods.from} onChange={(e) => setFrom(e.target.value)}>
              {all.slice(0, -1).map((p) => (
                <option key={p} value={p}>
                  {labelOf(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="period-to">Later {noun}</label>
            <select id="period-to" value={periods.to} onChange={(e) => setTo(e.target.value)}>
              {all.slice(1).map((p) => (
                <option key={p} value={p}>
                  {labelOf(p)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      <p className="source-bar__note">
        {source === 'nyc' && fetchedAt && (
          <>
            <span className="tag tag--real">Real data</span> NYC Capital Projects Dashboard, published three times a year by the Mayor's Office
            of Operations. Snapshot taken {formatDate(fetchedAt)}.
          </>
        )}
        {source === 'uk' && fetchedAt && (
          <>
            <span className="tag tag--real">Real data</span> UK Government Major Projects Portfolio, one return a year (end of March) published by
            NISTA. Each department writes its own schedule narrative. Snapshot taken {formatDate(fetchedAt)}.
          </>
        )}
        {source === 'sample' && (
          <>
            <span className="tag tag--muted">Fictional</span> A made-up 40-task programme, included to show the task-level checks: critical
            path, finish drivers and predecessor changes.
          </>
        )}
        {source === 'files' && model && (
          <>
            <span className="tag tag--muted">Your files</span> {model.beforeName} → {model.afterName}. Parsed in your browser; nothing is
            uploaded.
          </>
        )}
      </p>
    </section>
  )
}
