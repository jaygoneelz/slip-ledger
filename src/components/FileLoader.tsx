import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { parseScheduleFile, ScheduleParseError } from '../lib/parse'
import type { Schedule } from '../lib/types'

interface Props {
  onLoad: (baseline: Schedule, update: Schedule) => void
}

async function readSchedule(file: File, role: string): Promise<Schedule> {
  try {
    return parseScheduleFile(await file.text(), file.name)
  } catch (e) {
    const message = e instanceof ScheduleParseError ? e.message : 'Could not read the file'
    throw new Error(`${role} (${file.name}): ${message}`)
  }
}

export function FileLoader({ onLoad }: Props) {
  const id = useId()
  const [baseline, setBaseline] = useState<File | null>(null)
  const [update, setUpdate] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const summaryRef = useRef<HTMLElement>(null)

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      setOpen(false)
      summaryRef.current?.focus()
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!baseline || !update) {
      setError('Choose both a baseline and an update file.')
      return
    }
    try {
      const [b, u] = await Promise.all([readSchedule(baseline, 'Baseline'), readSchedule(update, 'Update')])
      setError('')
      onLoad(b, u)
      setOpen(false)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="loader">
      <details className="loader__details" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} onKeyDown={onKeyDown}>
        <summary className="button" ref={summaryRef}>Compare your own schedules</summary>
        <form className="loader__form" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor={`${id}-baseline`}>Baseline (JSON or CSV)</label>
            <input id={`${id}-baseline`} type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => setBaseline(e.target.files?.[0] ?? null)} />
          </div>
          <div className="field">
            <label htmlFor={`${id}-update`}>Update (JSON or CSV)</label>
            <input id={`${id}-update`} type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => setUpdate(e.target.files?.[0] ?? null)} />
          </div>
          <p className="small muted">
            Columns: id, name, start, finish (YYYY-MM-DD), duration, predecessors (separated by ;), owner, percentComplete, note (optional).
            Files stay in your browser.
          </p>
          {error && (
            <p className="callout callout--error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button button--primary">
            Compare schedules
          </button>
        </form>
      </details>
    </div>
  )
}
