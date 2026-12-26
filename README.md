# Slip Ledger

See what moved between two schedule updates, and whether anyone explained why.

**Live:** https://jaygoneelz.github.io/slip-ledger/

![September 2026 vs May 2026 NYC report: the finding, key figures, change list and Gantt](docs/screenshots/desktop-overview.png)

The app runs on **real public data** from two places: New York City's [Capital Projects Dashboard](https://www.nyc.gov/site/capitalprojects/index.page) and the UK [Government Major Projects Portfolio](https://www.gov.uk/government/collections/major-projects-data). It also ships a fictional 40-task contractor programme to demonstrate task-level checks (critical path, finish drivers), and you can load your own schedules.

## The problem

Three times a year, NYC agencies re-forecast when each of their capital projects will finish. That covers more than 2,000 libraries, firehouses, sewers, parks and schools. When a forecast completion date moves, the agency should record a reason.

The city publishes all of this as one row per project per report. To answer "what changed since last time, and did anyone explain it?" you would line up two reports project by project. This app does that for you.

**What it found.** In the September 2026 report, published in December, compared with May 2026:

- **443 projects** are now forecast to finish later. The median slip is **153 days**.
- **164 of them (37%)** have no reason recorded, up from 70 of 358 (20%) in the May report.
- The largest unexplained slip is the Red Hook Recreation Area soccer fields reconstruction, which moved **844 days** later in a single report.
- Across all nine report-to-report updates since reasons were first collected (January 2024 to September 2026), **1,160 of 3,848 forecast slips (30%)** had no reason recorded.

**The UK version.** Every March, each UK department files a return for its largest projects: an end date, plus a sentence on whether that date changed. In the 2025-26 return, compared with 2024-25:

- **65 of 189 projects** have a later end date. The median move is **467 days**.
- For **12 of them** (11 Ministry of Defence programmes and one Home Office project), the department's narrative says the end date did not change and still gives last year's date. Land ISTAR's narrative says its end date "remained the same at 31/12/2027"; the date published beside it is 2 May 2033.

