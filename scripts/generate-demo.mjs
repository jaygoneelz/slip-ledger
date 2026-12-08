// Builds the two bundled demo schedules by forward-scheduling finish-to-start links.
// Run: node scripts/generate-demo.mjs
import { writeFileSync } from 'node:fs'

const PROJECT_START = '2027-03-01'
const STATUS_DATE = '2027-07-30'
const DAY = 86_400_000

const toDay = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY
const toIso = (day) => new Date(day * DAY).toISOString().slice(0, 10)

const MC = 'Main contractor'
const baselineTasks = [
  ['T01', 'Site setup and hoarding', 10, [], MC],
  ['T02', 'Survey and setting out', 5, ['T01'], MC],
  ['T03', 'Enabling works and demolition', 15, ['T01'], 'Brennan Groundworks'],
  ['T04', 'Piling', 20, ['T02', 'T03'], 'Deepcore Piling'],
  ['T05', 'Pile caps and ground beams', 15, ['T04'], 'Brennan Groundworks'],
  ['T06', 'Below-ground drainage', 10, ['T04'], 'Brennan Groundworks'],
  ['T07', 'Ground floor slab', 10, ['T05', 'T06'], 'Corbel Concrete'],
  ['T08', 'Steel fabrication and delivery', 52, ['T02'], 'Ironbridge Steel'],
  ['T09', 'Steel frame erection', 25, ['T07', 'T08'], 'Ironbridge Steel'],
  ['T10', 'Metal decking and floor slabs', 20, ['T09'], 'Corbel Concrete'],
  ['T11', 'Stair and lift cores', 25, ['T07'], 'Corbel Concrete'],
  ['T12', 'Roof steelwork', 10, ['T10'], 'Ironbridge Steel'],
  ['T13', 'Roof membrane and insulation', 12, ['T12'], 'Summit Roofing'],
  ['T14', 'Curtain wall design and procurement', 60, ['T02'], 'Clearview Facades'],
  ['T15', 'Curtain wall installation', 30, ['T10', 'T14'], 'Clearview Facades'],
  ['T16', 'Brick cladding', 25, ['T10'], 'Hallam Masonry'],
  ['T17', 'Windows and external doors', 15, ['T16'], 'Clearview Facades'],
  ['T18', 'Watertight inspection', 1, ['T13', 'T15', 'T17'], MC],
  ['T19', 'Electrical first fix', 25, ['T10'], 'Voltline M&E'],
  ['T20', 'Mechanical first fix', 25, ['T10'], 'Voltline M&E'],
  ['T21', 'Sprinkler installation', 15, ['T20'], 'Firegate Protection'],
  ['T22', 'Lift installation', 30, ['T11', 'T18'], 'Ascent Lifts'],
  ['T23', 'Partitions and drylining', 25, ['T18', 'T19', 'T20'], 'Linden Interiors'],
  ['T24', 'Floor screeds', 10, ['T23'], 'Corbel Concrete'],
  ['T25', 'M&E second fix', 20, ['T23'], 'Voltline M&E'],
  ['T26', 'Suspended ceilings', 15, ['T21', 'T25'], 'Linden Interiors'],
  ['T27', 'Joinery', 15, ['T23'], 'Linden Interiors'],
  ['T28', 'Bathrooms and kitchens', 20, ['T24', 'T25'], 'Linden Interiors'],
  ['T29', 'Floor finishes', 12, ['T26', 'T28'], 'Linden Interiors'],
  ['T30', 'Painting and decorating', 15, ['T26', 'T27'], 'Linden Interiors'],
  ['T31', 'External drainage and ducts', 15, ['T06'], 'Brennan Groundworks'],
  ['T32', 'Hard landscaping', 20, ['T18', 'T31'], 'Greenway Landscapes'],
  ['T33', 'Soft landscaping', 10, ['T32'], 'Greenway Landscapes'],
  ['T34', 'Utility connections', 10, ['T31'], MC],
  ['T35', 'M&E testing and commissioning', 15, ['T25', 'T34'], 'Voltline M&E'],
  ['T36', 'Lift testing and certification', 5, ['T22', 'T35'], 'Ascent Lifts'],
  ['T37', 'Fire alarm and life-safety tests', 5, ['T21', 'T35'], 'Firegate Protection'],
  ['T38', 'Snagging', 10, ['T29', 'T30', 'T36', 'T37'], MC],
  ['T39', 'Building control final inspection', 3, ['T33', 'T38'], MC],
  ['T40', 'Practical completion and handover', 2, ['T39'], MC],
].map(([id, name, duration, predecessors, owner]) => ({ id, name, duration, predecessors, owner }))

