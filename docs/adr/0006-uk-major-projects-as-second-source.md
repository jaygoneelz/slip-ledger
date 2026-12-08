# ADR-0006: Add the UK Government Major Projects Portfolio as a second public source

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

ADR-0001 rejected the UK major projects data as the main source: one return a year, about 200 projects, and free-text narratives where NYC has a coded reason field. I live in London, though, and the UK data turned out to support a different check that NYC can't: each return has a published end date and the department's own sentence about whether that date changed. Comparing the two flags projects where the narrative says "remained the same" while the date moved by years.

## Decision

Add the GMPP as a second source alongside NYC, reusing the shared ReviewModel (ADR-0002) and the build-time snapshot (ADR-0003). The headline flag is narrow: the end date moved later, and that year's narrative says it did not change **and gives last year's date**. Guards:

1. The end date must be the subject of the claim ("end-date at 25/26-Q4 remained the same at …", "no change in project end-date"). "Remains changed", "remains undetermined" and "remains in the range" don't count.
2. The claim sentence itself must not mention an increase, delay, slip, extension, re-baseline or re-plan. A vaguer claim that gives no date is rejected if any part of the narrative does.
3. Ignore moves under 28 days (31 Dec vs 1 Jan conventions).
4. When last year's return gave a range (Low/Mid/High), only flag a new date beyond the top of that range.
5. If the narrative gives this year's date, or says "unchanged" with no date while last year's narrative already gave this year's date, last year's date column is the likely error. Don't flag it.

A narrative that says "unchanged" with no date at all is marked on the project but left out of the headline count.

## Options Considered

| Option | Effort | False-positive risk | Verdict |
| --- | --- | --- | --- |
| Narrative-vs-date check with guards | Medium | Low; each flag checked by hand | Chosen |
| Show UK slips only, no narrative check | Low | None | Misses the one finding NYC can't give |
| Classify narratives with an LLM | Medium | Unknown and not reproducible | Rejected: a flag must be explainable from the text and two dates |
| UK Infrastructure Pipeline | Medium | n/a | Forward look only, no schedule history |

## Trade-off Analysis

A regular-expression check is blunt, but anyone can read the narrative and the two dates in the details panel and confirm a flag. The guards trade recall for precision: a narrative that says "unchanged" and also mentions a delay elsewhere is not flagged, even if it should be.

## Consequences

- The 2025-26 return compared with 2024-25: 65 of 189 projects have a later end date, and for 12 of them (11 Ministry of Defence, 1 Home Office) the narrative still gives last year's date. I read all 12, and a test pins that exact set. The 2023-24 and 2024-25 returns have none.
- A fact-check that searched every later-dated narrative for last year's date in any format found four cases the first rule skipped (a delay mentioned in another sentence, or a date written as "29 March 2030"). That is why guard 2 now looks at the claim sentence when a date is quoted.
- An independent review of the first version found that 3 of its 11 flags would not survive a reply from the department; guard 5 and the stricter claim pattern came from that.
- The data loader, period picker, shareable links and MCP server now serve two dated sources.
- Two 2025-26 rows (a DEFRA flood programme and DFE children's homes, both new that year) have a blank project id. The fetch script keys them by department and name instead of dropping them; a test checks all 189 rows are kept.
- Before 2025 each department published its own file, so the fetch script reads 42 CSVs and fails rather than writing a partial snapshot.
- The 2025-26 return reports costs in 2024/25 real prices, so the app shows whole-life cost per return but does not compute a cost change.
- From April 2026 the portfolio shrank to about 80 projects; future returns will cover fewer projects.
