import type { ReviewItem, ReviewModel } from './review'

const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** The change list as CSV, one row per change, in the order shown. */
export function changesCsv(model: ReviewModel, items: ReviewItem[]): string {
  const groups = new Map(model.groups.map((g) => [g.id, g.label]))
  const header = ['ID', 'Name', model.ownerLabel, 'Change', 'Days moved', `Finish, ${model.beforeName}`, `Finish, ${model.afterName}`, 'Notes']
  const rows = items.map((c) => [
    c.label,
    c.name,
    model.ownerName ? model.ownerName(c.owner) : c.owner,
    c.group ? groups.get(c.group) ?? c.group : '',
    c.delta,
    c.before?.finish ?? null,
    c.after?.finish ?? null,
    c.chips.filter((chip) => chip.delta === undefined).map((chip) => chip.text).join('; '),
  ])
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n'
}

export function csvFileName(model: ReviewModel): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `slip-ledger-${model.source}-${slug(model.beforeName)}-to-${slug(model.afterName)}.csv`
}
