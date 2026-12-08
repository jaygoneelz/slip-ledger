// Pulls the UK Government Major Projects Portfolio annual data from GOV.UK and writes
// a compact snapshot to public/data/uk.json. Run: node scripts/fetch-uk.mjs
import { writeFileSync } from 'node:fs'

const API = 'https://www.gov.uk/api/content/government/publications'
const DEPARTMENTS = 'co dbt dcms defra desnz dfe dft dhsc dluhc dsit dwp fcdo hmlr hmrc hmt ho mod moj nca ons voa'.split(' ')

// One entry per annual return. Before 2025 each department published its own file.
const RETURNS = [
  { period: '202303', pages: DEPARTMENTS.map((d) => `${d}-government-major-projects-portfolio-data-2023`) },
  { period: '202403', pages: DEPARTMENTS.map((d) => `${d}-government-major-projects-portfolio-data-2024`) },
  { period: '202503', pages: ['nista-annual-report-2024-2025'] },
  { period: '202603', pages: ['nista-major-projects-annual-report-2025-26'] },
]

async function get(url, as, attempts = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return as === 'json' ? await res.json() : await res.text()
    } catch (e) {
      if (i >= attempts) throw e
      await new Promise((r) => setTimeout(r, 1500 * i))
    }
  }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') field += '"', i++
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') row.push(field), (field = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field), rows.push(row), (row = []), (field = '')
    } else field += c
  }
  if (field || row.length) row.push(field), rows.push(row)
  return rows.filter((r) => r.some((f) => f.trim()))
}

// Headers changed wording between years; match on the start of the first line.
const COLUMNS = {
  id: [/^gmpp id/, /^major projects id/],
  name: [/^project name/],
  dept: [/^department/],
  category: [/^annual report category/],
  description: [/^description/, /^project description/],
  dca: [/^ipa delivery confidence/],
  sroDca: [/^sro delivery confidence/],
  start: [/^project - start date/, /^start date/],
  end: [/^project - end date/, /^end date/],
  narrative: [/^departmental narrative on schedule/, /^schedule narrative/],
  wlc: [/^total baseline whole life costs/, /^whole life cost/],
}

function columnIndex(header) {
  const names = header.map((h) => h.replace(/^﻿/, '').split('\n')[0].trim().toLowerCase())
  const out = {}
  for (const [key, patterns] of Object.entries(COLUMNS)) {
    const i = names.findIndex((n) => patterns.some((p) => p.test(n)))
    if (i < 0) throw new Error(`No "${key}" column in: ${names.join(' | ')}`)
    out[key] = i
  }
  return out
}

