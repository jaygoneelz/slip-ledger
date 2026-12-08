# ADR-0004: Compute critical path from scheduled dates, not a full CPM reschedule

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

Task-level comparisons need critical path for both versions to flag tasks newly on or off it and to identify what drives the finish date.

## Decision

Treat each task's scheduled dates as its early dates, then run a backward pass from the project finish (finish-to-start links, calendar days) to get late dates and total float. Float of zero or less is critical. A task's "own slip" is the finish movement not explained by its latest predecessor moving.

## Options Considered

### A. Full forward-and-backward CPM from durations
**Pros:** textbook. **Cons:** re-plans the project; ignores progress, constraints and manual moves already in the planner's dates, so results disagree with the programme being reviewed.

### B. Backward pass over issued dates (chosen)
**Pros:** reflects what the planner actually issued; simple and testable. **Cons:** no working calendars, lags, or SS/FF/SF links.

## Consequences

- Results match the dates people are looking at.
- Not a replacement for P6 or MS Project scheduling; the README says so.
- Revisit if uploads commonly include non-FS links or calendars.
