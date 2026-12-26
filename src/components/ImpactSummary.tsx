import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDelta } from '../lib/dates'
import type { ReviewModel } from '../lib/review'

interface Props {
  model: ReviewModel
  onSelect: (id: string) => void
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

export function ImpactSummary({ model, onSelect }: Props) {
  const [status, setStatus] = useState('')
  const [help, setHelp] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const byId = useMemo(() => new Map(model.items.map((i) => [i.id, i])), [model])
  const summaryRef = useRef<HTMLDetailsElement>(null)

  // A printed page should carry the full summary, so open it while printing.
  useEffect(() => {
    let wasOpen = false
    const before = () => {
      wasOpen = summaryRef.current?.open ?? false
      if (summaryRef.current) summaryRef.current.open = true
    }
    const after = () => {
      if (summaryRef.current) summaryRef.current.open = wasOpen
    }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])

  const onCopy = async () => {
    const ok = await copyText(model.summary)
    setStatus(ok ? 'Summary copied to clipboard' : 'Copy failed. Select the text and copy it manually.')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus(''), 4000)
  }

  return (
    <section className="lead" aria-labelledby="lead-heading">
      <h2 id="lead-heading" className="lead__headline">
        {model.headline.text}
      </h2>
      <p className="lead__detail">{model.headline.detail}</p>
      {model.updated && <p className="lead__updated">{model.updated}</p>}
      <details className="lead__guide">
        <summary>How to read this</summary>
        <ul>
          {model.guide.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      <div className="lead__grid">
        <dl className="figures" onKeyDown={(e) => e.key === 'Escape' && setHelp(null)}>
          {model.figures.map((f, n) => (
            <div key={f.label} className={`figure${f.tone ? ` figure--${f.tone}` : ''}`}>
              <dt>
                {f.label}
                {f.help && (
                  <button
                    type="button"
                    className="help-button"
                    aria-label={`What does "${f.label}" mean?`}
                    aria-expanded={help === f.label}
                    aria-controls={`figure-help-${n}`}
                    onClick={() => setHelp(help === f.label ? null : f.label)}
                  >
                    ?
                  </button>
                )}
              </dt>
              <dd>{f.value}</dd>
              {f.note && <dd className="figure__note">{f.note}</dd>}
              {f.help && (
                <dd id={`figure-help-${n}`} className="figure__help" hidden={help !== f.label}>
                  {f.help}
                </dd>
              )}
            </div>
          ))}
        </dl>

        <div className="lead__lists">
          {model.highlights.map((h) => (
            <div key={h.label} className="lead__list">
              <h3>{h.label}</h3>
              <ol className={h.named ? 'highlight-list highlight-list--named' : 'highlight-list'}>
                {h.ids.map((id) => {
                  const item = byId.get(id)
                  return (
                    <li key={id}>
                      <button type="button" className="link-button" onClick={() => onSelect(id)}>
                        {item ? (
                          <>
                            <span className="task-id">{item.label}</span> {h.named ? <span className="highlight-list__name">{item.name}</span> : null}
                          </>
                        ) : (
                          id
                        )}
                      </button>
                      {h.named && item?.delta ? <span className="highlight-list__delta">{formatDelta(item.delta, ' days')}</span> : null}
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
        </div>
      </div>

      <div className="lead__more">
        <details className="lead__summary" ref={summaryRef}>
          <summary>Plain-English summary</summary>
          <div className="summary__body">
            {model.summary.split('\n\n').map((para) => (
              <p key={para}>{para}</p>
            ))}
          </div>
        </details>
        <div className="lead__copy">
          <button type="button" className="button button--quiet" onClick={onCopy}>
            Copy summary
          </button>
          <p className="visually-hidden" role="status" aria-live="polite">
            {status}
          </p>
          {status && (
            <span className="summary__status" aria-hidden="true">
              {status}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
