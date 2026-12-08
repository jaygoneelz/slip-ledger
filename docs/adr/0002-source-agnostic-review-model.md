# ADR-0002: Render a source-agnostic ReviewModel through per-source adapters

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

Two comparisons now feed one UI: an NYC report-to-report portfolio comparison and a task-level schedule diff with critical path. They share no domain logic. Groups, change types, detail rows and Gantt bars all differ.

## Decision

Each source has an adapter (`nycReviewModel`, `taskReviewModel`) that returns the same `ReviewModel`: figures, summary, groups, items with bars, detail rows, notes, links or history. Components render only the model.

## Options Considered

### A. Branch in components on the source
**Pros:** quickest first step. **Cons:** every component grows `if (source === …)` branches; a third source touches every file.

### B. Generic model + adapters (chosen)
**Pros:** components stay simple and source-blind; adapters are pure and unit-tested; a new source is one adapter. **Cons:** adapters carry presentation choices (chip wording, row labels); the model has a few optional fields only one source uses (`links`, `history`).

## Consequences

- Easier: adding a source, testing presentation logic without a DOM.
- Harder: a feature unique to one source needs a model field the other ignores.
- Revisit if optional fields multiply; that would signal the sources have diverged enough for separate views.