![2025-26 UK return: Land ISTAR's narrative gives 31/12/2027 while the published end date is 2 May 2033](docs/screenshots/desktop-uk-mismatch.png)

I read all twelve narratives against both dates, then searched every later-dated narrative for last year's date in any format to make sure none were missed. The earlier returns have no such cases. The detector and its guards are in [ADR-0006](docs/adr/0006-uk-major-projects-as-second-source.md).

## Who it's for

- **Oversight and audit staff** (NYC comptroller and council, the UK National Audit Office and select committees, agency PMOs) preparing questions before a capital-programme review.
- **Journalists and residents** following a specific project, who want its whole forecast history in one place.
- **Planners and project managers** comparing two versions of their own programme. Load your files, and the same review works at task level with critical path.

Any construction project has the same job each month: when the update lands, find the real changes, separate causes from knock-on effects, and catch dates that moved without a note.

## What it does

- **Compare any two UK returns.** Projects are grouped into *later, narrative gives last year's date*, *later*, *earlier* and other changes (joined or left the portfolio, end date withheld under FOI, delivery confidence changed). The details panel quotes the narrative next to both dates.
- **Compare any two NYC reports.** The app finds projects that finish later or earlier, change phase, complete, get added to the dashboard or drop off it.
- **Slips grouped by whether a reason was given.** The groups are *no reason given*, *reason given* and *earlier*, and slips are sorted by size. Filter by change type and agency, or search by project, id, borough or description.
- **Gantt.** Bars from the earlier report appear dashed behind the later ones, and the later bar is split into design, procurement and construction phases. Selecting a project scrolls to it and highlights it.
- **Details panel.** Shows before and after values, the recorded reasons, and the project's **forecast history across every report**, so you can see whether a project slips repeatedly.
- **Finding first.** The page leads with the main finding for the two reports picked, then the key figures and the largest cases. A plain-English summary you can copy into a briefing sits underneath. All of it is generated from the data, with no AI calls.
- **Help for first-time readers.** A short *How to read this* guide, a *?* note on each figure explaining the term, a line saying when the data was last updated and how often the source publishes, and a comparison with the previous report ("up from 70 (20%) in the May 2026 report").
- **Readable names.** Project names typed in capitals in the source files are shown in normal case, keeping agency and programme abbreviations (DDC, NYCHA, HVAC, AUKUS).
- **Export, share, print.** *Download CSV* saves the filtered change list, *Copy link to this view* copies the current comparison, and printing gives a two-page brief: the finding, the figures, the summary and the top 20 changes, without the controls.
- **Shareable links.** The address bar always holds the current view, so a link like [`?from=202601&to=202605&item=DDC-4180`](https://jaygoneelz.github.io/slip-ledger/?from=202601&to=202605&item=DDC-4180) or [`?data=uk&item=MOD_0056_2122-Q3`](https://jaygoneelz.github.io/slip-ledger/?data=uk&from=202503&to=202603&item=MOD_0056_2122-Q3) opens that comparison with that project selected. Each details panel has a *Copy link* button.
- **Task-level mode** for the sample programme or your own JSON/CSV files: start/finish/duration/predecessor changes, critical path before and after, finish drivers, affected successors.
- **Accessible:** keyboard navigation for the list and the Gantt, visible focus, WCAG AA contrast in light and dark mode (it follows the system setting), layouts for 375px and 1440px, and loading placeholders that respect reduced motion.
- **Ask Claude about it.** An [MCP server](#ask-claude-mcp-server) exposes the same comparison engine as tools, so an AI assistant answers from computed numbers instead of guessing.

| Silent slip with its forecast history | 375px |
| --- | --- |
| ![Asser Levy Recreation Center HVAC: +947 days with no reason recorded, May 2026 report](docs/screenshots/desktop-silent-change.png) | ![Mobile stacked layout](docs/screenshots/mobile-375.png) |

![Sample programme: steel fabrication drives an 11-day finish slip](docs/screenshots/desktop-sample-critical-path.png)

## How it fits together

```mermaid
flowchart LR
  NYC[NYC Open Data] -->|fetch-nyc.mjs, weekly| Snap[public/data/nyc.json]
  Snap --> NycCmp[nyc/compare.ts]
  GOV[GOV.UK major projects data] -->|fetch-uk.mjs, weekly| UkSnap[public/data/uk.json]
  UkSnap --> UkCmp[uk/compare.ts]
  UkCmp --> UkAd[UK adapter]
  UkAd --> Model
  Files[Sample or your JSON/CSV] --> Diff[diff.ts + criticalPath.ts]
  NycCmp --> NycAd[NYC adapter]
  Diff --> TaskAd[task adapter]
  NycAd --> Model[ReviewModel]
  TaskAd --> Model
  Model --> UI[React UI]
  NycCmp --> MCP[MCP tools]
  UkCmp --> MCP
  Diff --> MCP
```

## Design decisions and trade-offs

**1. Call a slip "unexplained" only when agencies were collecting reasons.**
NYC added the reason field in the January 2024 report. My first version counted 2023 slips as unexplained and overstated the problem. The app now reports missing reasons for a window only if every report in it collected them. Otherwise those slips go to a separate *before reasons were recorded* group, and the summary says why.
*Trade-off:* comparisons that reach back before 2024 lose the explained/unexplained split. I chose an accurate smaller figure over a misleading larger one.

**2. One review model, two adapters.**
The NYC comparison and the task-schedule diff are different problems: portfolio vs programme, reasons vs predecessors. They share no logic. Each has an adapter that produces the same `ReviewModel` (items, groups, bars, detail rows, summary), and every component renders only that model.
*Trade-off:* the adapters carry some presentation decisions, such as which chips to show and how each table row is labelled. In return, the list, chart and details panel have no `if (source === …)` branches; only the data picker knows which source is loaded. Adding the UK data took one new adapter and no new screen.

**3. Ship a snapshot and refresh it at build time.**
`scripts/fetch-nyc.mjs` pulls both datasets and joins them per project and report. It writes a compact snapshot of about 740 KB (gzipped). GitHub Actions re-runs it weekly and falls back to the committed snapshot if NYC Open Data is down.
The alternative, calling NYC's API from the browser, would tie every page load to a third-party service.
*Trade-off:* the site can lag NYC by up to a week. NYC publishes three times a year, so the lag costs nothing, and the page loads without waiting on another server.

**4. Draw phases as segments of one bar.**
NYC publishes actual dates for design, procurement and construction, plus a forecast end for the current phase only. One bar per project, split into phases, keeps 700+ projects readable. I draw any stretch without phase dates in a neutral fill and label it in the legend, so the chart doesn't invent a phase split.
*Trade-off:* the three phase colours form one blue ramp (checked with a palette validator), so they sit close together. White seams separate the segments, and the details table gives every phase date as text.

**5. The MCP tools return computed figures with their source.**
The tools call the same tested functions as the web app, and each result names its dataset and snapshot date. If the data can't answer a question, the tool says why. Ask for "slips with no reason" in 2023 and it explains that NYC hadn't started collecting reasons.
*Trade-off:* the tools are fixed queries (compare, find, search, history), so some questions take two calls. In return, you can trace every figure the assistant quotes to tested code.

Longer write-ups of these and the data-source choice live in [docs/adr](docs/adr/).

## Ask Claude (MCP server)

`mcp/` holds a local [Model Context Protocol](https://modelcontextprotocol.io) server built on the official SDK. Connect it to Claude Desktop, Claude Code or any MCP client and ask things like:

- "Which DDC projects slipped with no reason in the latest NYC report?"
- "Show me the forecast history for the NYPL pedestrian improvements."
- "Compare the January and May 2026 reports for Parks."
- "Which UK projects moved their end date while the narrative still gave the old one?"
- "Here are two programme exports. What's driving the finish date?"

| Tool | Answers |
| --- | --- |
| `list_reports` | Which reports exist, and which recorded reasons |
| `compare_reports` | Portfolio counts, median slip, top reasons and agencies, optionally for one agency |
| `compare_uk_returns` | UK returns: later and earlier end dates, and projects whose narrative still gives last year's date, with the exact sentence; optionally for one department |
| `find_slips` | Projects forecast to finish later, filtered by agency, borough, minimum days, reason given or not |
| `search_projects` | Find a project by name, id, borough or description |
| `project_history` | One project's forecast, phase, change and reason in every report |
| `compare_schedule_files` | Task-level diff of two JSON/CSV programmes: finish change, drivers, critical path, moves with no note |

All tools are read-only and run locally against the bundled snapshot.

```bash
npm install && npm ci --prefix mcp
npm run mcp:build
# Claude Code
claude mcp add slip-ledger -- node /absolute/path/to/slip-ledger/mcp/dist/server.mjs
```

For Claude Desktop, add this to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "slip-ledger": { "command": "node", "args": ["/absolute/path/to/slip-ledger/mcp/dist/server.mjs"] }
  }
}
```

`node mcp/scripts/smoke.mjs <baseline> <update>` starts the server through a real MCP client and calls every tool once.

![An MCP client calling compare_uk_returns for MOD: 11 of 14 later end dates have a narrative that gives last year's date, each with the exact sentence and both published dates](docs/screenshots/mcp-compare-uk-returns.png)

That is a real call through the SDK's client against the built server. An assistant such as Claude gets the same JSON and answers from it.

## Checked against the source

- For every pair of consecutive reports, the app's computed change in completion date matches the `variance` column NYC publishes, across 6,700 project updates. That check is a Vitest test against the real snapshot (`src/lib/nyc/compare.test.ts`).
- For the UK data, a test recounts later end dates straight from the snapshot and checks it against the figure the app shows. A second test fails if any return has neither an end date nor a stated reason for leaving it out.
- The task-level critical path and diff logic are tested on small networks you can check by hand: float on a loose end, a parallel path overtaking, ties, cycles, and inherited vs own slip. The fictional sample's intended story is also pinned in a test.

## How I checked it

- **Checked every UK flag by hand, then had it reviewed.** The first version of the UK detector flagged 11 projects. Reading them showed one had published a date range the year before, with the new date inside it. An independent review pass then showed two more where last year's date column, not the narrative, was the odd one out, and that "remains changed" would have matched. I narrowed the headline to narratives that give last year's date, and turned the real sentences into tests. A last fact-check, searching the raw files for last year's date in any format, found four the detector had skipped because the narrative mentioned a delay elsewhere, or wrote the date as "29 March 2030". A sentence that gives last year's date is now judged on its own.
- **Checked data claims.** Before choosing NYC, I compared it with the UK major-projects data, MTA milestone schedules and city capital-improvement datasets, then queried the live API to confirm the volumes. Profiling the real data exposed the 2024 reason-field cut-off. That corrected an earlier headline figure and became design decision 1.
- **Tests as the contract.** 125 Vitest tests cover parsing, name tidying, CSV export, shareable links, diff, critical path, the NYC and UK comparisons and their summaries, and every MCP tool, including the published-variance check above. A smoke script also drives the MCP server through the SDK's own client.
- **Browser checks on every build.** 25 Playwright tests (`e2e/`) run against the production build before each deploy: all three data sources load without console errors, no sideways scrolling at 375, 768 and 1440px, arrow-key navigation, shareable links, the chart keeping its place after an empty search, file upload with a good and a bad CSV, Copy, the first-visit guide and term help, CSV download, the copy-link button, loading placeholders, the print layout, the chart's edge fade and the empty-search state. Before I added them to CI, I checked that the chart test fails when the old scroll bug is put back.
- **Accessibility and colour checked by tools.** An axe-core scan in the same Playwright run fails the build on any WCAG 2.1 AA violation, on all three sources, the phone layout and dark mode, and I ran every text and UI colour pair through the WCAG contrast formula. Those checks led to a darker input border, row labels that keep their visible text, and a validated phase palette.

The first version ran on a made-up demo schedule. I dropped it for real public data, so the tool answers a real question on NYC's and the UK's own reports. Before anything went to an audit office, one more full check against the raw files, rather than the green tests, moved the UK count from 8 to 12 and the project total from 187 to 189.

## Known limitations

- Task-level critical path uses calendar days and finish-to-start links only ([ADR-0004](docs/adr/0004-date-based-critical-path.md)).
- The Gantt renders every row; it is fine at NYC's 750 to 1,428 changes per comparison but would need windowing for tens of thousands.
- GitHub pauses scheduled workflows after 60 days without commits, so the weekly data refresh may need re-enabling from the Actions tab.
- The UK narrative check is a set of regular expressions. It can miss a narrative that says "unchanged" in unusual words. A vague "unchanged" with no date is skipped if the narrative mentions a delay anywhere; one that gives last year's date is judged on its own sentence.

## Data

**NYC (real):** NYC Open Data, Mayor's Office of Operations:
- [Capital Projects Dashboard – Citywide Schedule History and Variance](https://data.cityofnewyork.us/d/95tx-snak) (forecast and actual completion per project per report, with variance and reason)
- [Capital Projects Dashboard – Citywide Budget and Schedule](https://data.cityofnewyork.us/d/fb86-vt7u) (phase dates and budgets; a project's budget lines are summed, and its phase dates merged to the earliest start and latest end)

Project names and descriptions appear as the agencies publish them, capitals included.

**UK (real):** [Government Major Projects Portfolio data](https://www.gov.uk/government/collections/major-projects-data), National Infrastructure and Service Transformation Authority (formerly the Infrastructure and Projects Authority), under the Open Government Licence v3.0. Four annual returns, 2022-23 to 2025-26: per-department CSVs before 2025, one consolidated CSV after. Projects are joined across years by their GMPP id; the two 2025-26 projects published without one are keyed by department and name. Where a return gives an end-date range, the app uses the mid point (or the later end if no mid point is given) and shows the range.

**Sample programme (fictional):** `src/data/*.json`, generated by `scripts/generate-demo.mjs`. All project, task and company names are made up.

**Your own files:** JSON (`{ "name", "dataDate", "tasks": [...] }` or a bare array) or CSV:

```
id,name,start,finish,duration,predecessors,owner,percentComplete,note
T04,Piling,2027-03-29,2027-04-17,20,T02;T03;T41,Deepcore Piling,100,
```

Dates are `YYYY-MM-DD` and inclusive. Predecessors are finish-to-start, separated by `;`. Your browser parses the files; nothing is uploaded.

## Run it

```bash
npm install
npm run dev          # local dev server
npm test             # Vitest
npm run test:e2e     # Playwright browser checks (run npm run build first)
npm run build        # strict type-check + production build
npm run data:nyc     # refresh the NYC snapshot from NYC Open Data
npm run data:uk      # refresh the UK snapshot from GOV.UK
npm run data:sample  # regenerate the fictional sample programme
npm run mcp:build    # build the MCP server (after npm ci --prefix mcp)
```

Stack: Vite, React and TypeScript (strict), plain CSS, Vitest, and Playwright with axe-core for browser checks. No UI framework and no backend. The MCP server uses `@modelcontextprotocol/sdk` and `zod`. It is a separate package in `mcp/`, so neither is part of the web app.

```
src/
  lib/nyc/        NYC decode, period comparison, review adapter (+ tests)
  lib/uk/         UK decode, narrative check, review adapter (+ tests)
  lib/            task diff, critical path, parsing, review model, filters (+ tests)
  components/     SourceBar, ImpactSummary, ChangeList, Gantt, DetailsPanel, FileLoader
mcp/src/          MCP server and its tools (+ tests)
scripts/          fetch-nyc.mjs, fetch-uk.mjs, generate-demo.mjs
public/data/      NYC and UK snapshots
```

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You're free to use, study and change this code for any noncommercial purpose. Commercial use needs my written permission. Versions published before 25 December 2026 were released under MIT. The NYC data is from NYC Open Data; the UK data is published under the Open Government Licence v3.0. The Barlow and Barlow Condensed typefaces are self-hosted under the SIL Open Font License 1.1 ([src/fonts/OFL.txt](src/fonts/OFL.txt)).
