const DAY_MS = 86_400_000
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!))
  return d.toISOString().slice(0, 10) === value
}

/** Whole days since the Unix epoch, timezone-independent. */
export function toDay(iso: string): number {
  const m = ISO_DATE.exec(iso)
  if (!m) throw new Error(`Invalid date "${iso}"`)
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / DAY_MS
}

export function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(fromIso: string, toIso: string): number {
  return toDay(toIso) - toDay(fromIso)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDate(iso: string): string {
  const d = new Date(toDay(iso) * DAY_MS)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

export function monthLabel(iso: string): string {
  const d = new Date(toDay(iso) * DAY_MS)
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`
}

export function formatDelta(days: number, unit = 'd'): string {
  if (days === 0) return `0${unit}`
  const abs = String(Math.abs(days)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${days > 0 ? '+' : '−'}${abs}${unit}`
}

export function pluralDays(n: number): string {
  const a = Math.abs(n)
  return `${a} day${a === 1 ? '' : 's'}`
}
