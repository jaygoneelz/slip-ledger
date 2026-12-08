// Pulls the NYC Capital Projects Dashboard from NYC Open Data and writes a compact
// snapshot to public/data/nyc.json. Run: node scripts/fetch-nyc.mjs
import { writeFileSync } from 'node:fs'

const BASE = 'https://data.cityofnewyork.us/resource'
const HISTORY = '95tx-snak' // Citywide Schedule History and Variance
const BUDGET = 'fb86-vt7u' // Citywide Budget and Schedule (phase dates)
const PAGE = 50_000

async function getJson(url, attempts = 5) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      const body = await res.json()
      if (res.ok && Array.isArray(body)) return body
      throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 200)}`)
    } catch (e) {
      if (i >= attempts) throw e
      await new Promise((r) => setTimeout(r, 2000 * i))
    }
  }
}

async function fetchAll(dataset, params) {
  const rows = []
  for (let offset = 0; ; offset += PAGE) {
    const q = new URLSearchParams({ ...params, $limit: String(PAGE), $offset: String(offset), $order: ':id' })
    const page = await getJson(`${BASE}/${dataset}.json?${q}`)
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

const day = (v) => {
  const d = typeof v === 'string' ? v.slice(0, 10) : ''
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null
}
const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v))
const phase = (v) => {
  if (!v) return null
  const p = v.replace(/[()]/g, '').trim()
  return p.toLowerCase() === 'construction procurement' ? 'Construction Procurement' : p
}

const history = await fetchAll(HISTORY, {})
const budget = await fetchAll(BUDGET, {
  $select: [
    'reporting_period', 'managing_agency', 'pid', 'total_budget', 'agency_project_name', 'agency_project_description',
    'borough', 'ten_year_plan_category', 'current_phase_start', 'forecast_current_phase_end', 'actual_design_start',
    'actual_design_end', 'actual_construction', 'actual_construction_1', 'actual_construction_start', 'actual_construction_end',
  ].join(','),
  $where: 'pid IS NOT NULL',
})

const key = (r) => `${r.managing_agency}-${r.pid}`
const projects = new Map()
const project = (r) => {
  const k = key(r)
  if (!projects.has(k)) projects.set(k, { k, agency: r.managing_agency, pid: r.pid, name: null, borough: null, category: null, description: null, latest: '', namePeriod: '' })
  return projects.get(k)
}

// One schedule per project per period; a project can have several FMS budget lines, so budgets are summed.
const phaseDates = new Map()
for (const r of budget) {
  const p = project(r)
  const pk = `${r.reporting_period}|${p.k}`
  if (r.reporting_period >= p.latest) {
    p.latest = r.reporting_period
    p.borough = r.borough ?? p.borough
    p.category = r.ten_year_plan_category ?? p.category
    p.description = r.agency_project_description ?? p.description
  }
  const prev = phaseDates.get(pk)
  const dates = [
    day(r.actual_design_start), day(r.actual_design_end),
    day(r.actual_construction), day(r.actual_construction_1),
    day(r.actual_construction_start), day(r.actual_construction_end),
    day(r.current_phase_start), day(r.forecast_current_phase_end),
  ]
  // Budget lines of one project can carry different dates: keep the earliest start and latest end of each range.
  const pick = (a, b, i) => (!a ? b : !b ? a : i % 2 === 0 ? (a < b ? a : b) : a > b ? a : b)
  phaseDates.set(pk, {
    budget: (prev?.budget ?? 0) + (num(r.total_budget) ?? 0),
    dates: prev ? prev.dates.map((d, i) => pick(d, dates[i], i)) : dates,
  })
}

const periods = [...new Set(history.map((r) => r.reporting_period))].sort()
const snapshots = Object.fromEntries(periods.map((p) => [p, []]))
for (const r of history) {
  const p = project(r)
  if (r.agency_project_name && (!p.namePeriod || r.reporting_period >= p.namePeriod)) {
    p.namePeriod = r.reporting_period
    p.name = r.agency_project_name
  }
  const pd = phaseDates.get(`${r.reporting_period}|${p.k}`)
  snapshots[r.reporting_period].push({
    k: p.k,
    phase: phase(r.current_phase),
    completion: day(r.completion_date),
    actual: r.completion_date_type === 'Actual',
    variance: num(r.variance_day),
    reason: r.reason_for_forecast_completion_change ?? null,
    dataDate: day(r.data_date),
    budget: pd?.budget ?? null,
    dates: pd?.dates ?? null,
  })
}

const used = [...new Set(history.map(key))].sort()
const index = new Map(used.map((k, i) => [k, i]))
const out = {
  source: {
    name: 'NYC Capital Projects Dashboard',
    publisher: "Mayor's Office of Operations, City of New York",
    datasets: [`https://data.cityofnewyork.us/d/${HISTORY}`, `https://data.cityofnewyork.us/d/${BUDGET}`],
    fetchedAt: new Date().toISOString().slice(0, 10),
  },
  periods,
  projects: used.map((k) => {
    const p = projects.get(k)
    return [p.agency, p.pid, p.name ?? '', p.borough, p.category, p.description]
  }),
  // [project, phase, completion, actual(0/1), variance, reason, dataDate, budget, ds, de, ps, pe, cs, ce, phaseStart, phaseEnd]
  snapshots: Object.fromEntries(
    periods.map((period) => [
      period,
      snapshots[period].map((s) => [
        index.get(s.k), s.phase, s.completion, s.actual ? 1 : 0, s.variance, s.reason, s.dataDate,
        s.budget === null ? null : Math.round(s.budget), ...(s.dates ?? Array(8).fill(null)),
      ]),
    ]),
  ),
}

const file = new URL('../public/data/nyc.json', import.meta.url)
writeFileSync(file, JSON.stringify(out))
console.log(`${periods.length} periods, ${used.length} projects, ${history.length} snapshots → public/data/nyc.json`)
