import { useMemo, useRef, useState } from 'react'
import { formatDate, pluralDays } from '../lib/dates'
import { buildImpactSummary } from '../lib/summary'
import type { ScheduleDiff } from '../lib/types'

interface Props {
  diff: ScheduleDiff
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

export function ImpactSummary({ diff, onSelect }: Props) {
  const text = useMemo(() => buildImpactSummary(diff), [diff])
  const [status, setStatus] = useState('')
  const timer = useRef<number | undefined>(undefined)

  const drivers = diff.changes.filter((c) => c.impact === 'finish')
  const newlyCritical = diff.changes.filter((c) => c.kinds.includes('nowCritical') || (c.kinds.includes('added') && c.isCritical))
  const delta = diff.finishDelta

  const onCopy = async () => {
    const ok = await copyText(text)
    setStatus(ok ? 'Summary copied to clipboard' : 'Copy failed. Select the text and copy it manually.')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus(''), 4000)
  }

  return (
    <section className="summary panel" aria-labelledby="summary-heading">
      <div className="summary__figures">
        <h2 id="summary-heading">Impact summary</h2>
        <dl className="figures">
          <div className="figure">
            <dt>Baseline finish</dt>
            <dd>{formatDate(diff.baselineFinish)}</dd>
          </div>
          <div className="figure">
            <dt>Updated finish</dt>
            <dd>{formatDate(diff.updateFinish)}</dd>
          </div>
          <div className={`figure ${delta > 0 ? 'figure--late' : delta < 0 ? 'figure--early' : ''}`}>
            <dt>Finish change</dt>
            <dd>{delta === 0 ? 'No change' : `${pluralDays(delta)} ${delta > 0 ? 'later' : 'earlier'}`}</dd>
          </div>
          <div className="figure">
            <dt>Changed tasks</dt>
            <dd>{diff.changes.length}</dd>
          </div>
        </dl>
        {(drivers.length > 0 || newlyCritical.length > 0) && (
          <div className="summary__links">
            {drivers.length > 0 && (
              <p>
                <span className="summary__links-label">Drivers:</span>{' '}
                {drivers.map((c) => (
                  <button key={c.id} type="button" className="link-button" onClick={() => onSelect(c.id)}>
                    {c.id} {c.name}
                  </button>
                ))}
              </p>
            )}
            {newlyCritical.length > 0 && (
              <p>
                <span className="summary__links-label">Newly critical:</span>{' '}
                {newlyCritical.map((c) => (
                  <button key={c.id} type="button" className="link-button" onClick={() => onSelect(c.id)}>
                    {c.id}
                  </button>
                ))}
              </p>
            )}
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
        <div className="summary__body" id="summary-text">
          {text.split('\n\n').map((para) => (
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
