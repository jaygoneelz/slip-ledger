import { describe, expect, it } from 'vitest'
import { changesCsv, csvFileName } from './csv'
import baseline from '../data/baseline.json'
import update from '../data/update.json'
import { diffSchedules } from './diff'
import { taskReviewModel } from './taskReview'
import type { Schedule } from './types'

const sampleModel = () => taskReviewModel(diffSchedules(baseline as Schedule, update as Schedule))

describe('changesCsv', () => {
  it('writes a header and one quoted row per change', () => {
    const model = sampleModel()
    const csv = changesCsv(model, model.items.filter((i) => i.group))
    const lines = csv.trim().split('\n')
    expect(lines[0]).toBe(`ID,Name,${model.ownerLabel},Change,Days moved,"Finish, ${model.beforeName}","Finish, ${model.afterName}",Notes`)
    expect(lines).toHaveLength(model.items.filter((i) => i.group).length + 1)
  })

  it('names the file after the source and the two reports', () => {
    expect(csvFileName({ ...sampleModel(), source: 'nyc', beforeName: 'May 2026 report', afterName: 'September 2026 report' })).toBe(
      'slip-ledger-nyc-may-2026-report-to-september-2026-report.csv',
    )
  })
})
