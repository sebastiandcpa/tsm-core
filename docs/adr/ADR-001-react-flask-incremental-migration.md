# ADR-001 — React + Flask Incremental Migration

**Status:** Superseded by [ADR-002](ADR-002-unified-flask-react-runtime.md)
— the incremental phase this ADR describes is complete; React-only cutover
has since happened. Kept as historical record of the original reasoning.

## Context

TSM Core originally ran entirely on Flask + Jinja templates + vanilla
JavaScript. A full rewrite was judged too risky against a working product
with real production data. The team needed a typed client boundary without
stopping feature work on the existing Jinja app.

## Decision

Introduce `frontend/` as a separate React + TypeScript + Vite workspace,
consuming a new versioned `/api/v1` JSON boundary, migrated one vertical at
a time (Orders first, then Production Execution/Tracking, then Production
OT read-only), while the Jinja app remained authoritative for everything not
yet migrated and for all mutations. Source:
`docs/API_V1_FOUNDATION.md`, `docs/FRONTEND_ARCHITECTURE.md` (both now
superseded documents, marked as such).

## Consequences

- Enabled incremental, reviewable migration instead of a risky rewrite.
- Produced a real period of dual-surface operation (Jinja + React
  simultaneously), which is exactly what created the "two parallel HTTP
  surfaces" technical debt now tracked as Gap P2-02.
- The read-only-first strategy meant mutation parity lagged read parity for
  every migrated module — visible in `docs/PRODUCTION_OT_REACT_PARITY_AUDIT.md`
  (also now superseded).

## Alternatives considered

Full rewrite (rejected as too risky against live production data); staying
on Jinja indefinitely (rejected — no path to a typed client contract).
