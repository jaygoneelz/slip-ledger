import { useEffect, useMemo, useRef, useState } from 'react'
import { ChangeList } from './components/ChangeList'
import { DetailsPanel } from './components/DetailsPanel'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FileLoader } from './components/FileLoader'
import { Gantt } from './components/Gantt'
import { copyText, ImpactSummary } from './components/ImpactSummary'
import { SourceBar } from './components/SourceBar'
import baselineJson from './data/baseline.json'
import updateJson from './data/update.json'
import { formatDelta } from './lib/dates'
import { diffSchedules } from './lib/diff'
import { ganttItems, listItems, NO_FILTERS, type Filters } from './lib/filter'
import { readLink, resolvePeriods, writeLink } from './lib/link'
import { decodeNyc, periodLabel, type RawNycFile } from './lib/nyc/data'
import { nycReviewModel } from './lib/nyc/review'
import { decodeUk, ukPeriodLabel, type RawUkFile } from './lib/uk/data'
import { ukReviewModel } from './lib/uk/review'
import type { ReviewModel } from './lib/review'
import { taskReviewModel } from './lib/taskReview'
import type { Schedule } from './lib/types'

export type SourceId = 'nyc' | 'uk' | 'sample' | 'files'

const SAMPLE = { baseline: baselineJson as Schedule, update: updateJson as Schedule }

type Remote<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

