import { describe, expect, it } from 'vitest'
import { readLink, resolvePeriods, writeLink } from './link'

describe('shareable links', () => {
  it('round-trips an NYC view', () => {
    const link = writeLink({ source: 'nyc', from: '202601', to: '202605', item: 'DDC-4180' })
    expect(link).toBe('?from=202601&to=202605&item=DDC-4180')
    expect(readLink(link)).toEqual({ source: 'nyc', from: '202601', to: '202605', item: 'DDC-4180' })
  })

  it('round-trips a sample-programme view without report periods', () => {
    const link = writeLink({ source: 'sample', from: '202601', item: 'T08' })
    expect(link).toBe('?data=sample&item=T08')
    expect(readLink(link)).toEqual({ source: 'sample', item: 'T08' })
  })

  it('round-trips a UK view with its returns', () => {
    const link = writeLink({ source: 'uk', from: '202503', to: '202603', item: 'MOD_0461_2122-Q3' })
    expect(link).toBe('?data=uk&from=202503&to=202603&item=MOD_0461_2122-Q3')
    expect(readLink(link)).toEqual({ source: 'uk', from: '202503', to: '202603', item: 'MOD_0461_2122-Q3' })
  })

  it('ignores malformed or empty values', () => {
    expect(readLink('?from=2026-01&to=<script>&item=%20')).toEqual({ source: 'nyc' })
    expect(writeLink({ source: 'nyc' })).toBe('')
  })

  it('falls back to valid report pairs', () => {
    const periods = ['202305', '202309', '202401', '202405']
    expect(resolvePeriods(periods, '202309', '202405')).toEqual({ from: '202309', to: '202405' })
    expect(resolvePeriods(periods, '202405', '202309')).toEqual({ from: '202305', to: '202309' })
    expect(resolvePeriods(periods, undefined, '202401')).toEqual({ from: '202309', to: '202401' })
    expect(resolvePeriods(periods, '209901', '209905')).toEqual({ from: '202401', to: '202405' })
  })
})