function schedule(tasks, statusDate, extraLag = {}) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const startDay = new Map()
  const finishDay = new Map()
  const visit = (t) => {
    if (finishDay.has(t.id)) return
    let s = toDay(PROJECT_START)
    for (const p of t.predecessors) {
      const pt = byId.get(p)
      visit(pt)
      s = Math.max(s, finishDay.get(p) + 1)
    }
    s += extraLag[t.id] ?? 0
    startDay.set(t.id, s)
    finishDay.set(t.id, s + t.duration - 1)
  }
  tasks.forEach(visit)
  const status = statusDate ? toDay(statusDate) : -Infinity
  return tasks.map((t) => {
    const s = startDay.get(t.id)
    const f = finishDay.get(t.id)
    const pct = f <= status ? 100 : s > status ? 0 : Math.round(((status - s + 1) / t.duration) * 20) * 5
    return {
      id: t.id,
      name: t.name,
      start: toIso(s),
      finish: toIso(f),
      duration: t.duration,
      predecessors: t.predecessors,
      owner: t.owner,
      percentComplete: pct,
      ...(t.note ? { note: t.note } : {}),
    }
  })
}

const baseline = schedule(baselineTasks, null)

// Month-end update
const clone = baselineTasks.map((t) => ({ ...t, predecessors: [...t.predecessors] }))
const get = (id) => clone.find((t) => t.id === id)
const remove = (id) => {
  clone.splice(clone.findIndex((t) => t.id === id), 1)
  for (const t of clone) t.predecessors = t.predecessors.filter((p) => p !== id)
}
const insertAfter = (afterId, task) => clone.splice(clone.findIndex((t) => t.id === afterId) + 1, 0, task)

get('T08').note = 'Mill rolling slot lost; fabricator confirmed delivery 14 days late.'
get('T08').duration += 14
get('T03').duration += 3
get('T03').note = 'Unrecorded basement walls found during demolition.'
get('T20').duration += 5
get('T20').note = 'Plant room redesign added ductwork.'
get('T14').note = 'Design sign-off moved; installation start unaffected.'
get('T14').duration += 6
get('T11').note = 'Formwork crew shared with T10; core pour sequence revised.'

remove('T27')
get('T30').note = 'Joinery now supplied and fitted within the fit-out package (was T27).'
remove('T33')
get('T39').predecessors.push('T32')
get('T39').note = 'Soft landscaping moved to a separate post-completion contract.'

insertAfter('T03', {
  id: 'T41', name: 'Asbestos survey and removal', duration: 8, predecessors: ['T01'], owner: 'Brennan Groundworks',
  note: 'Asbestos found in existing boiler house.',
})
get('T04').predecessors.push('T41')
insertAfter('T31', {
  id: 'T42', name: 'Substation upgrade', duration: 20, predecessors: ['T31'], owner: 'Voltline M&E',
  note: 'Network operator requires a larger transformer.',
})
get('T34').predecessors.push('T42')
insertAfter('T24', {
  id: 'T43', name: 'Acoustic testing', duration: 3, predecessors: ['T24'], owner: 'Linden Interiors',
  note: 'Added by client for residential floors.',
})
get('T38').predecessors.push('T43')

const update = schedule(clone, STATUS_DATE, {
  T32: 7, // moved with no note
  T11: 6,
})

const write = (file, name, dataDate, tasks) =>
  writeFileSync(new URL(`../src/data/${file}`, import.meta.url), JSON.stringify({ name, dataDate, tasks }, null, 2) + '\n')

write('baseline.json', 'Baseline', '2027-02-15', baseline)
write('update.json', 'Month-end update', STATUS_DATE, update)

const last = (s) => s.reduce((m, t) => (t.finish > m ? t.finish : m), '')
console.log('baseline finish', last(baseline), 'update finish', last(update))
