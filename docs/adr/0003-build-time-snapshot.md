# ADR-0003: Ship a build-time data snapshot instead of calling the API from the browser

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

NYC Open Data serves the datasets through a public API, but the app needs two datasets joined per project and report, and the API occasionally returns "service unavailable" (seen during development).

## Decision

`scripts/fetch-nyc.mjs` fetches both datasets, joins them, and writes a compact snapshot to `public/data/nyc.json` (about 680 KB gzipped). The snapshot is committed. The Pages workflow refreshes it weekly and falls back to the committed copy if the fetch fails.

## Options Considered

| | Browser calls API | Build-time snapshot (chosen) |
| --- | --- | --- |
| Freshness | Live | Up to 7 days behind |
| Availability | Depends on NYC API per visit | Static file on Pages |
| Join cost | In every browser | Once per build |
| Reproducible tests | No | Yes, tests run against the snapshot |

## Consequences

- NYC publishes three times a year, so a week of lag has no practical cost.
- Tests, including the check against NYC's published variance, run on fixed data.
- If NYC changes the dataset shape, the refreshed build fails tests and does not deploy; the last good site stays up.
- Revisit if the snapshot grows past a few MB (delta-encode unchanged phase dates).
