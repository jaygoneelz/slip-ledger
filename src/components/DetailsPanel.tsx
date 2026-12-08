import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDate, formatDelta } from '../lib/dates'
import type { ReviewModel } from '../lib/review'

interface Props {
  model: ReviewModel
  selectedId: string | null
  onSelect: (id: string) => void
  /** False for uploaded files, which can't be reopened from a link. */
  shareable: boolean
}

const Muted = ({ text = '—' }: { text?: string }) => <span className="muted">{text}</span>

export function DetailsPanel({ model, selectedId, onSelect, shareable }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(model.items.map((i) => [i.id, i])), [model])
  const [copied, setCopied] = useState('')

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied('Link copied')
    } catch {
      setCopied('Copy the address bar to share this view')
    }
    window.setTimeout(() => setCopied(''), 3000)
  }

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [selectedId])

  const item = selectedId ? byId.get(selectedId) : undefined
  if (!item) {
    return (
      <section className="details panel" aria-labelledby="details-heading">
        <h2 id="details-heading">Details</h2>
        <p className="muted details__empty">Select a change or a row in the chart to see the before and after values.</p>
      </section>
    )
  }

  return (
    <section className="details panel" aria-labelledby="details-heading">
      <div className="details__scroll" ref={scrollRef}>
        <div className="details__head">
          <h2 id="details-heading">
            <span className="task-id">{item.label}</span> {item.name}
          </h2>
          <p className="details__owner">{item.meta.join(' · ')}</p>
          {shareable && (
            <p className="details__share">
              <button type="button" className="link-button" onClick={copyLink}>
                Copy link to this {model.itemNoun}
              </button>
              <span className="summary__status" role="status" aria-live="polite">
                {copied}
              </span>
            </p>
          )}
          <div className="chips">
            {item.headerChips.map((chip) => (
              <span key={chip.text} className={`chip chip--${chip.tone}`}>
                {chip.text}
              </span>
            ))}
          </div>
        </div>

        {item.note && (
          <div className="details__section details__note">
            <h3>{item.note.title}</h3>
            <p className={item.note.tone === 'warning' ? 'callout callout--warning' : item.note.tone === 'muted' ? 'muted' : 'pre-line'}>
              {item.note.text}
            </p>
          </div>
        )}

        <div className="details__main">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Before and after values">
            <table className="compare">
              <caption className="visually-hidden">
                {model.beforeName} and {model.afterName} values for {item.label}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">{model.beforeName}</th>
                  <th scope="col">{model.afterName}</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {item.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td>{r.before ?? <Muted />}</td>
                    <td>{r.after ?? <Muted />}</td>
                    <td>
                      {r.change ? (
                        <span className={r.change.tone === 'neutral' ? 'delta' : `delta delta--${r.change.tone}`}>{r.change.text}</span>
                      ) : (
                        <Muted />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {item.description && (
            <details className="details__description">
              <summary>Project description</summary>
              <p className="pre-line">{item.description}</p>
            </details>
          )}
        </div>

        <div className="details__side">
          {item.history && (
            <div className="details__section">
              <h3>Forecast history</h3>
              <p className="muted small">{model.historyText?.caption}</p>
              <div className="table-wrap" tabIndex={0} role="region" aria-label="Forecast history">
                <table className="history">
                  <caption className="visually-hidden">Forecast {model.source === 'uk' ? 'end date by return' : 'completion by report'} for {item.label}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{model.source === 'uk' ? 'Return' : 'Report'}</th>
                      <th scope="col">{model.source === 'uk' ? 'End date' : 'Completion'}</th>
                      <th scope="col">Change</th>
                      <th scope="col">{model.historyText?.reason ?? 'Reason given'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.history.map((h) => (
                      <tr key={h.period} className={h.inWindow ? `is-${h.inWindow}` : undefined}>
                        <th scope="row">{h.label}</th>
                        <td>
                          {h.completion ? formatDate(h.completion) : <Muted />}
                          {h.actual && <span className="muted"> (actual)</span>}
                        </td>
                        <td>{h.change ? <span className={`delta delta--${h.change > 0 ? 'late' : 'early'}`}>{formatDelta(h.change)}</span> : <Muted />}</td>
                        <td>{h.reason ?? <Muted text={!h.reasonsCollected ? 'Not collected' : h.change && h.change > 0 ? 'None' : '—'} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {item.links && (
            <div className="details__section">
              <h3>
                {item.links.title} <span className="muted">({item.links.items.length})</span>
              </h3>
              {item.links.items.length === 0 ? (
                <p className="muted">{item.links.empty}</p>
              ) : (
                <>
                  <p className="muted small">{item.links.caption}</p>
                  <ul className="successors">
                    {item.links.items.map((l) => (
                      <li key={l.id}>
                        <button type="button" className="successor" onClick={() => onSelect(l.id)}>
                          <span className="task-id">{l.label}</span>
                          <span className="successor__name">{l.name}</span>
                          {l.delta ? <span className={`delta delta--${l.delta > 0 ? 'late' : 'early'}`}>{formatDelta(l.delta)}</span> : <Muted />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
