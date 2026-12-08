import { useMemo, useState } from 'react'
import { ChangeList } from './components/ChangeList'
import { DetailsPanel } from './components/DetailsPanel'
import { FileLoader } from './components/FileLoader'
import { Gantt } from './components/Gantt'
import { ImpactSummary } from './components/ImpactSummary'
import baselineJson from './data/baseline.json'
import updateJson from './data/update.json'
import { diffSchedules } from './lib/diff'
import { buildRows } from './lib/rows'
import type { Schedule } from './lib/types'

const DEMO = { baseline: baselineJson as Schedule, update: updateJson as Schedule }

export function App() {
  const [pair, setPair] = useState(DEMO)
  const [isDemo, setIsDemo] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Bumped on every selection so the Gantt re-scrolls even when the same task is picked again.
  const [selectionTick, setSelectionTick] = useState(0)

  const diff = useMemo(() => diffSchedules(pair.baseline, pair.update), [pair])
  const rows = useMemo(() => buildRows(diff), [diff])

  const select = (id: string) => {
    setSelectedId(id)
    setSelectionTick((n) => n + 1)
  }

  const load = (baseline: Schedule, update: Schedule, demo: boolean) => {
    setPair({ baseline, update })
    setIsDemo(demo)
    setSelectedId(null)
  }

  return (
    <>
      <a className="skip-link" href="#changes">
        Skip to changes
      </a>
      <header className="app-header">
        <div className="app-header__title">
          <h1>Schedule Change Review</h1>
          <p className="app-header__compare">
            <span>{diff.baseline.name}</span>
            <span aria-hidden="true"> → </span>
            <span className="visually-hidden"> compared with </span>
            <span>{diff.update.name}</span>
            {isDemo && <span className="tag tag--muted">Fictional demo data</span>}
          </p>
        </div>
        <FileLoader onLoad={(b, u) => load(b, u, false)} onReset={() => load(DEMO.baseline, DEMO.update, true)} isDemo={isDemo} />
      </header>

      <main className="app-main">
        <ImpactSummary diff={diff} onSelect={select} />
        <div className="workspace">
          <ChangeList diff={diff} selectedId={selectedId} onSelect={select} />
          <Gantt diff={diff} rows={rows} selectedId={selectedId} selectionTick={selectionTick} onSelect={select} />
          <DetailsPanel diff={diff} selectedId={selectedId} onSelect={select} />
        </div>
      </main>

      <footer className="app-footer">
        <p>
          Dates are calendar days; links are finish-to-start. All project, task and company names in the demo are fictional. Built by{' '}
          <a href="https://jaygoneelz.github.io">Jay Neelanarayanan</a> ·{' '}
          <a href="https://github.com/jaygoneelz/schedule-review">Source</a>
        </p>
      </footer>
    </>
  )
}
