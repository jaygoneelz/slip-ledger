import { describe, expect, it } from 'vitest'
import { compareUkReturns, endDateClaim, saysEndDateUnchanged, ukHistory, ukStats } from './compare'
import { decodeUk, type RawUkFile } from './data'

const UNCHANGED = "Compared to financial year 24/25-Q4, the programme's end-date at 25/26-Q4 remained the same at 31/12/2027."
const INCREASED = "Compared to financial year 24/25-Q4, the project's end-date at 25/26-Q4 has increased from Dec 2026 to Dec 2027. This is primarily due to replanning."

function file(snapshots: RawUkFile['snapshots']): RawUkFile {
  return {
    source: { name: 'GMPP', publisher: 'NISTA', datasets: [], fetchedAt: '2026-12-08' },
    periods: ['202403', '202503', '202603'],
    projects: [
      ['MOD_0001_2122-Q1', 'MOD', 'Radar', 'Military Capability', 'A radar.'],
      ['DFT_0002_2122-Q1', 'DFT', 'Bridge', 'Infrastructure and Construction', null],
      ['HO_0003_2122-Q1', 'HO', 'Cameras', 'Government Transformation and Service Delivery', null],
      ['CO_0004_2122-Q1', 'CO', 'Hubs', 'Government Transformation and Service Delivery', null],
      ['DFE_0005_2122-Q1', 'DFE', 'Schools', 'Infrastructure and Construction', null],
    ],
    snapshots,
  }
}

const SAME = "Compared to financial year 24/25-Q4, the project's end-date at 25/26-Q4 remained the same."
const SAME_2033 = "Compared to financial year 24/25-Q4, the project's end-date at 25/26-Q4 remained the same at 31/03/2033."

const row = (i: number, end: string | null, narrative: string | null, note: string | null = null, range: [string | null, string | null] = [null, null]) =>
  [i, '2020-01-01', end, note, narrative, 100, 'AMBER|IPA', ...range] as RawUkFile['snapshots'][string][number]

describe('saysEndDateUnchanged', () => {
  it('reads the end-date sentence', () => {
    expect(saysEndDateUnchanged(UNCHANGED)).toBe(true)
    expect(saysEndDateUnchanged("the project's end-date at 25/26-Q4 remains the same date (29/03/30)")).toBe(true)
    expect(saysEndDateUnchanged('Compared with Q4 2024/25, the project’s end date at Q4 2025/26 remains unchanged at 29 March 2030.')).toBe(true)
  })

  it('is false when the narrative describes a change anywhere', () => {
    expect(saysEndDateUnchanged(INCREASED)).toBe(false)
    expect(saysEndDateUnchanged(`${UNCHANGED} The project was re-baselined in October.`)).toBe(false)
    expect(saysEndDateUnchanged('The end date remained the same, but delays to testing have moved go-live.')).toBe(false)
  })

  it('rejects real sentences that only look like an unchanged claim', () => {
    for (const n of [
      'The programme scheduled end date remains changed.',
      "Compared to financial year 24/25-Q4, the project's end-date at 25/26-Q4 remains undetermined.",
      'The end date remains in the range 2050-2060.',
      'The main driver for the project end date remains aligned with the vessel build.',
      'While the programme remains at RED, this has not impacted the programmes end date.',
    ]) {
      expect(saysEndDateUnchanged(n), n).toBe(false)
    }
  })

  it('accepts the wordings departments actually use', () => {
    for (const n of [
      "the project's end-date at 22/23-Q4 remained schedule to finish on 2030-03-31.",
      "the programme's end-date at 23/24-Q4 remained scheduled to finish on 2032-09-30.",
      "the project's end-date at 24/25-Q4 remained at 31/03/2030.",
      'No change in project end-date.',
    ]) {
      expect(saysEndDateUnchanged(n), n).toBe(true)
    }
  })

  it('returns the matched sentence and any date it quotes', () => {
    expect(endDateClaim(`${UNCHANGED} Other text.`)).toEqual({ sentence: UNCHANGED, quoted: '2027-12-31', mentionsChange: false })
    expect(endDateClaim("the project's end-date at 25/26-Q4 remains the same date (29/03/30)")?.quoted).toBe('2030-03-29')
    expect(endDateClaim('the project’s end date at Q4 2025/26 remains unchanged at 29 March 2030.')?.quoted).toBe('2030-03-29')
    expect(endDateClaim("the project's end-date at 25/26-Q4 remained the same.")?.quoted).toBeNull()
  })

  it('ignores "unchanged" claims about other things', () => {
    expect(saysEndDateUnchanged('The budget remained the same. Delivery is on track.')).toBe(false)
    expect(saysEndDateUnchanged(null)).toBe(false)
  })
})