/** Loads a published snapshot once, the first time its source is picked. */
function useSnapshot<Raw, T>(file: string, decode: (raw: Raw) => T, enabled: boolean, attempt: number): Remote<T> {
  const [state, setState] = useState<Remote<T>>({ status: 'loading' })
  const loaded = state.status === 'ready'
  useEffect(() => {
    if (!enabled || loaded) return
    let cancelled = false
    setState({ status: 'loading' })
    fetch(`${import.meta.env.BASE_URL}data/${file}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<Raw>
      })
      .then((raw) => !cancelled && setState({ status: 'ready', data: decode(raw) }))
      .catch((e: Error) => !cancelled && setState({ status: 'error', message: e.message }))
    return () => {
      cancelled = true
    }
  }, [file, decode, enabled, attempt, loaded])
  return state
}

const DATA_NAMES: Record<'nyc' | 'uk', string> = { nyc: 'NYC capital project reports', uk: 'UK major projects returns' }

export function App() {
  const initial = useMemo(() => readLink(window.location.search), [])
  // The item a shared link asked for, selected once its comparison has been built.
  const pendingItem = useRef(initial.item ?? null)
  // The item picked on load rather than by the reader; kept out of the shareable link.
  const autoSelected = useRef<string | null>(null)
  const [source, setSource] = useState<SourceId>(initial.source)
  const [files, setFiles] = useState<{ baseline: Schedule; update: Schedule } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [shareStatus, setShareStatus] = useState('')
  const shareTimer = useRef<number | undefined>(undefined)
  const shareView = async () => {
    const ok = await copyText(window.location.href)
    setShareStatus(ok ? 'Link copied' : 'Copy failed')
    window.clearTimeout(shareTimer.current)
    shareTimer.current = window.setTimeout(() => setShareStatus(''), 3000)
  }
  const nyc = useSnapshot<RawNycFile, ReturnType<typeof decodeNyc>>('nyc.json', decodeNyc, source === 'nyc', attempt)
  const uk = useSnapshot<RawUkFile, ReturnType<typeof decodeUk>>('uk.json', decodeUk, source === 'uk', attempt)
  const remote = source === 'nyc' ? nyc : source === 'uk' ? uk : null
  const available = remote?.status === 'ready' ? remote.data.periods : null
  // Each dated source keeps its own pair, so switching away and back keeps the choice.
  const [chosen, setChosen] = useState<Partial<Record<SourceId, { from: string; to: string }>>>({})
  const periods = chosen[source] ?? null
  const setPeriods = (p: { from: string; to: string }) => setChosen((c) => ({ ...c, [source]: p }))
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Bumped on every selection so the Gantt re-scrolls even when the same item is picked again.
  const [selectionTick, setSelectionTick] = useState(0)

  useEffect(() => {
    if (!available || periods) return
    const fromLink = initial.source === source
    setChosen((c) => ({ ...c, [source]: resolvePeriods(available, fromLink ? initial.from : undefined, fromLink ? initial.to : undefined) }))
  }, [available, periods, initial, source])

  const built = useMemo((): { model: ReviewModel | null; error: Error | null } => {
    try {
      if (source === 'nyc') {
        return { model: nyc.status === 'ready' && periods ? nycReviewModel(nyc.data, periods.from, periods.to) : null, error: null }
      }
      if (source === 'uk') {
        return { model: uk.status === 'ready' && periods ? ukReviewModel(uk.data, periods.from, periods.to) : null, error: null }
      }
      const pair = source === 'files' && files ? files : SAMPLE
      return { model: taskReviewModel(diffSchedules(pair.baseline, pair.update)), error: null }
    } catch (e) {
      return { model: null, error: e as Error }
    }
  }, [source, nyc, uk, periods, files])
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
    // Open on the top change so the details panel starts with something to read.
    const first = model ? (listItems(model, NO_FILTERS)[0]?.id ?? null) : null
    autoSelected.current = first
    setSelectedId(first)
    setSelectionTick((n) => n + 1)
  }, [model])

  // Keep the address bar in step so any view can be shared by copying the URL.
  useEffect(() => {
    if (!model) return
    const link =
      source === 'files'
        ? ''
        : writeLink({ source, from: periods?.from, to: periods?.to, item: selectedId && selectedId !== autoSelected.current ? selectedId : undefined })
    window.history.replaceState(null, '', `${window.location.pathname}${link}`)
  }, [model, source, periods, selectedId])

  const listed = useMemo(() => (model ? listItems(model, filters) : []), [model, filters])
  const charted = useMemo(() => (model ? ganttItems(model, filters, listed) : []), [model, filters, listed])
  // Hide the details of a project the filters have taken out of view.
  const shownId = selectedId && (listed.some((i) => i.id === selectedId) || charted.some((i) => i.id === selectedId)) ? selectedId : null

  const select = (id: string) => {
    autoSelected.current = null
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
          <p className="app-header__tagline">What moved between two schedule updates, and whether anyone said why</p>
        </div>
        <div className="app-header__actions">
          {source !== 'files' && (
            <button
              type="button"
              className="button button--quiet app-header__share"
              onClick={shareView}
              aria-live="polite"
              aria-label={shareStatus ? undefined : 'Copy link to this view'}
            >
              {shareStatus || (
                <>
                  Copy link<span className="app-header__share-long"> to this view</span>
                </>
              )}
            </button>
          )}
          <FileLoader
            onLoad={(baseline, update) => {
              setFiles({ baseline, update })
              setSource('files')
            }}
          />
        </div>
      </header>

      <main className="app-main">
        <SourceBar
          source={source}
          onSource={setSource}
          hasFiles={!!files}
          available={available}
          labelOf={source === 'uk' ? ukPeriodLabel : periodLabel}
          fetchedAt={remote?.status === 'ready' ? remote.data.source.fetchedAt : null}
          periods={periods}
          onPeriods={setPeriods}
          model={model}
        />

        {(source === 'nyc' || source === 'uk') && remote?.status === 'loading' && (
          <div className="skeleton" role="status" aria-busy="true">
            <span className="visually-hidden">Loading {DATA_NAMES[source]}…</span>
            <div className="skeleton__block skeleton__headline" />
            <div className="skeleton__row">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton__block skeleton__figure" />
              ))}
            </div>
            <div className="skeleton__workspace">
              <div className="skeleton__block skeleton__list" />
              <div className="skeleton__block skeleton__chart" />
            </div>
          </div>
        )}
        {(source === 'nyc' || source === 'uk') && remote?.status === 'error' && (
          <div className="panel status-panel" role="alert">
            <p>Couldn't load the {DATA_NAMES[source]} ({remote.message}). Check your connection and try again, or switch to the sample programme.</p>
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
            <table className="print-only print-table">
              <caption>
                Top {Math.min(20, listed.length)} of {listed.length} changes, {model.afterName} compared with the {model.beforeName}
              </caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Name</th>
                  <th scope="col">Change</th>
                  <th scope="col">Days moved</th>
                </tr>
              </thead>
              <tbody>
                {listed.slice(0, 20).map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>{c.name}</td>
                    <td>{model.groups.find((g) => g.id === c.group)?.label ?? ''}</td>
                    <td>{c.delta === null ? '' : formatDelta(c.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="workspace">
              <ChangeList model={model} items={listed} filters={filters} onFilters={setFilters} selectedId={selectedId} onSelect={select} />
              <Gantt
                model={model}
                items={charted}
                selectedId={selectedId}
                selectionTick={selectionTick}
                onSelect={select}
                onClear={() => setFilters(NO_FILTERS)}
              />
              <DetailsPanel model={model} selectedId={shownId} onSelect={select} shareable={source !== 'files'} />
            </div>
          </ErrorBoundary>
        )}
      </main>

      <footer className="app-footer">
        <p>
          NYC data: <a href="https://data.cityofnewyork.us/d/95tx-snak">Capital Projects Dashboard schedule history</a> and{' '}
          <a href="https://data.cityofnewyork.us/d/fb86-vt7u">budget and schedule</a>, NYC Open Data, Mayor's Office of Operations. UK data:{' '}
          <a href="https://www.gov.uk/government/collections/major-projects-data">Government Major Projects Portfolio data</a>, NISTA, Open
          Government Licence v3.0. The sample
          contractor programme is fictional. Built by <a href="https://jaygoneelz.github.io">Jay Neelanarayanan</a> ·{' '}
          <a href="https://github.com/jaygoneelz/slip-ledger">Source</a>
        </p>
      </footer>
    </>
  )
}
