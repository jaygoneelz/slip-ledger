import { describe, expect, it } from 'vitest'
import { daysBetween, formatDate, formatDelta, fromDay, isIsoDate, toDay } from './dates'
import { isFiltered, listItems, ganttItems, matches, NO_FILTERS } from './filter'
import { days, formatMoney, formatNumber, percent } from './format'
import { nextListId } from './keyboard'
import type { ReviewItem, ReviewModel } from './review'

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2027-02-29')).toBe(false)
    expect(isIsoDate('2027-1-01')).toBe(false)
  })

  it('round-trips and counts days across DST and leap years', () => {
    expect(fromDay(toDay('2027-03-28'))).toBe('2027-03-28')
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
  })

  it('formats dates and signed deltas', () => {
    expect(formatDate('2027-11-03')).toBe('3 Nov 2027')
    expect(formatDelta(1098)).toBe('+1,098d')
    expect(formatDelta(-3)).toBe('−3d')
    expect(formatDelta(0)).toBe('0d')
  })
})

describe('format', () => {
  it('formats numbers, money, percentages and day counts', () => {
    expect(formatNumber(1234567)).toBe('1,234,567')
    expect(formatMoney(10_400_000)).toBe('$10.4m')
    expect(formatMoney(2_500_000_000)).toBe('$2.5bn')
    expect(formatMoney(null)).toBeNull()
    expect(percent(69, 357)).toBe('19%')
    expect(percent(1, 0)).toBe('0%')
    expect(days(1)).toBe('1 day')
    expect(days(-1098)).toBe('1,098 days')
  })
})

describe('nextListId', () => {
  const ids = ['a', 'b', 'c']
  it('moves and clamps', () => {
    expect(nextListId(ids, 'a', 'ArrowDown')).toBe('b')
    expect(nextListId(ids, 'c', 'ArrowDown')).toBe('c')
    expect(nextListId(ids, 'a', 'ArrowUp')).toBe('a')
    expect(nextListId(ids, 'b', 'End')).toBe('c')
    expect(nextListId(ids, 'c', 'Home')).toBe('a')
    expect(nextListId(ids, 'a', 'PageDown')).toBe('c')
  })
  it('starts from the right end with no selection and ignores other keys', () => {
    expect(nextListId(ids, null, 'ArrowDown')).toBe('a')
    expect(nextListId(ids, null, 'ArrowUp')).toBe('c')
    expect(nextListId(ids, 'a', 'Tab')).toBeNull()
    expect(nextListId([], null, 'ArrowDown')).toBeNull()
  })
})

const item = (id: string, group: string | null, order: number, extra: Partial<ReviewItem> = {}): ReviewItem => ({
  id,
  label: id,
  name: `Name ${id}`,
  owner: 'DDC',
  group,
  kinds: group ? ['slipped'] : [],
  chips: [],
  headerChips: [],
  delta: null,
  added: false,
  removed: false,
  order,
  meta: [],
  rows: [],
  note: null,
  search: `${id} name ${id}`.toLowerCase(),
  ...extra,
})

const model = (ganttOrder: 'list' | 'schedule', items: ReviewItem[]): ReviewModel => ({
  source: 'tasks',
  beforeName: 'A',
  afterName: 'B',
  headline: { text: '', detail: '' },
  figures: [],
  guide: [],
  summary: '',
  highlights: [],
  groups: [
    { id: 'g1', label: 'One', tone: 'critical' },
    { id: 'g2', label: 'Two', tone: 'neutral' },
  ],
  kindLabels: {},
  ownerLabel: 'Owner',
  items,
  ganttOrder,
  dayWidth: 1,
  markers: [],
  legend: [],
  itemNoun: 'task',
  searchHint: '',
  dashedLabel: 'baseline',
})

describe('filters', () => {
  const items = [
    item('t3', 'g2', 0),
    item('t1', 'g1', 2, { owner: 'DPR' }),
    item('t2', null, 1),
    item('t4', 'g1', 3, { kinds: ['earlier'] }),
  ]

  it('lists changed items in group order, then item order', () => {
    expect(listItems(model('schedule', items), NO_FILTERS).map((i) => i.id)).toEqual(['t1', 't4', 't3'])
  })

  it('shows unchanged rows in the schedule Gantt only when nothing narrows the view', () => {
    const m = model('schedule', items)
    expect(ganttItems(m, NO_FILTERS, listItems(m, NO_FILTERS)).map((i) => i.id)).toEqual(['t3', 't2', 't1', 't4'])
    const f = { ...NO_FILTERS, owner: 'DDC' }
    expect(ganttItems(m, f, listItems(m, f)).map((i) => i.id)).toEqual(['t3', 't4'])
  })

  it('makes the list Gantt mirror the change list', () => {
    const m = model('list', items)
    const listed = listItems(m, NO_FILTERS)
    expect(ganttItems(m, NO_FILTERS, listed)).toBe(listed)
  })

  it('matches kind, owner and case-insensitive search together', () => {
    expect(matches(items[3]!, { kind: 'earlier', owner: 'DDC', query: 'T4' })).toBe(true)
    expect(matches(items[3]!, { kind: 'slipped', owner: 'all', query: '' })).toBe(false)
    expect(isFiltered(NO_FILTERS)).toBe(false)
    expect(isFiltered({ ...NO_FILTERS, query: '  ' })).toBe(false)
  })
})
