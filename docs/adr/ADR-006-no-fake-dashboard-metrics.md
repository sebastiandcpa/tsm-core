# ADR-006 — No Fake Dashboard Metrics

**Status:** Accepted, enforced by convention (not by automated tooling).
Verified: `CLAUDE.md` sets `FAKE_DATA_CREATED=0`, `FAKE_METRICS_CREATED=0`,
`FAKE_CHARTS_CREATED=0` as explicit tracked invariants; the Design System
bans decorative charts outright.

## Context

A supervision dashboard is only trustworthy if every number traces to real
data. It is easy — and, in demo/prototype contexts, tempting — to fill an
empty-looking dashboard with plausible placeholder numbers or decorative
charts. TSM Core's real dataset frequently has genuinely-zero metrics today
(no Packing List imported yet for most active OTs), which makes the
temptation concrete, not hypothetical.

## Decision

Every value displayed anywhere in the product must trace to a real,
computed formula over real persisted data — documented once, centrally, in
[`../product/KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md).
When the honest answer is zero or empty, the UI shows zero or an empty
state, never an invented placeholder. No decorative/marketing-style charts
are permitted (`docs/design/TSM_CORE_DESIGN_SYSTEM.md` §1: "Prohibido: ...
gráficos decorativos, métricas inventadas").

## Consequences

- Dashboard KPI work this session added *new* visible metrics only by
  surfacing already-computed backend values (`total_weight_kg`, previously
  computed but never returned to the frontend) — never by inventing a
  formula.
- A future agent seeing "everything reads zero" must verify against the
  live API before treating it as a bug — documented explicitly in
  [`KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md)
  §5 to prevent exactly that misreading.
- No automated lint enforces this — it is a documented, repeatedly-stated
  cultural/process rule, not a code-level guard. Violating it would not be
  caught by CI.

## Alternatives considered

Seeding a demo/sandbox dataset with realistic non-zero numbers for
presentation purposes (implicitly rejected — no such seed script or "demo
mode" exists anywhere in the codebase, and `CLAUDE.md`'s "Protected Data"
section explicitly forbids replacing real information with mock data).
