import { describe, expect, it } from 'vitest'
import { parseCsv, parseScheduleFile, ScheduleParseError } from './parse'

const header = 'id,name,start,finish,duration,predecessors,owner,percentComplete,note'

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas and CRLF', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ])
  })

  it('skips blank lines', () => {
    expect(parseCsv('a,b\n\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})

describe('parseScheduleFile', () => {
  it('reads a CSV schedule with multi-value predecessors', () => {
    const csv = [header, 'A,Dig,2027-01-01,2027-01-05,5,,Ground Co,100,', 'B,Pour,2027-01-06,2027-01-08,3,"A",Concrete Co,0,"Wait, then pour"', 'C,Cure,2027-01-09,2027-01-10,2,A;B,Concrete Co,0,'].join('\n')
    const s = parseScheduleFile(csv, 'march.csv')
    expect(s.name).toBe('march')
    expect(s.tasks[2]!.predecessors).toEqual(['A', 'B'])
    expect(s.tasks[1]!.note).toBe('Wait, then pour')
    expect(s.tasks[0]!.note).toBeUndefined()
  })

  it('reads a JSON object or a bare array', () => {
    const tasks = [{ id: 'A', name: 'Dig', start: '2027-01-01', finish: '2027-01-02', duration: 2, predecessors: [], owner: 'X', percentComplete: 0 }]
    expect(parseScheduleFile(JSON.stringify({ name: 'April', dataDate: '2027-04-30', tasks }), 'x.json')).toMatchObject({ name: 'April', dataDate: '2027-04-30' })
    expect(parseScheduleFile(JSON.stringify(tasks), 'may.json').name).toBe('may')
  })

  it.each([
    ['missing column', 'id,name\nA,B', /missing column/],
    ['bad date', `${header}\nA,Dig,2027-02-30,2027-03-01,1,,X,0,`, /not a YYYY-MM-DD date/],
    ['finish before start', `${header}\nA,Dig,2027-03-02,2027-03-01,1,,X,0,`, /finish is before start/],
    ['unknown predecessor', `${header}\nA,Dig,2027-03-01,2027-03-01,1,Z,X,0,`, /unknown predecessor "Z"/],
    ['duplicate id', `${header}\nA,Dig,2027-03-01,2027-03-01,1,,X,0,\nA,Dig,2027-03-01,2027-03-01,1,,X,0,`, /Duplicate task id/],
    ['cycle', `${header}\nA,Dig,2027-03-01,2027-03-01,1,B,X,0,\nB,Dig,2027-03-02,2027-03-02,1,A,X,0,`, /Circular dependency/],
    ['bad percent', `${header}\nA,Dig,2027-03-01,2027-03-01,1,,X,140,`, /0–100/],
  ])('rejects %s', (_label, csv, message) => {
    expect(() => parseScheduleFile(csv, 'bad.csv')).toThrow(ScheduleParseError)
    expect(() => parseScheduleFile(csv, 'bad.csv')).toThrow(message)
  })

  it('keeps a quote inside an unquoted field as text', () => {
    const csv = [header, 'A,6" pipe run,2027-01-01,2027-01-02,2,,X,0,'].join('\n')
    expect(parseScheduleFile(csv, 'q.csv').tasks[0]!.name).toBe('6" pipe run')
  })

  it('rejects a blank number instead of reading it as zero', () => {
    const csv = [header, 'A,Dig,2027-01-01,2027-01-02,,,X,0,'].join('\n')
    expect(() => parseScheduleFile(csv, 'b.csv')).toThrow(/"duration" must be a number/)
  })

  it('accepts numeric ids in JSON', () => {
    const tasks = [{ id: 10, name: 'Dig', start: '2027-01-01', finish: '2027-01-02', duration: 2, predecessors: [], owner: 'X', percentComplete: 0 }]
    expect(parseScheduleFile(JSON.stringify(tasks), 'n.json').tasks[0]!.id).toBe('10')
  })

  it('rejects JSON without tasks', () => {
    expect(() => parseScheduleFile('{"name":"x"}', 'x.json')).toThrow(/needs a "tasks" array/)
    expect(() => parseScheduleFile('{oops', 'x.json')).toThrow(/not valid JSON/)
  })
})
