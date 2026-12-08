import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeNyc, type RawNycFile } from '../../src/lib/nyc/data'
import { decodeUk, type RawUkFile } from '../../src/lib/uk/data'
import { compareReports, compareScheduleFiles, compareUkReturnsTool, findSlips, listReports, projectHistoryTool, searchProjects, ToolInputError } from './tools'

const ds = decodeNyc(JSON.parse(readFileSync('public/data/nyc.json', 'utf8')) as RawNycFile)
const latest = ds.periods[ds.periods.length - 1]!

describe('NYC tools', () => {
  it('lists reports and when reasons started', () => {
    const r = listReports(ds)
    expect(r.reports).toHaveLength(ds.periods.length)
    expect(r.reports.find((x) => x.id === '202401')?.reasonsRecorded).toBe(true)
    expect(r.reports.find((x) => x.id === '202309')?.reasonsRecorded).toBe(false)
    expect(r.source.links).toHaveLength(2)
  })

  it('defaults to the latest report against the one before', () => {
    const r = compareReports(ds, {})
    expect(r.to).toContain(latest.slice(0, 4))
    expect(r.counts.finishingLater).toBeGreaterThan(0)
    expect(r.summary).toContain('compared with')
  })

  it('accepts report labels as well as ids', () => {
    expect(compareReports(ds, { from: 'January 2026', to: '202605' }).from).toBe('January 2026')
  })

  it('scopes a comparison to one agency', () => {
    const all = compareReports(ds, { from: '202601', to: '202605' })
    const ddc = compareReports(ds, { from: '202601', to: '202605', agency: 'ddc' })
    expect(ddc.counts.finishingLater).toBeLessThan(all.counts.finishingLater)
    expect(ddc.agenciesByUnexplainedSlips.every((a) => a.agency === 'DDC')).toBe(true)
  })

  it('finds unexplained slips, largest first, matching the comparison count', () => {
    const r = findSlips(ds, { from: '202601', to: '202605', reasonGiven: 'no', limit: 100 })
    const counts = compareReports(ds, { from: '202601', to: '202605' }).counts
    expect(r.total).toBe(counts.laterWithNoReason)
    expect(r.projects.every((p) => p.reasons.length === 0)).toBe(true)
    const days = r.projects.map((p) => p.daysMoved ?? 0)
    expect(days).toEqual([...days].sort((a, b) => b - a))
  })

  it('refuses to judge missing reasons before they were collected', () => {
    expect(() => findSlips(ds, { from: '202305', to: '202309', reasonGiven: 'no' })).toThrow(ToolInputError)
  })

  it('gives a clear error for unknown reports and agencies', () => {
    expect(() => compareReports(ds, { to: '209901' })).toThrow(/Unknown report/)
    expect(() => compareReports(ds, { agency: 'XYZ' })).toThrow(/Unknown agency/)
    expect(() => compareReports(ds, { from: '202605', to: '202601' })).toThrow(/earlier/)
  })

  it('searches and returns a project history by id or unique name', () => {
    expect(searchProjects(ds, { query: 'library' }).total).toBeGreaterThan(0)
    const byId = projectHistoryTool(ds, { project: 'DDC 4180' })
    const byKey = projectHistoryTool(ds, { project: 'ddc-4180' })
    expect(byId.id).toBe('DDC-4180')
    expect(byKey.history).toEqual(byId.history)
    expect(() => projectHistoryTool(ds, { project: 'library' })).toThrow(/matches \d+ projects/)
  })
})

describe('schedule file tool', () => {
  it('reports the finish driver and silent move in the sample programme', () => {
    const r = compareScheduleFiles(
      { text: readFileSync('src/data/baseline.json', 'utf8'), name: 'baseline.json' },
      { text: readFileSync('src/data/update.json', 'utf8'), name: 'update.json' },
    )
    expect(r.finishDeltaDays).toBe(11)
    expect(r.drivers.map((d) => d.id)).toEqual(['T08'])
    expect(r.unexplainedMoves.map((m) => m.id)).toEqual(['T32'])
    expect(r.criticalPath).toContain('T08')
  })
})

describe('agency scope', () => {
  it('counts only that agency\'s projects', () => {
    const all = compareReports(ds, { from: '202601', to: '202605' })
    const ddc = compareReports(ds, { from: '202601', to: '202605', agency: 'DDC' })
    expect(ddc.counts.projectsInLaterReport).toBeLessThan(all.counts.projectsInLaterReport)
    expect(ddc.counts.projectsInLaterReport).toBeGreaterThan(0)
  })
})

describe('UK tool', () => {
  const uk = decodeUk(JSON.parse(readFileSync('public/data/uk.json', 'utf8')) as RawUkFile)

  it('compares the latest two returns and lists narrative mismatches with both dates', () => {
    const r = compareUkReturnsTool(uk, {})
    expect(r.from).toBe('2024-25 return')
    expect(r.to).toBe('2025-26 return')
    expect(r.mismatches.length).toBe(r.counts.laterNarrativeGivesLastYearsDate)
    for (const m of r.mismatches) {
      expect(m.daysMoved).toBeGreaterThan(0)
      for (const e of m.evidence) {
        expect(e.narrativeSentence).toMatch(/end[- ]?date/i)
        expect(e.publishedEndAfter > e.publishedEndBefore).toBe(true)
      }
    }
    expect(r.source.publisher).toMatch(/NISTA|Infrastructure/)
  })

  it('scopes to a department and accepts labels', () => {
    const r = compareUkReturnsTool(uk, { from: '2024-25 return', to: '202603', department: 'mod' })
    expect(r.mismatches.every((m) => m.department.startsWith('MOD'))).toBe(true)
    expect(() => compareUkReturnsTool(uk, { department: 'XYZ' })).toThrow(/Unknown department/)
    expect(() => compareUkReturnsTool(uk, { to: '1999' })).toThrow(/Unknown return/)
  })
})
