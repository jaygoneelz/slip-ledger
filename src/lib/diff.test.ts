import { describe, expect, it } from 'vitest'
import baselineJson from '../data/baseline.json'
import updateJson from '../data/update.json'
import { diffSchedules, ownSlip } from './diff'
import { buildRows } from './rows'
import { buildImpactSummary } from './summary'
import { schedule, task } from './testUtils'
import type { Schedule } from './types'

const base = schedule('Base', [
  task('A', 0, 5),
  task('B', 5, 10, ['A']),
  task('C', 5, 5, ['A']),
  task('D', 15, 5, ['B', 'C']),
  task('R', 5, 2, ['A']),
])

describe('diffSchedules', () => {
  it('reports no changes for identical schedules', () => {
    const d = diffSchedules(base, base)
    expect(d.changes).toEqual([])
    expect(d.finishDelta).toBe(0)
  })

  it('detects added and removed tasks', () => {
    const upd = schedule('Upd', [...base.tasks.filter((t) => t.id !== 'R'), task('N', 5, 3, ['A'])])
    const d = diffSchedules(base, upd)
    expect(d.changeById.get('N')?.kinds).toEqual(['added'])
    expect(d.changeById.get('R')?.kinds).toEqual(['removed'])
    expect(d.changeById.get('R')?.before?.id).toBe('R')
  })

  it('measures start, finish and duration deltas', () => {
    const upd = schedule('Upd', base.tasks.map((t) => (t.id === 'C' ? task('C', 7, 6, ['A'], { note: 'late' }) : t)))
    const c = diffSchedules(base, upd).changeById.get('C')!
    expect(c.kinds).toEqual(['startMoved', 'finishMoved', 'durationChanged'])
    expect(c.startDelta).toBe(2)
    expect(c.finishDelta).toBe(3)
    expect(c.durationDelta).toBe(1)
  })

  it('detects predecessor changes in either direction', () => {
    const upd = schedule('Upd', base.tasks.map((t) => (t.id === 'D' ? { ...t, predecessors: ['B', 'R'] } : t)))
    const c = diffSchedules(base, upd).changeById.get('D')!
    expect(c.kinds).toContain('predecessorsChanged')
    expect(c.predecessorsAdded).toEqual(['R'])
    expect(c.predecessorsRemoved).toEqual(['C'])
  })

  it('flags a slip that pushes the finish as a driver and its successors as knock-on', () => {
    const upd = schedule('Upd', [
      base.tasks[0]!,
      task('B', 5, 14, ['A'], { note: 'rain' }),
      base.tasks[2]!,
      task('D', 19, 5, ['B', 'C']),
      base.tasks[4]!,
    ])
    const d = diffSchedules(base, upd)
    expect(d.finishDelta).toBe(4)
    expect(d.changeById.get('B')).toMatchObject({ impact: 'finish', ownSlip: 4, unexplained: false })
    expect(d.changeById.get('D')).toMatchObject({ impact: 'critical', ownSlip: 0 })
    expect(d.changes[0]!.id).toBe('B')
  })

  it('flags tasks newly on and off the critical path', () => {
    const upd = schedule('Upd', [
      base.tasks[0]!,
      base.tasks[1]!,
      task('C', 5, 12, ['A'], { note: 'scope' }),
      task('D', 17, 5, ['B', 'C']),
      base.tasks[4]!,
    ])
    const d = diffSchedules(base, upd)
    expect(d.changeById.get('C')!.kinds).toContain('nowCritical')
    expect(d.changeById.get('B')!.kinds).toEqual(['noLongerCritical'])
  })

  it('marks a move with no note and no driving predecessor as unexplained', () => {
    const upd = schedule('Upd', base.tasks.map((t) => (t.id === 'R' ? task('R', 9, 2, ['A']) : t)))
    const r = diffSchedules(base, upd).changeById.get('R')!
    expect(r.unexplained).toBe(true)
    expect(r.ownSlip).toBe(4)
  })

  it('lists affected successors in schedule order', () => {
    const d = diffSchedules(base, schedule('Upd', base.tasks.map((t) => (t.id === 'A' ? { ...t, note: 'x', name: 'A2' } : t))))
    expect(d.changes).toEqual([])
    const upd = schedule('Upd', [task('A', 0, 6, [], { note: 'x' }), ...base.tasks.slice(1).map((t) => ({ ...t }))])
    expect(diffSchedules(base, upd).changeById.get('A')!.affectedSuccessors).toEqual(['B', 'C', 'D', 'R'])
  })
})

describe('ownSlip', () => {
  it('treats a task that starts right after its moved predecessor as driven', () => {
    const before = task('B', 5, 10, ['A'])
    const after = task('B', 8, 10, ['A'])
    expect(ownSlip(before, after, new Map([['A', task('A', 0, 8)]]))).toBe(0)
  })

  it('counts only the gap beyond what the predecessor explains', () => {
    const before = task('B', 5, 10, ['A'])
    const after = task('B', 10, 10, ['A'])
    expect(ownSlip(before, after, new Map([['A', task('A', 0, 8)]]))).toBe(2)
  })
})

describe('buildRows', () => {
  it('keeps removed tasks next to where they were in the baseline', () => {
    const upd = schedule('Upd', base.tasks.filter((t) => t.id !== 'C'))
    expect(buildRows(diffSchedules(base, upd)).map((r) => r.id)).toEqual(['A', 'B', 'C', 'D', 'R'])
  })
})

describe('bundled demo data', () => {
  const d = diffSchedules(baselineJson as Schedule, updateJson as Schedule)

  it('has the scripted changes', () => {
    expect(baselineJson.tasks).toHaveLength(40)
    expect(d.changes.filter((c) => c.kinds.includes('added')).map((c) => c.id)).toEqual(['T41', 'T42', 'T43'])
    expect(d.changes.filter((c) => c.kinds.includes('removed')).map((c) => c.id).sort()).toEqual(['T27', 'T33'])
    expect(d.finishDelta).toBe(11)
  })

  it('identifies steel fabrication as the only finish driver and hard landscaping as the silent change', () => {
    expect(d.changes.filter((c) => c.impact === 'finish').map((c) => c.id)).toEqual(['T08'])
    expect(d.changes.filter((c) => c.unexplained).map((c) => c.id)).toEqual(['T32'])
  })

  it('produces a stable summary', () => {
    const text = buildImpactSummary(d)
    expect(text).toContain('Project finish moves from 3 Nov 2027 to 14 Nov 2027, 11 days later.')
    expect(text).toContain('T08 Steel fabrication and delivery (Ironbridge Steel) finishes 14 days later because its duration grew by 14 days')
    expect(text).toContain('Newly critical: T08 Steel fabrication and delivery, T02 Survey and setting out.')
    expect(text).toContain('T32 Hard landscaping (+7 days)')
    expect(buildImpactSummary(d)).toBe(text)
  })
})
