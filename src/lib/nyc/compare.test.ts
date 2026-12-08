import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareNycPeriods, firstReasonPeriod, median, nycStats, projectHistory } from './compare'
import { decodeNyc, periodLabel, shortReason, type RawNycFile } from './data'

type Row = RawNycFile['snapshots'][string][number]
const snap = (i: number, phase: string, completion: string | null, opts: { actual?: boolean; reason?: string; variance?: number } = {}): Row => [
  i, phase, completion, opts.actual ? 1 : 0, opts.variance ?? null, opts.reason ?? null, null, null, null, null, null, null, null, null, null, null,
]

const fixture: RawNycFile = {
  source: { name: 'test', publisher: 'test', datasets: [], fetchedAt: '2026-01-01' },
  periods: ['202309', '202401', '202405'],
  projects: [
    ['DDC', '1', 'Library', 'Bronx', null, null],
    ['DDC', '2', 'Firehouse', 'Queens', null, null],
    ['DPR', '3', 'Playground', 'Brooklyn', null, null],
    ['DPR', '4', 'Pool', 'Brooklyn', null, null],
    ['DEP', '5', 'Sewer', 'Staten Island', null, null],
    ['DEP', '6', 'Plant', 'Bronx', null, null],
    ['DOT', '7', 'Bridge', 'Queens', null, null],
  ],
  snapshots: {
    '202309': [snap(0, 'Design', '2027-01-01'), snap(1, 'Design', '2027-01-01'), snap(2, 'Construction', '2026-06-01'), snap(3, 'Construction', '2026-01-01')],
    '202401': [
      snap(0, 'Design', '2027-03-02'),
      snap(1, 'Design', '2027-01-01'),
      snap(2, 'Construction', '2026-05-01'),
      snap(3, 'Construction', '2026-01-01'),
      snap(5, 'Pre-Design', '2030-01-01'),
      snap(6, 'Pre-Design', null),
    ],
    '202405': [
      snap(0, 'Design', '2027-06-01'),
      snap(1, 'Design', '2027-04-01', { reason: 'PROJECT DELAYED PENDING APPROVAL OF NECESSARY PERMITS', variance: 90 }),
      snap(2, 'Close-out', '2026-07-01', { actual: true }),
      snap(4, 'Design', '2029-01-01'),
      snap(5, 'Design', '2030-01-01', { reason: 'PROJECT DELAYED DUE TO BUDGETARY CONSTRAINTS', variance: 0 }),
      snap(6, 'Pre-Design', '2031-01-01'),
    ],
  },
}

describe('compareNycPeriods', () => {
  const ds = decodeNyc(fixture)
  const cmp = compareNycPeriods(ds, '202401', '202405')
  const by = (key: string) => cmp.changes.find((c) => c.key === key)!

  it('splits slips by whether a reason was recorded', () => {
    expect(by('DDC-1')).toMatchObject({ group: 'silentSlip', delta: 91 })
    expect(by('DDC-1').kinds).toEqual(['slipped', 'noReason'])
    expect(by('DDC-2')).toMatchObject({ group: 'explainedSlip', delta: 90 })
    expect(by('DDC-2').reasons).toEqual([{ period: '202405', reason: 'PROJECT DELAYED PENDING APPROVAL OF NECESSARY PERMITS' }])
  })

  it('treats a late actual finish as completed, not a forecast slip', () => {
    expect(by('DPR-3').kinds).toEqual(['slipped', 'phaseChanged', 'completed'])
    expect(by('DPR-3').group).toBe('other')
  })

  it('ignores a reason recorded for a report where the forecast did not move later', () => {
    expect(by('DEP-6').reasons).toEqual([])
  })

  it('notices a project getting its first completion date', () => {
    expect(by('DOT-7').kinds).toEqual(['dateSet'])
  })

  it('detects added, removed and phase changes', () => {
    expect(by('DEP-5').kinds).toEqual(['added'])
    expect(by('DPR-4').kinds).toEqual(['removed'])
    expect(by('DEP-6').kinds).toEqual(['phaseChanged'])
  })

  it('does not call a slip unexplained before reasons were collected', () => {
    const early = compareNycPeriods(ds, '202309', '202401')
    expect(early.reasonsKnown).toBe(false)
    expect(early.changes.find((c) => c.key === 'DDC-1')).toMatchObject({ group: 'unrecordedSlip' })
    expect(early.changes.some((c) => c.kinds.includes('noReason'))).toBe(false)
    expect(firstReasonPeriod(ds)).toBe('202405')
  })

  it('collects reasons from every report in a wider window', () => {
    const wide = compareNycPeriods(ds, '202309', '202405')
    expect(wide.changes.find((c) => c.key === 'DDC-2')!.reasons).toHaveLength(1)
  })

  it('orders unexplained slips first, largest first', () => {
    expect(cmp.changes.map((c) => c.group)).toEqual(['silentSlip', 'explainedSlip', 'other', 'other', 'other', 'other', 'other'])
  })

  it('rejects reversed or unknown periods', () => {
    expect(() => compareNycPeriods(ds, '202405', '202401')).toThrow()
    expect(() => compareNycPeriods(ds, '202401', '209901')).toThrow()
  })

  it('builds a per-report history', () => {
    expect(projectHistory(ds, 'DEP-5').map((h) => h.snapshot?.completion ?? null)).toEqual([null, null, '2029-01-01'])
  })

  it('summarises a comparison', () => {
    const s = nycStats(cmp)
    expect(s.slips).toHaveLength(2)
    expect(s.silent).toHaveLength(1)
    expect(s.medianSlip).toBe(91)
    expect(s.agencySilent[0]).toEqual(['DDC', 1, 2])
    expect(s).toMatchObject({ added: 1, removed: 1, completed: 1, phaseChanged: 2 })
  })
})

describe('helpers', () => {
  it('formats periods and reasons', () => {
    expect(periodLabel('202605')).toBe('May 2026')
    expect(shortReason('PROJECT DELAYED DUE TO CHANGES IN SCOPE/DESIGN')).toBe('Changes in scope/design')
    expect(shortReason('PROJECT DELAYED PENDING APPROVAL OF NECESSARY PERMITS')).toBe('Pending approval of necessary permits')
  })

  it('takes the middle value', () => {
    expect(median([])).toBeNull()
    expect(median([5, 1, 3])).toBe(3)
    expect(median([1, 2, 3, 10])).toBe(3)
  })
})

describe('real NYC snapshot', () => {
  const ds = decodeNyc(JSON.parse(readFileSync('public/data/nyc.json', 'utf8')) as RawNycFile)

  it('matches the variance NYC publishes for every consecutive pair of reports', () => {
    let checked = 0
    for (let i = 1; i < ds.periods.length; i++) {
      const cmp = compareNycPeriods(ds, ds.periods[i - 1]!, ds.periods[i]!)
      for (const c of cmp.changes) {
        if (c.delta !== null && c.after?.variance != null) {
          expect(c.delta, `${c.key} in ${ds.periods[i]}`).toBe(c.after.variance)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('only flags missing reasons in reports that collected them', () => {
    const from = firstReasonPeriod(ds)!
    for (let i = 1; i < ds.periods.length; i++) {
      const cmp = compareNycPeriods(ds, ds.periods[i - 1]!, ds.periods[i]!)
      const silent = cmp.changes.filter((c) => c.group === 'silentSlip').length
      if (ds.periods[i]! < from) expect(silent).toBe(0)
    }
  })
})
