import { readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { decodeNyc, type NycDataset, type RawNycFile } from '../../src/lib/nyc/data'
import { decodeUk, type RawUkFile, type UkDataset } from '../../src/lib/uk/data'
import { compareReports, compareScheduleFiles, compareUkReturnsTool, findSlips, listReports, projectHistoryTool, searchProjects, ToolInputError } from './tools'

const here = fileURLToPath(new URL('.', import.meta.url))
const dataPath = process.env.NYC_DATA_PATH ?? resolve(here, '../../public/data/nyc.json')

let cached: NycDataset | null = null
function nyc(): NycDataset {
  cached ??= decodeNyc(JSON.parse(readFileSync(dataPath, 'utf8')) as RawNycFile)
  return cached
}

const ukPath = process.env.UK_DATA_PATH ?? resolve(here, '../../public/data/uk.json')
let ukCached: UkDataset | null = null
function uk(): UkDataset {
  ukCached ??= decodeUk(JSON.parse(readFileSync(ukPath, 'utf8')) as RawUkFile)
  return ukCached
}

const MAX_SCHEDULE_BYTES = 5_000_000

/** The tool accepts any path, so only schedule-shaped files are opened. */
function readSchedule(path: string): { text: string; name: string } {
  if (!/\.(json|csv)$/i.test(path)) throw new ToolInputError(`Only .json or .csv schedule files can be compared: ${basename(path)}`)
  if (statSync(path).size > MAX_SCHEDULE_BYTES) throw new ToolInputError(`${basename(path)} is larger than 5 MB`)
  return { text: readFileSync(path, 'utf8'), name: basename(path) }
}

function respond(run: () => unknown) {
  try {
    const result = run()
    return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] }
  } catch (e) {
    const message = e instanceof ToolInputError || e instanceof Error ? e.message : String(e)
    return { content: [{ type: 'text' as const, text: message }], isError: true }
  }
}

const report = z.string().optional().describe('Report id like "202605" or label like "May 2026". Defaults to the latest report and the one before it.')
const readOnly = { readOnlyHint: true, openWorldHint: false }

const server = new McpServer({ name: 'slip-ledger', version: '1.0.0' })

server.registerTool(
  'list_reports',
  {
    title: 'List NYC reports',
    description: 'Lists the NYC Capital Projects Dashboard reports in the snapshot and which ones recorded reasons for changed forecasts.',
    annotations: readOnly,
  },
  () => respond(() => listReports(nyc())),
)

server.registerTool(
  'compare_reports',
  {
    title: 'Compare two NYC reports',
    description:
      'Portfolio-level comparison of two NYC capital project reports: how many projects finish later or earlier, how many slipped with no reason recorded, median slip, top reasons and agencies. Optionally scoped to one agency.',
    inputSchema: { from: report, to: report, agency: z.string().optional().describe('Agency code, e.g. DDC, DPR, DEP') },
    annotations: readOnly,
  },
  (args) => respond(() => compareReports(nyc(), args)),
)

server.registerTool(
  'compare_uk_returns',
  {
    title: 'Compare two UK major projects returns',
    description:
      "UK Government Major Projects Portfolio: compares two annual returns. Counts projects whose end date moved later or earlier, and lists those whose department's schedule narrative says the end date did not change and still gives last year's date, although the published date moved later. Each comes with the exact sentence and both published dates. Optionally scoped to one department (e.g. MOD, HO, DFT).",
    inputSchema: {
      from: z.string().optional().describe('Return id like "202503" or label like "2024-25 return". Defaults to the one before "to".'),
      to: z.string().optional().describe('Return id or label. Defaults to the latest.'),
      department: z.string().optional().describe('Department code, e.g. MOD, HO, DFT, DESNZ'),
      limit: z.number().int().min(1).max(100).optional(),
    },
    annotations: readOnly,
  },
  (args) => respond(() => compareUkReturnsTool(uk(), args)),
)

server.registerTool(
  'find_slips',
  {
    title: 'Find projects that slipped',
    description:
      'Projects whose forecast completion moved later between two NYC reports, largest first. Filter by agency, borough, minimum days, and whether the agency recorded a reason.',
    inputSchema: {
      from: report,
      to: report,
      agency: z.string().optional(),
      borough: z.string().optional().describe('Manhattan, Brooklyn, Queens, Bronx, Staten Island or Citywide'),
      reasonGiven: z.enum(['yes', 'no', 'any']).optional().describe('"no" returns slips with no reason recorded'),
      minDays: z.number().int().positive().optional(),
      limit: z.number().int().positive().max(100).optional(),
    },
    annotations: readOnly,
  },
  (args) => respond(() => findSlips(nyc(), args)),
)

server.registerTool(
  'search_projects',
  {
    title: 'Search NYC projects',
    description: 'Finds NYC capital projects by name, id (e.g. "DDC 4180"), borough or description words.',
    inputSchema: { query: z.string(), limit: z.number().int().positive().max(50).optional() },
    annotations: readOnly,
  },
  (args) => respond(() => searchProjects(nyc(), args)),
)

server.registerTool(
  'project_history',
  {
    title: 'Forecast history of one project',
    description: "One NYC project's forecast completion, phase, change and recorded reason in every report, plus total drift.",
    inputSchema: { project: z.string().describe('Project id like "DDC 4180" or a unique part of its name') },
    annotations: readOnly,
  },
  (args) => respond(() => projectHistoryTool(nyc(), args)),
)

server.registerTool(
  'compare_schedule_files',
  {
    title: 'Compare two schedule files',
    description:
      'Task-level comparison of a baseline and an updated schedule (JSON or CSV on disk): finish-date change, the tasks driving it, newly critical tasks, moves with no note, and the full change list.',
    inputSchema: {
      baselinePath: z.string().describe('Absolute path to the baseline JSON or CSV'),
      updatePath: z.string().describe('Absolute path to the updated JSON or CSV'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  (args) =>
    respond(() =>
      compareScheduleFiles(readSchedule(args.baselinePath), readSchedule(args.updatePath)),
    ),
)

await server.connect(new StdioServerTransport())
