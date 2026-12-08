import { topologicalOrder } from './criticalPath'
import { daysBetween, isIsoDate } from './dates'
import type { Schedule, Task } from './types'

export class ScheduleParseError extends Error {}

export const CSV_COLUMNS = ['id', 'name', 'start', 'finish', 'duration', 'predecessors', 'owner', 'percentComplete', 'note'] as const

/** RFC 4180 CSV: quoted fields, escaped quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"' && field === '') {
      // Quotes only open a quoted field at its start, so `6" pipe` stays literal.
      quoted = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (quoted) throw new ScheduleParseError('CSV has an unclosed quote')
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function splitPredecessors(value: unknown): unknown {
  if (typeof value !== 'string') return value
  return value
    .split(/[;|\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function csvToRecords(text: string): Record<string, unknown>[] {
  const [header, ...body] = parseCsv(text.replace(/^﻿/, ''))
  if (!header) throw new ScheduleParseError('CSV file is empty')
  const cols = header.map((h) => h.trim())
  const missing = CSV_COLUMNS.filter((c) => c !== 'note' && !cols.includes(c))
  if (missing.length > 0) throw new ScheduleParseError(`CSV is missing column(s): ${missing.join(', ')}`)
  return body.map((cells) => Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? ''])))
}

function toTask(raw: unknown, index: number): Task {
  const where = `Task ${index + 1}`
  if (typeof raw !== 'object' || raw === null) throw new ScheduleParseError(`${where} is not an object`)
  const r = raw as Record<string, unknown>
  const str = (key: string) => {
    const raw = r[key]
    const v = typeof raw === 'number' ? String(raw) : raw
    if (typeof v !== 'string' || v.trim() === '') throw new ScheduleParseError(`${where}: "${key}" is required`)
    return v.trim()
  }
  const num = (key: string) => {
    const raw = r[key]
    if (typeof raw === 'string' && raw.trim() === '') throw new ScheduleParseError(`${where}: "${key}" must be a number`)
    const v = typeof raw === 'string' ? Number(raw.trim()) : raw
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new ScheduleParseError(`${where}: "${key}" must be a number`)
    return v
  }
  const id = str('id')
  const label = `Task ${id}`
  const start = str('start')
  const finish = str('finish')
  if (!isIsoDate(start)) throw new ScheduleParseError(`${label}: start "${start}" is not a YYYY-MM-DD date`)
  if (!isIsoDate(finish)) throw new ScheduleParseError(`${label}: finish "${finish}" is not a YYYY-MM-DD date`)
  if (daysBetween(start, finish) < 0) throw new ScheduleParseError(`${label}: finish is before start`)
  const preds = splitPredecessors(r.predecessors ?? [])
  if (!Array.isArray(preds) || preds.some((p) => typeof p !== 'string')) {
    throw new ScheduleParseError(`${label}: "predecessors" must be a list of task ids`)
  }
  const percentComplete = num('percentComplete')
  if (percentComplete < 0 || percentComplete > 100) throw new ScheduleParseError(`${label}: percentComplete must be 0–100`)
  const note = typeof r.note === 'string' && r.note.trim() !== '' ? r.note.trim() : undefined
  return {
    id,
    name: str('name'),
    start,
    finish,
    duration: num('duration'),
    predecessors: (preds as string[]).map((p) => p.trim()),
    owner: str('owner'),
    percentComplete,
    ...(note ? { note } : {}),
  }
}

export function validateTasks(tasks: Task[]): void {
  if (tasks.length === 0) throw new ScheduleParseError('Schedule has no tasks')
  const ids = new Set<string>()
  for (const t of tasks) {
    if (ids.has(t.id)) throw new ScheduleParseError(`Duplicate task id "${t.id}"`)
    ids.add(t.id)
  }
  for (const t of tasks) {
    for (const p of t.predecessors) {
      if (p === t.id) throw new ScheduleParseError(`Task ${t.id} lists itself as a predecessor`)
      if (!ids.has(p)) throw new ScheduleParseError(`Task ${t.id}: unknown predecessor "${p}"`)
    }
  }
  try {
    topologicalOrder(tasks)
  } catch (e) {
    throw new ScheduleParseError((e as Error).message)
  }
}

/** Parses a JSON ({ name, dataDate, tasks } or a bare task array) or CSV schedule. */
export function parseScheduleFile(text: string, fileName: string): Schedule {
  const fallbackName = fileName.replace(/\.(json|csv)$/i, '')
  const isCsv = /\.csv$/i.test(fileName) || (!/\.json$/i.test(fileName) && !/^\s*[[{]/.test(text))
  let name = fallbackName
  let dataDate: string | undefined
  let rawTasks: unknown[]

  if (isCsv) {
    rawTasks = csvToRecords(text)
  } else {
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      throw new ScheduleParseError(`${fileName} is not valid JSON`)
    }
    if (Array.isArray(json)) {
      rawTasks = json
    } else if (typeof json === 'object' && json !== null && Array.isArray((json as { tasks?: unknown }).tasks)) {
      const obj = json as { name?: unknown; dataDate?: unknown; tasks: unknown[] }
      if (typeof obj.name === 'string' && obj.name.trim()) name = obj.name.trim()
      if (typeof obj.dataDate === 'string' && isIsoDate(obj.dataDate)) dataDate = obj.dataDate
      rawTasks = obj.tasks
    } else {
      throw new ScheduleParseError(`${fileName} needs a "tasks" array`)
    }
  }

  const tasks = rawTasks.map(toTask)
  validateTasks(tasks)
  return { name, ...(dataDate ? { dataDate } : {}), tasks }
}
