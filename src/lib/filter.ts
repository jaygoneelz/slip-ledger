import type { ReviewItem, ReviewModel } from './review'

export interface Filters {
  kind: string
  owner: string
  query: string
}

export const NO_FILTERS: Filters = { kind: 'all', owner: 'all', query: '' }

export function isFiltered(f: Filters): boolean {
  return f.kind !== 'all' || f.owner !== 'all' || f.query.trim() !== ''
}

export function matches(item: ReviewItem, f: Filters): boolean {
  const q = f.query.trim().toLowerCase()
  return (f.kind === 'all' || item.kinds.includes(f.kind)) && (f.owner === 'all' || item.owner === f.owner) && (q === '' || item.search.includes(q))
}

/** Items shown in the change list: changed items in group order. */
export function listItems(model: ReviewModel, f: Filters): ReviewItem[] {
  const rank = new Map(model.groups.map((g, i) => [g.id, i]))
  return model.items
    .filter((i) => i.group !== null && rank.has(i.group) && matches(i, f))
    .sort((a, b) => rank.get(a.group!)! - rank.get(b.group!)! || a.order - b.order)
}

/** Items shown in the Gantt: the same filter, plus unchanged rows when nothing narrows the view. */
export function ganttItems(model: ReviewModel, f: Filters, listed: ReviewItem[]): ReviewItem[] {
  if (model.ganttOrder === 'list') return listed
  return model.items.filter((i) => (i.group !== null || !isFiltered(f)) && matches(i, f)).sort((a, b) => a.order - b.order)
}
