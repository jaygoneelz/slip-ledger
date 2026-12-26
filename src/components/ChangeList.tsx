import { changesCsv, csvFileName } from '../lib/csv'
import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { formatDelta } from '../lib/dates'
import { formatNumber } from '../lib/format'
import { isFiltered, listItems, NO_FILTERS, type Filters } from '../lib/filter'
import { nextListId } from '../lib/keyboard'
import type { ReviewItem, ReviewModel } from '../lib/review'

interface Props {
  model: ReviewModel
  items: ReviewItem[]
  filters: Filters
  onFilters: (f: Filters) => void
  selectedId: string | null
  onSelect: (id: string) => void
}

export function ChangeList({ model, items, filters, onFilters, selectedId, onSelect }: Props) {
  const itemRefs = useRef(new Map<string, HTMLDivElement>())
  const scrollRef = useRef<HTMLDivElement>(null)
  const all = useMemo(() => listItems(model, NO_FILTERS), [model])

  const owners = useMemo(() => [...new Set(all.map((c) => c.owner))].sort(), [all])
  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of all) for (const k of c.kinds) counts.set(k, (counts.get(k) ?? 0) + 1)
    return counts
  }, [all])

  const ids = items.map((c) => c.id)
  const selectedVisible = selectedId !== null && ids.includes(selectedId)
  const tabStop = selectedVisible ? selectedId : (ids[0] ?? null)
  const filtered = isFiltered(filters)

  // Scroll only the list's own box; scrollIntoView would also move the page on stacked layouts.
  useEffect(() => {
    const box = scrollRef.current
    const el = selectedId ? itemRefs.current.get(selectedId) : undefined
    if (!box || !el) return
    const header = box.querySelector<HTMLElement>('.change-group__title')?.offsetHeight ?? 0
    const top = el.offsetTop
    if (top - header < box.scrollTop) box.scrollTop = top - header
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight
  }, [selectedId])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Keys only reach this handler from the focused option, which is the tab stop when nothing is selected.
    const next = nextListId(ids, selectedVisible ? selectedId : tabStop, e.key)
    if (next === null) {
      if ((e.key === 'Enter' || e.key === ' ') && tabStop) {
        e.preventDefault()
        onSelect(tabStop)
      }
      return
    }
    e.preventDefault()
    onSelect(next)
    itemRefs.current.get(next)?.focus()
  }

  const set = (patch: Partial<Filters>) => onFilters({ ...filters, ...patch })

  const download = () => {
    const url = URL.createObjectURL(new Blob([changesCsv(model, items)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = csvFileName(model)
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="changes panel" aria-labelledby="changes-heading" id="changes">
      <div className="changes__head">
        <h2 id="changes-heading">Changes</h2>
        <p className="changes__count" role="status" aria-live="polite">
          {filtered ? `${formatNumber(items.length)} of ${formatNumber(all.length)}` : `${formatNumber(all.length)} changes`}
        </p>
        <button type="button" className="button button--quiet changes__download" onClick={download} disabled={items.length === 0}>
          Download CSV
        </button>
      </div>

      <div className="filters">
        <div className="field field--search">
          <label htmlFor="change-search">Search</label>
          <input
            id="change-search"
            type="search"
            placeholder={model.searchHint}
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="change-kind">Change type</label>
          <select id="change-kind" value={filters.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="all">All types</option>
            {Object.entries(model.kindLabels)
              .filter(([k]) => kindCounts.has(k))
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {label} ({kindCounts.get(k)})
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="change-owner">{model.ownerLabel}</label>
          <select id="change-owner" value={filters.owner} onChange={(e) => set({ owner: e.target.value })}>
            <option value="all">All</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {model.ownerName ? model.ownerName(o) : o}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="changes__scroll" ref={scrollRef}>
        {items.length === 0 ? (
          <div className="empty">
            <p>No changes match these filters. Try another change type or {model.ownerLabel.toLowerCase()}, or clear them.</p>
            <button type="button" className="button" onClick={() => onFilters(NO_FILTERS)}>
              Clear filters
            </button>
          </div>
        ) : (
          <div className="change-list" role="listbox" aria-label="Changes grouped by impact" onKeyDown={onKeyDown}>
            {model.groups.map((group) => {
              const groupItems = items.filter((c) => c.group === group.id)
              if (groupItems.length === 0) return null
              return (
                <div key={group.id} role="group" aria-labelledby={`group-${group.id}`} className="change-group">
                  <div role="presentation" id={`group-${group.id}`} className={`change-group__title change-group__title--${group.tone}`}>
                    {group.label} <span className="change-group__count">{formatNumber(groupItems.length)}</span>
                  </div>
                  {groupItems.map((c) => {
                    const selected = c.id === selectedId
                    const move = c.chips.find((chip) => chip.delta !== undefined)
                    const flags = c.chips.filter((chip) => chip !== move && chip.tone !== 'neutral' && chip.text !== group.implies)
                    const notes = c.chips.filter((chip) => chip !== move && chip.tone === 'neutral')
                    return (
                      <div
                        key={c.id}
                        ref={(el) => {
                          if (el) itemRefs.current.set(c.id, el)
                          else itemRefs.current.delete(c.id)
                        }}
                        role="option"
                        aria-selected={selected}
                        tabIndex={c.id === tabStop ? 0 : -1}
                        className={`change-item${selected ? ' is-selected' : ''}`}
                        onClick={() => onSelect(c.id)}
                      >
                        <span className="change-item__title">
                          <span className="task-id">{c.label}</span>
                          <span className={c.removed ? 'is-removed' : undefined}>{c.name}</span>
                        </span>
                        {move && <span className={`change-item__delta${move.delta! < 0 ? ' is-early' : ''}`}>{formatDelta(move.delta!, ' days')}</span>}
                        <span className="change-item__owner">{c.meta.slice(0, 2).join(' · ')}</span>
                        {(flags.length > 0 || notes.length > 0) && (
                          <span className="change-item__notes">
                            {flags.map((chip) => (
                              <span key={chip.text} className={`flag flag--${chip.tone}`}>
                                {chip.text}
                              </span>
                            ))}
                            {notes.length > 0 && <span className="change-item__more">{notes.map((n) => n.text).join(' · ')}</span>}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        )}
      </div>
      <p className="hint">Use ↑ ↓ to move through changes.</p>
    </section>
  )
}
