import type { SourceId } from '../App'
import { formatDate } from '../lib/dates'
import { periodLabel, type NycDataset } from '../lib/nyc/data'
import type { ReviewModel } from '../lib/review'

interface Props {
  source: SourceId
  onSource: (s: SourceId) => void
  hasFiles: boolean
  nyc: NycDataset | null
  periods: { from: string; to: string } | null
  onPeriods: (p: { from: string; to: string }) => void
  model: ReviewModel | null
}

export function SourceBar({ source, onSource, hasFiles, nyc, periods, onPeriods, model }: Props) {
  const all = nyc?.periods ?? []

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
          <option value="sample">Sample contractor programme (fictional)</option>
          {hasFiles && <option value="files">Your files</option>}
        </select>
      </div>

      {source === 'nyc' && nyc && periods && (
        <>
          <div className="field">
            <label htmlFor="period-from">Earlier report</label>
            <select id="period-from" value={periods.from} onChange={(e) => setFrom(e.target.value)}>
              {all.slice(0, -1).map((p) => (
                <option key={p} value={p}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="period-to">Later report</label>
            <select id="period-to" value={periods.to} onChange={(e) => setTo(e.target.value)}>
              {all.slice(1).map((p) => (
                <option key={p} value={p}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      <p className="source-bar__note">
        {source === 'nyc' && nyc && (
          <>
            <span className="tag tag--real">Real data</span> NYC Capital Projects Dashboard, published three times a year by the Mayor's Office
            of Operations. Snapshot taken {formatDate(nyc.source.fetchedAt)}.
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