describe('compareUkReturns', () => {
  const ds = decodeUk(
    file({
      '202403': [row(0, '2027-12-31', UNCHANGED), row(1, '2026-12-31', null), row(2, '2028-03-30', null), row(3, '2030-03-31', null)],
      '202503': [row(0, '2027-12-31', UNCHANGED), row(1, '2026-12-31', null), row(2, '2028-03-30', null), row(3, '2030-03-31', null)],
      '202603': [
        row(0, '2033-05-02', UNCHANGED),
        row(1, '2027-12-31', INCREASED),
        row(2, '2028-03-01', 'Brought forward.'),
        row(4, null, 'Too early.', 'Not yet set'),
      ],
    }),
  )

  it('flags a later end date whose narrative says it did not change', () => {
    const cmp = compareUkReturns(ds, '202503', '202603')
    const radar = cmp.changes.find((c) => c.key === 'MOD_0001_2122-Q1')!
    expect(radar.group).toBe('mismatch')
    expect(radar.delta).toBe(1949)
    expect(radar.kinds).toContain('quotesOldDate')
    expect(radar.mismatches).toEqual([
      { period: '202603', previous: '202503', before: '2027-12-31', after: '2033-05-02', delta: 1949, sentence: UNCHANGED, quoted: '2027-12-31', quotesOldDate: true },
    ])
  })

  it('groups explained slips, earlier dates and portfolio moves', () => {
    const cmp = compareUkReturns(ds, '202503', '202603')
    const byKey = Object.fromEntries(cmp.changes.map((c) => [c.key, c]))
    expect(byKey['DFT_0002_2122-Q1']!.group).toBe('slip')
    expect(byKey['HO_0003_2122-Q1']!.group).toBe('earlier')
    expect(byKey['CO_0004_2122-Q1']!.kinds).toEqual(['removed'])
    expect(byKey['DFE_0005_2122-Q1']!.kinds).toEqual(['added'])
    expect(cmp.changes.map((c) => c.group)).toEqual(['mismatch', 'slip', 'earlier', 'other', 'other'])
  })

  it('checks each year in a wider window against its own narrative', () => {
    const cmp = compareUkReturns(ds, '202403', '202603')
    const radar = cmp.changes.find((c) => c.key === 'MOD_0001_2122-Q1')!
    expect(radar.group).toBe('mismatch')
    expect(radar.mismatches.map((m) => m.period)).toEqual(['202603'])
  })

  it('does not flag a few days of drift', () => {
    const tiny = decodeUk(file({ '202403': [], '202503': [row(0, '2026-12-31', UNCHANGED)], '202603': [row(0, '2027-01-01', UNCHANGED)] }))
    const c = compareUkReturns(tiny, '202503', '202603').changes[0]!
    expect(c.group).toBe('slip')
    expect(c.kinds).not.toContain('saysUnchanged')
  })

  it('does not flag a move that stays inside last year\'s published range', () => {
    const ranged = decodeUk(
      file({
        '202403': [],
        '202503': [row(0, '2030-05-01', UNCHANGED, null, ['2029-12-31', '2031-12-31']), row(1, '2033-03-31', SAME_2033, null, ['2033-03-31', '2033-03-31'])],
        '202603': [row(0, '2030-11-30', SAME), row(1, '2033-07-28', SAME_2033)],
      }),
    )
    const cmp = compareUkReturns(ranged, '202503', '202603')
    expect(cmp.changes.find((c) => c.key === 'MOD_0001_2122-Q1')!.group).toBe('slip')
    expect(cmp.changes.find((c) => c.key === 'DFT_0002_2122-Q1')!.group).toBe('mismatch')
  })

  it('separates a narrative quoting last year\'s date from one quoting the new date', () => {
    const quotesNew = "Compared to financial year 24/25-Q4, the project's end-date at 25/26-Q4 remains the same date (29/03/30)"
    const ds2 = decodeUk(
      file({
        '202403': [],
        '202503': [row(0, '2028-03-30', null), row(1, '2028-10-01', "the project's end-date at 24/25-Q4 remained at 31/03/2030."), row(2, '2031-06-30', null)],
        '202603': [row(0, '2030-03-30', quotesNew), row(1, '2030-03-31', "the project's end-date at 25/26-Q4 remained the same."), row(2, '2032-03-31', "the project's end-date at 25/26-Q4 remained the same.")],
      }),
    )
    const byKey = Object.fromEntries(compareUkReturns(ds2, '202503', '202603').changes.map((c) => [c.key, c]))
    // Quotes the new date: last year's date column, not the narrative, is the odd one out.
    expect(byKey['MOD_0001_2122-Q1']!.group).toBe('slip')
    expect(byKey['MOD_0001_2122-Q1']!.kinds).not.toContain('saysUnchanged')
    // No date quoted, but last year's narrative already gave this year's date.
    expect(byKey['DFT_0002_2122-Q1']!.kinds).not.toContain('saysUnchanged')
    // No date quoted either way: noted on the item, kept out of the headline group.
    expect(byKey['HO_0003_2122-Q1']!.group).toBe('slip')
    expect(byKey['HO_0003_2122-Q1']!.kinds).toContain('saysUnchanged')
  })

  it('flags a sentence giving last year\'s date even when other sentences mention delays', () => {
    // Real wording from the 2025-26 MOD returns (Armour MBT 2025, E7 Wedgetail).
    const armour =
      "Compared to financial year 24/25-Q4, the programme's end-date at 25/26-Q4 remained the same at 22/05/2031. This is primarily due to the following factors. 1. This forecast date remains subject to confirmation and could be subject to change if anticipated delays in equipment deliveries are encountered."
    const vague = "Compared to financial year 24/25-Q4, the programme's end-date at 25/26-Q4 remained the same. Delays to testing are being managed."
    const ds3 = decodeUk(file({ '202403': [], '202503': [row(0, '2031-05-22', null), row(1, '2031-05-22', null)], '202603': [row(0, '2032-10-11', armour), row(1, '2032-10-11', vague)] }))
    const byKey = Object.fromEntries(compareUkReturns(ds3, '202503', '202603').changes.map((c) => [c.key, c]))
    expect(byKey['MOD_0001_2122-Q1']!.group).toBe('mismatch')
    // Without a quoted date, a delay mentioned anywhere still rules the claim out.
    expect(byKey['DFT_0002_2122-Q1']!.kinds).not.toContain('saysUnchanged')
  })

  it('records an end date that is withheld or set', () => {
    const w = decodeUk(
      file({
        '202403': [],
        '202503': [row(0, '2030-01-01', null), row(1, null, null, 'Not yet set')],
        '202603': [row(0, null, null, 'Withheld under FOI section 24'), row(1, '2031-01-01', null)],
      }),
    )
    const cmp = compareUkReturns(w, '202503', '202603')
    expect(cmp.changes.find((c) => c.key === 'MOD_0001_2122-Q1')!.kinds).toEqual(['dateWithheld'])
    expect(cmp.changes.find((c) => c.key === 'DFT_0002_2122-Q1')!.kinds).toEqual(['dateSet'])
  })

  it('rejects reversed or unknown returns', () => {
    expect(() => compareUkReturns(ds, '202603', '202503')).toThrow(/earlier/)
    expect(() => compareUkReturns(ds, '201903', '202603')).toThrow(/Unknown/)
  })

  it('summarises slips and mismatches by department', () => {
    const s = ukStats(compareUkReturns(ds, '202503', '202603'))
    expect(s.slips.map((c) => c.key)).toEqual(['MOD_0001_2122-Q1', 'DFT_0002_2122-Q1'])
    expect(s.mismatches).toHaveLength(1)
    expect(s.medianSlip).toBe(Math.round((1949 + 365) / 2))
    expect(s.deptMismatch).toEqual([['MOD', 1, 1]])
    expect(s.added).toBe(1)
    expect(s.removed).toBe(1)
  })
})

describe('ukHistory', () => {
  it('lists every return with the change from the one before', () => {
    const ds = decodeUk(
      file({ '202403': [row(0, '2027-12-31', UNCHANGED)], '202503': [], '202603': [row(0, '2033-05-02', UNCHANGED)] }),
    )
    expect(ukHistory(ds, 'MOD_0001_2122-Q1').map((h) => [h.period, h.snapshot?.end ?? null, h.change])).toEqual([
      ['202403', '2027-12-31', null],
      ['202503', null, null],
      ['202603', '2033-05-02', 1949],
    ])
  })
})
