import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { nextListId } from '../lib/keyboard'
import { CHANGE_KIND_LABELS, changeChips, IMPACT_LABELS } from '../lib/labels'
import type { ChangeKind, ImpactGroup, ScheduleDiff } from '../lib/types'

interface Props {
  diff: ScheduleDiff
  selectedId: string | null
  onSelect: (id: string) => void
}

const GROUPS: ImpactGroup[] = ['finish', 'critical', 'other']
const KINDS = Object.keys(CHANGE_KIND_LABELS) as ChangeKind[]

export function ChangeList({ diff, selectedId, onSelect }: Props) {
  const [kind, setKind] = useState<ChangeKind | 'all'>('all')
  const [owner, setOwner] = useState('all')
  const [query, setQuery] = useState('')
  const itemRefs = useRef(new Map<string, HTMLDivElement>())

  const owners = useMemo(() => [...new Set(diff.changes.map((c) => c.owner))].sort(), [diff])
  const kindCounts = useMemo(() => {
    const counts = new Map<ChangeKind, number>()
    for (const c of diff.changes) for (const k of c.kinds) counts.set(k, (counts.get(k) ?? 0) + 1)
    return counts
  }, [diff])

  useEffect(() => {
    setKind('all')
    setOwner('all')
    setQuery('')
  }, [diff])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return diff.changes.filter(
      (c) =>
        (kind === 'all' || c.kinds.includes(kind)) &&
        (owner === 'all' || c.owner === owner) &&
        (q === '' || `${c.id} ${c.name} ${c.owner}`.toLowerCase().includes(q)),
    )
  }, [diff, kind, owner, query])

  const ids = visible.map((c) => c.id)
  const selectedVisible = selectedId !== null && ids.includes(selectedId)
  const tabStop = selectedVisible ? selectedId : (ids[0] ?? null)
  const filtered = kind !== 'all' || owner !== 'all' || query.trim() !== ''

  // Keep the selected item visible when it was chosen elsewhere (Gantt, summary, successor links).
  useEffect(() => {
    if (selectedId) itemRefs.current.get(selectedId)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = nextListId(ids, selectedVisible ? selectedId : null, e.key)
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

  const clear = () => {
    setKind('all')
    setOwner('all')
    setQuery('')
  }

  return (
    <section className="changes panel" aria-labelledby="changes-heading" id="changes">
      <div className="changes__head">
        <h2 id="changes-heading">Changes</h2>
        <p className="changes__count" role="status" aria-live="polite">
          {filtered ? `${visible.length} of ${diff.changes.length}` : `${diff.changes.length} changes`}
        </p>
      </div>

      <div className="filters">
        <div className="field field--search">
          <label htmlFor="change-search">Search</label>
          <input
            id="change-search"
            type="search"
            placeholder="Task id, name or company"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="change-kind">Change type</label>
          <select id="change-kind" value={kind} onChange={(e) => setKind(e.target.value as ChangeKind | 'all')}>
            <option value="all">All types</option>
            {KINDS.filter((k) => kindCounts.has(k)).map((k) => (
              <option key={k} value={k}>
                {CHANGE_KIND_LABELS[k]} ({kindCounts.get(k)})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="change-owner">Subcontractor</label>
          <select id="change-owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="all">All subcontractors</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="changes__scroll">
        {visible.length === 0 ? (
          <div className="empty">
            <p>No changes match these filters.</p>
            <button type="button" className="button" onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : (
          <div className="change-list" role="listbox" aria-label="Changes grouped by impact" onKeyDown={onKeyDown}>
            {GROUPS.map((group) => {
              const items = visible.filter((c) => c.impact === group)
              if (items.length === 0) return null
              return (
                <div key={group} role="group" aria-labelledby={`group-${group}`} className="change-group">
                  <div role="presentation" id={`group-${group}`} className={`change-group__title change-group__title--${group}`}>
                    {IMPACT_LABELS[group]} <span className="change-group__count">{items.length}</span>
                  </div>
                  {items.map((c) => {
                    const selected = c.id === selectedId
                    return (
                      <div
                        key={c.id}
                        id={`change-${c.id}`}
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
                          <span className="task-id">{c.id}</span>
                          <span className={c.kinds.includes('removed') ? 'is-removed' : undefined}>{c.name}</span>
                        </span>
                        <span className="change-item__owner">{c.owner}</span>
                        <span className="chips">
                          {changeChips(c).map((chip) => (
                            <span key={chip.text} className={`chip chip--${chip.tone}`}>
                              {chip.text}
                            </span>
                          ))}
                        </span>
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
