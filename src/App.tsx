import { useEffect, useMemo, useRef, useState } from 'react'
import { ChangeList } from './components/ChangeList'
import { DetailsPanel } from './components/DetailsPanel'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FileLoader } from './components/FileLoader'
import { Gantt } from './components/Gantt'
import { ImpactSummary } from './components/ImpactSummary'
import { SourceBar } from './components/SourceBar'
import baselineJson from './data/baseline.json'
import updateJson from './data/update.json'
import { diffSchedules } from './lib/diff'
import { ganttItems, listItems, NO_FILTERS, type Filters } from './lib/filter'
import { readLink, resolvePeriods, writeLink } from './lib/link'
import { decodeNyc, type NycDataset, type RawNycFile } from './lib/nyc/data'
import { nycReviewModel } from './lib/nyc/review'
import type { ReviewModel } from './lib/review'
import { taskReviewModel } from './lib/taskReview'
import type { Schedule } from './lib/types'

export type SourceId = 'nyc' | 'sample' | 'files'

const SAMPLE = { baseline: baselineJson as Schedule, update: updateJson as Schedule }

type NycState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: NycDataset }

function useNycData(enabled: boolean, attempt: number): NycState {
  const [state, setState] = useState<NycState>({ status: 'loading' })
  const loaded = state.status === 'ready'
  useEffect(() => {
    if (!enabled || loaded) return
    let cancelled = false
    setState({ status: 'loading' })
    fetch(`${import.meta.env.BASE_URL}data/nyc.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<RawNycFile>
      })
      .then((raw) => !cancelled && setState({ status: 'ready', data: decodeNyc(raw) }))
      .catch((e: Error) => !cancelled && setState({ status: 'error', message: e.message }))
    return () => {
      cancelled = true
    }
  }, [enabled, attempt, loaded])
  return state
}

export function App() {
  const initial = useMemo(() => readLink(window.location.search), [])
  // The item a shared link asked for, selected once its comparison has been built.
  const pendingItem = useRef(initial.item ?? null)
  const [source, setSource] = useState<SourceId>(initial.source)
  const [files, setFiles] = useState<{ baseline: Schedule; update: Schedule } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const nyc = useNycData(source === 'nyc', attempt)
  const [periods, setPeriods] = useState<{ from: string; to: string } | null>(null)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Bumped on every selection so the Gantt re-scrolls even when the same item is picked again.
  const [selectionTick, setSelectionTick] = useState(0)

  useEffect(() => {
    if (nyc.status === 'ready' && !periods) {
      setPeriods(resolvePeriods(nyc.data.periods, initial.from, initial.to))
    }
  }, [nyc, periods, initial])

  const built = useMemo((): { model: ReviewModel | null; error: Error | null } => {
    try {
      if (source === 'nyc') {
        return { model: nyc.status === 'ready' && periods ? nycReviewModel(nyc.data, periods.from, periods.to) : null, error: null }
      }
      const pair = source === 'files' && files ? files : SAMPLE
      return { model: taskReviewModel(diffSchedules(pair.baseline, pair.update)), error: null }
    } catch (e) {
      return { model: null, error: e as Error }
    }
  }, [source, nyc, periods, files])
  const model = built.model

  useEffect(() => {
    setFilters(NO_FILTERS)
    const wanted = pendingItem.current
    if (model && wanted) {
      pendingItem.current = null
      if (model.items.some((i) => i.id === wanted)) {
        setSelectedId(wanted)
        setSelectionTick((n) => n + 1)
        return
      }
    }
    setSelectedId(null)
  }, [model])

  // Keep the address bar in step so any view can be shared by copying the URL.
  useEffect(() => {
    if (!model) return
    const link =
      source === 'files'
        ? ''
        : writeLink({ source, from: periods?.from, to: periods?.to, item: selectedId ?? undefined })
    window.history.replaceState(null, '', `${window.location.pathname}${link}`)
  }, [model, source, periods, selectedId])

  const listed = useMemo(() => (model ? listItems(model, filters) : []), [model, filters])
  const charted = useMemo(() => (model ? ganttItems(model, filters, listed) : []), [model, filters, listed])

  const select = (id: string) => {
    setSelectedId(id)
    setSelectionTick((n) => n + 1)
  }

  return (
    <>
      <a className="skip-link" href="#changes">
        Skip to changes
      </a>
      <header className="app-header">
        <div className="app-header__title">
          <h1>Slip Ledger</h1>
          <p className="app-header__tagline">What moved between two schedule updates, and whether anyone said why.</p>
        </div>
        <FileLoader
          onLoad={(baseline, update) => {
            setFiles({ baseline, update })
            setSource('files')
          }}
        />
      </header>

      <main className="app-main">
        <SourceBar
          source={source}
          onSource={setSource}
          hasFiles={!!files}
          nyc={nyc.status === 'ready' ? nyc.data : null}
          periods={periods}
          onPeriods={setPeriods}
          model={model}
        />

        {source === 'nyc' && nyc.status === 'loading' && (
          <div className="panel status-panel" role="status">
            Loading NYC capital project reports…
          </div>
        )}
        {source === 'nyc' && nyc.status === 'error' && (
          <div className="panel status-panel" role="alert">
            <p>Couldn't load the NYC data ({nyc.message}). Check your connection and try again, or switch to the sample programme.</p>
            <div className="status-panel__actions">
              <button type="button" className="button" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
              <button type="button" className="button button--quiet" onClick={() => setSource('sample')}>
                Use the sample programme
              </button>
            </div>
          </div>
        )}

        {built.error && (
          <div className="panel status-panel" role="alert">
            <p>Couldn't compare these schedules ({built.error.message}).</p>
            <div className="status-panel__actions">
              <button type="button" className="button" onClick={() => setSource('sample')}>
                Switch to the sample programme
              </button>
            </div>
          </div>
        )}

        {model && (
          <ErrorBoundary onReset={() => setSource('sample')}>
            <ImpactSummary model={model} onSelect={select} />
            <div className="workspace">
              <ChangeList model={model} items={listed} filters={filters} onFilters={setFilters} selectedId={selectedId} onSelect={select} />
              <Gantt model={model} items={charted} selectedId={selectedId} selectionTick={selectionTick} onSelect={select} />
              <DetailsPanel model={model} selectedId={selectedId} onSelect={select} shareable={source !== 'files'} />
            </div>
          </ErrorBoundary>
        )}
      </main>

      <footer className="app-footer">
        <p>
          NYC data: <a href="https://data.cityofnewyork.us/d/95tx-snak">Capital Projects Dashboard schedule history</a> and{' '}
          <a href="https://data.cityofnewyork.us/d/fb86-vt7u">budget and schedule</a>, NYC Open Data, Mayor's Office of Operations. The sample
          contractor programme is fictional. Built by <a href="https://jaygoneelz.github.io">Jay Neelanarayanan</a> ·{' '}
          <a href="https://github.com/jaygoneelz/slip-ledger">Source</a>
        </p>
      </footer>
    </>
  )
}
