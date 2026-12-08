import { describe, expect, it } from 'vitest'
import { computeCriticalPath, downstreamOf, ScheduleLogicError, topologicalOrder } from './criticalPath'
import { task } from './testUtils'

// A(0-4) -> B(5-14) -> D(15-19)
//        -> C(5-9)  -> D
const network = [task('A', 0, 5), task('B', 5, 10, ['A']), task('C', 5, 5, ['A']), task('D', 15, 5, ['B', 'C'])]

describe('computeCriticalPath', () => {
  it('finds the longest chain and the project finish', () => {
    const r = computeCriticalPath(network)
    expect([...r.critical].sort()).toEqual(['A', 'B', 'D'])
    expect(r.projectFinish).toBe('2027-01-20')
  })

  it('reports total float for non-critical tasks', () => {
    const r = computeCriticalPath(network)
    expect(r.totalFloat.get('C')).toBe(5)
    expect(r.totalFloat.get('B')).toBe(0)
  })

  it('gives float to a loose end that finishes before the project', () => {
    const r = computeCriticalPath([...network, task('E', 5, 3, ['A'])])
    expect(r.totalFloat.get('E')).toBe(12)
    expect(r.critical.has('E')).toBe(false)
  })

  it('switches the critical path when a parallel task grows past it', () => {
    const r = computeCriticalPath([network[0]!, network[1]!, task('C', 5, 12, ['A']), task('D', 17, 5, ['B', 'C'])])
    expect([...r.critical].sort()).toEqual(['A', 'C', 'D'])
    expect(r.totalFloat.get('B')).toBe(2)
  })

  it('marks every task on tied parallel paths as critical', () => {
    const r = computeCriticalPath([task('A', 0, 5), task('B', 5, 5, ['A']), task('C', 5, 5, ['A']), task('D', 10, 1, ['B', 'C'])])
    expect(r.critical.size).toBe(4)
  })

  it('respects a gap between a task and its successor', () => {
    // B starts 3 days after A finishes, so A has 3 days of float only if B is the sole successor path.
    const r = computeCriticalPath([task('A', 0, 5), task('B', 8, 5, ['A']), task('X', 0, 13)])
    expect(r.totalFloat.get('A')).toBe(3)
    expect(r.totalFloat.get('B')).toBe(0)
  })

  it('throws on circular logic', () => {
    expect(() => computeCriticalPath([task('A', 0, 1, ['B']), task('B', 1, 1, ['A'])])).toThrow(ScheduleLogicError)
  })
})

describe('topologicalOrder and downstreamOf', () => {
  it('orders predecessors first', () => {
    const order = topologicalOrder([network[3]!, network[2]!, network[1]!, network[0]!])
    expect(order.indexOf('A')).toBeLessThan(order.indexOf('B'))
    expect(order.indexOf('B')).toBeLessThan(order.indexOf('D'))
  })

  it('collects all transitive successors', () => {
    const r = computeCriticalPath(network)
    expect([...downstreamOf('A', r.successors)].sort()).toEqual(['B', 'C', 'D'])
    expect(downstreamOf('D', r.successors).size).toBe(0)
  })
})