const BLANK = /^(|na|n\/a|not set|-|tbc)$/i
const text = (v) => {
  const s = (v ?? '').replace(/‚/g, ':').replace(/\s+/g, ' ').trim()
  return BLANK.test(s) ? null : s
}
function day(v) {
  const s = (v ?? '').trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return valid(`${m[1]}-${m[2]}-${m[3]}`)
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(s)
  if (m) return valid(`${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)
  return null
}
const valid = (iso) => (Number.isNaN(Date.parse(iso)) ? null : iso)
const rangeDay = (v, label) => day(new RegExp(`${label}:\\s*([\\d/-]+)`, 'i').exec(v ?? '')?.[1] ?? '')

/** Some returns give a range ("Low: …, Mid: …, High: …"), sometimes with the ends swapped. */
function range(v) {
  const ends = [rangeDay(v, 'Low'), rangeDay(v, 'High')].filter(Boolean).sort()
  return ends.length ? [ends[0], ends[ends.length - 1]] : [null, null]
}

/** The forecast end: the single date, else the range's mid point, else its later end. */
const endDay = (v) => day(v) ?? rangeDay(v, 'Mid') ?? range(v)[1]

/** Why a return has no end date: an FOI exemption, or a project too early to have one. */
function endNote(v) {
  if (endDay(v)) return null
  const s = text(v)
  if (!s) return 'Not published'
  const sections = [...new Set([...s.matchAll(/sections?\s*(\d+)(?:\s*and\s*(\d+))?/gi)].flatMap((m) => [m[1], m[2]]).filter(Boolean))]
  if (sections.length) return `Withheld under FOI section ${sections.join(', ')}`
  return 'Not yet set'
}

const RATINGS = new Set(['GREEN', 'AMBER', 'RED', 'AMBER/GREEN', 'AMBER/RED'])
function rating(ipa, sro) {
  const norm = (v) => text(v)?.toUpperCase().replace(/\s*\/\s*/g, '/').replace('AMBER-RED', 'AMBER/RED')
  const i = norm(ipa)
  if (i && RATINGS.has(i)) return `${i}|IPA`
  const s = norm(sro)
  return s && RATINGS.has(s) ? `${s}|SRO` : null
}
const DEPT_ALIASES = { DLUHC: 'MHCLG' }
const dept = (v) => {
  const d = (text(v) ?? '').toUpperCase()
  return DEPT_ALIASES[d] ?? d
}

const num = (v) => {
  const n = Number((v ?? '').replace(/[£,\s]/g, ''))
  return (v ?? '').trim() && Number.isFinite(n) ? n : null
}

async function csvLinks(page) {
  const json = await get(`${API}/${page}`, 'json')
  return (json.details?.attachments ?? []).filter((a) => (a.content_type ?? '').startsWith('text/csv')).map((a) => a.url)
}

const projects = new Map()
const snapshots = {}
const sources = []

for (const { period, pages } of RETURNS) {
  const rows = new Map()
  for (const page of pages) {
    const links = await csvLinks(page).catch((e) => {
      throw new Error(`Could not read ${page}: ${e.message}`)
    })
    if (links.length === 0) throw new Error(`No CSV attached to ${page}`)
    for (const url of links) {
      sources.push(url)
      const [header, ...body] = parseCsv(await get(url, 'text'))
      const col = columnIndex(header)
      for (const r of body) {
        const name = text(r[col.name])
        // A few new projects are published without an id; key them by department and name so they aren't dropped.
        const id = text(r[col.id]) ?? (name ? `${dept(r[col.dept])}__${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : null)
        if (!id) continue
        rows.set(id, {
          id,
          dept: dept(r[col.dept]) || dept(id.split('_')[0]),
          name: name ?? id,
          category: text(r[col.category]),
          description: text(r[col.description]),
          start: day(r[col.start]),
          end: endDay(r[col.end]),
          endNote: endNote(r[col.end]),
          endLow: range(r[col.end])[0],
          endHigh: range(r[col.end])[1],
          narrative: text(r[col.narrative]),
          wlc: num(r[col.wlc]),
          dca: rating(r[col.dca], r[col.sroDca]),
        })
      }
    }
  }
  if (rows.size === 0) throw new Error(`No rows for ${period}`)
  for (const r of rows.values()) {
    // The latest return names the project; earlier names fill gaps.
    projects.set(r.id, { id: r.id, dept: r.dept, name: r.name, category: r.category, description: r.description ?? projects.get(r.id)?.description ?? null })
  }
  snapshots[period] = [...rows.values()]
  console.log(`${period}: ${rows.size} projects`)
}

const list = [...projects.values()].sort((a, b) => a.id.localeCompare(b.id))
const index = new Map(list.map((p, i) => [p.id, i]))
const out = {
  source: {
    name: 'Government Major Projects Portfolio annual data',
    publisher: 'National Infrastructure and Service Transformation Authority (formerly the Infrastructure and Projects Authority)',
    datasets: ['https://www.gov.uk/government/collections/major-projects-data'],
    fetchedAt: new Date().toISOString().slice(0, 10),
  },
  periods: RETURNS.map((r) => r.period),
  projects: list.map((p) => [p.id, p.dept, p.name, p.category, p.description]),
  snapshots: Object.fromEntries(
    Object.entries(snapshots).map(([period, rows]) => [
      period,
      rows.map((r) => [index.get(r.id), r.start, r.end, r.endNote, r.narrative, r.wlc, r.dca, r.endLow, r.endHigh]),
    ]),
  ),
}
writeFileSync(new URL('../public/data/uk.json', import.meta.url), JSON.stringify(out))
console.log(`Wrote ${list.length} projects from ${sources.length} files`)
