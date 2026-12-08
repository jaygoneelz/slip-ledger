/** The part of the app state that a shared link carries. Uploaded files can't be shared. */
export interface LinkState {
  source: 'nyc' | 'uk' | 'sample'
  from?: string
  to?: string
  item?: string
}

const PERIOD = /^\d{6}$/
const SOURCES = ['uk', 'sample'] as const

export function readLink(search: string): LinkState {
  const q = new URLSearchParams(search)
  const source = SOURCES.find((s) => s === q.get('data')) ?? 'nyc'
  const from = q.get('from') ?? undefined
  const to = q.get('to') ?? undefined
  const item = q.get('item')?.trim() || undefined
  const dated = source !== 'sample'
  return {
    source,
    ...(dated && from && PERIOD.test(from) ? { from } : {}),
    ...(dated && to && PERIOD.test(to) ? { to } : {}),
    ...(item ? { item } : {}),
  }
}

export function writeLink(state: LinkState): string {
  const q = new URLSearchParams()
  if (state.source !== 'nyc') q.set('data', state.source)
  if (state.source !== 'sample' && state.from) q.set('from', state.from)
  if (state.source !== 'sample' && state.to) q.set('to', state.to)
  if (state.item) q.set('item', state.item)
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** Uses the requested periods when both exist and are in order, otherwise the latest pair. */
export function resolvePeriods(periods: string[], from?: string, to?: string): { from: string; to: string } {
  const latest = { from: periods[periods.length - 2]!, to: periods[periods.length - 1]! }
  if (from && to && from < to && periods.includes(from) && periods.includes(to)) return { from, to }
  if (to && periods.includes(to) && periods.indexOf(to) > 0) return { from: periods[periods.indexOf(to) - 1]!, to }
  return latest
}
