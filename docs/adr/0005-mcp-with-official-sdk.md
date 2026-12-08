# ADR-0005: Expose the engine to AI assistants through MCP, using the official SDK

**Status:** Accepted
**Date:** 2026-12-08
**Deciders:** Jay

## Context

Scheduling products are adding AI assistants that answer questions about schedules. An assistant that guesses numbers is worse than none; answers need to come from the tested comparison engine.

## Decision

Add a local MCP server in a separate `mcp/` package with six read-only tools over the existing pure functions. Use `@modelcontextprotocol/sdk` and `zod`. Tools return computed figures with their source and refuse questions the data cannot answer.

## Options Considered

### A. AI chat inside the web page
**Cons:** needs an API key and a backend, which the project rules out.

### B. Hand-written MCP protocol layer
**Pros:** no dependencies. **Cons:** roughly doubles the server code; handshake, version negotiation and error formats are easy to get subtly wrong.

### C. Official SDK in a separate package (chosen)
**Pros:** protocol handled by the reference implementation; web app dependencies and bundle unchanged. **Cons:** two new dependencies in `mcp/`.

## Consequences

- Assistants can answer portfolio and task questions with traceable numbers.
- Tool inputs are validated; file reading is limited to `.json`/`.csv` under 5 MB.
- The server bundles the SDK, so running it needs only Node.
