/** Thousands separators without relying on the runtime locale. */
export function formatNumber(n: number): string {
  const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return n < 0 ? `−${s}` : s
}

export function formatMoney(n: number | null): string | null {
  if (n === null) return null
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}bn`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}m`
  if (n >= 1e3) return `$${Math.round(n / 1e3)}k`
  return `$${formatNumber(n)}`
}

export function percent(part: number, whole: number): string {
  return whole === 0 ? '0%' : `${Math.round((part / whole) * 100)}%`
}

/** "up from 70 (20%) in the May report", comparing two shares of a whole. */
export function changeFrom(now: number, nowOf: number, before: number, beforeOf: number, where: string): string {
  const a = nowOf ? now / nowOf : 0
  const b = beforeOf ? before / beforeOf : 0
  const dir = Math.round(a * 100) === Math.round(b * 100) ? 'same share as' : a > b ? 'up from' : 'down from'
  return `${dir} ${formatNumber(before)} (${percent(before, beforeOf)}) ${where}`
}

export const count = (n: number, noun: string) => `${formatNumber(n)} ${noun}${n === 1 ? '' : 's'}`

export function days(n: number): string {
  const a = Math.abs(n)
  return `${formatNumber(a)} day${a === 1 ? '' : 's'}`
}
