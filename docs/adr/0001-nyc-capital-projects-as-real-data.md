# ADR-0001: Use the NYC Capital Projects Dashboard as the real data source

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

The first version ran on a fictional contractor programme. A review tool is only convincing if it finds something real, but contractor programmes (Primavera/MS Project files with baselines and updates) are commercially confidential and essentially never published.

## Decision

Build the default view on NYC's Capital Projects Dashboard: forecast and actual completion per project per report, three reports a year since May 2023, with a coded reason when a forecast changes. Keep the fictional programme and file upload for task-level features.

## Options Considered

| Option | Update cadence | Granularity | Reasons for change | Verdict |
| --- | --- | --- | --- | --- |
| NYC Capital Projects Dashboard | 3 per year, 10 reports | Project + phase dates | Coded field, from Jan 2024 | Chosen |
| UK Government Major Projects Portfolio | Annual | Project only | Free-text narrative | Too few for the main source; added later as a second one ([ADR-0006](0006-uk-major-projects-as-second-source.md)) |
| MTA capital project milestones | Quarterly (stated) | Phase + activity | Delay flag | One release, 416 rows |
| City capital-improvement datasets (e.g. San Diego) | Varies | Budget-centric | None | No schedule history |
| Public P6 templates (DOT sites) | n/a | Task | n/a | Templates, not real projects |

## Trade-off Analysis

NYC gives history, volume (about 2,300 projects per report) and a reason field that makes "moved without explanation" a real, checkable finding. It has no task-to-task logic, so critical path cannot apply to it.

## Consequences

- The headline findings come from real data and can be checked against NYC's own published variance.
- The app now serves two shapes of data, which led to ADR-0002.
- Critical path stays, but only for the sample programme and uploaded files.
- Reasons only exist from January 2024; the comparison logic must respect that (see README decision 1).
