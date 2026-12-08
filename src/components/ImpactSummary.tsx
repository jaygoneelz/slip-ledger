import { useMemo, useRef, useState } from 'react'
import type { ReviewModel } from '../lib/review'

interface Props {
  model: ReviewModel
  onSelect: (id: string) => void
}

async function copyText(text: string): Promise<boolean> {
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
  const timer = useRef<number | undefined>(undefined)
  const byId = useMemo(() => new Map(model.items.map((i) => [i.id, i])), [model])

  const onCopy = async () => {
    const ok = await copyText(model.summary)
    setStatus(ok ? 'Summary copied to clipboard' : 'Copy failed. Select the text and copy it manually.')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus(''), 4000)
  }

  return (
    <section className="summary panel" aria-labelledby="summary-heading">
      <div className="summary__figures">
        <h2 id="summary-heading">Impact summary</h2>
        <dl className="figures">
          {model.figures.map((f) => (
            <div key={f.label} className={`figure${f.tone ? ` figure--${f.tone}` : ''}`}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
        {model.highlights.length > 0 && (
          <div className="summary__links">
            {model.highlights.map((h) => (
              <div key={h.label}>
                <span className="summary__links-label">{h.label}:</span>
                <ul className={h.named ? 'highlight-list highlight-list--named' : 'highlight-list'}>
                  {h.ids.map((id) => {
                    const item = byId.get(id)
                    return (
                      <li key={id}>
                        <button type="button" className="link-button" onClick={() => onSelect(id)}>
                          {item ? (h.named ? `${item.label} ${item.name}` : item.label) : id}
                        </button>
                        {h.named && item?.delta ? <span className="delta delta--late"> +{item.delta.toLocaleString('en-GB')}d</span> : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="summary__text">
        <div className="summary__text-head">
          <h3>Plain-English summary</h3>
          <button type="button" className="button" onClick={onCopy}>
            Copy summary
          </button>
        </div>
        <div className="summary__body">
          {model.summary.split('\n\n').map((para) => (
            <p key={para}>{para}</p>
          ))}
        </div>
        <p className="visually-hidden" role="status" aria-live="polite">
          {status}
        </p>
        {status && (
          <p className="summary__status" aria-hidden="true">
            {status}
          </p>
        )}
      </div>
    </section>
  )
}
