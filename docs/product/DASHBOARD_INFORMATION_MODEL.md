# TSM Core — Dashboard Information Model

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary source: `frontend/src/features/dashboard/DashboardPage.tsx`,
> `frontend/src/features/dashboard/api.ts`, `backend/controllers/mes_controller.py`
>
> Formulas are defined once in
> [`KPI_AND_PROGRESS_DEFINITIONS.md`](KPI_AND_PROGRESS_DEFINITIONS.md) — this
> document is about **composition and layout**, not formulas. Written because
> Dashboard design is under active iteration and a future agent must not
> re-derive or "improve" KPIs without reading this first.

## Design intent

The Dashboard is a **supervision surface**, not an analytics/marketing
dashboard. Every element must help answer one of: what's happening now, what
needs attention, which OTs can't advance, which are progressing, which are
late, which are not production-ready. It deliberately does **not** use six
identically-weighted KPI cards — hierarchy is asymmetric by design, driven by
what the real data says is actually exceptional today.

## Sections, top to bottom

### 1. Command strip (`.dashboard-command`)

Four cells, unequal width, not a uniform grid:

| Cell | Tone logic | Source |
|---|---|---|
| OT activas (dark, dominant) | Always neutral/dark — the scale-setting number | `summary.active_orders` |
| Sin Packing List | `is-clear` if 0 blocked; `is-blocking` (amber) otherwise | Client-derived from `orders[]` |
| Abastecimiento pendiente | `is-clear` if 0 pending; `is-blocking` otherwise | Client-derived from `supplies[]` |
| Fuera de fecha | `is-clear` if 0; `is-danger` (red) otherwise | `summary.delayed_orders` |

Row-level warning color in the orders table is **conditional**: if every
visible OT is blocked (100% lack a PL), no row gets painted — a
universally-true condition carries no discriminating signal, so the command
strip carries that fact once instead. Row tinting only fires for a genuine
minority exception. This was a deliberate design decision, not an oversight
— see the code comment in `DashboardPage.tsx` next to `blockedAll`.

### 2. Secondary meta-line (`.dashboard-meta-line`)

Smaller type, de-emphasized: avance físico, kg avanzado/pendiente, kg
despachado, pendiente galvanizado. These are real numbers that are
currently uninformative (mostly zero — see KPI doc §5) but will become
meaningful once Packing Lists are imported; kept small rather than removed,
because removing a metric that will matter later is worse than showing it
quietly.

### 3. Producción por OT (main table, dominant surface)

The primary, unrivaled data surface — occupies the majority of the viewport.
Columns: OT (identity + PL-count badge), Cliente/Descripción, Avance físico
(bar+%, or a calm "—" when there's nothing to measure because
`packing_lists === 0`), Kg avanzado/total (or "—"), Estado. Capped at 12 rows
server-side; a "N de M" note appears in the panel header when truncated.

### 4. Rail (secondary, non-dominant)

Three compact panels, in order:

1. **Alertas** — real alerts from the backend (`operations.alerts[]`),
   capped height with internal scroll so a bad day (many alerts) never
   pushes the table below the fold.
2. **Avance por proceso** — aggregated per-process progress (see KPI doc §3).
   Shows an honest one-line empty state ("Ninguna OT activa tiene ruta de
   fabricación cargada todavía") when every OT's `processes[]` is empty —
   this is not a bug, it's what "no imported Packing Lists yet" looks like.
3. **Abastecimiento por OT** — compact supply table, mirrors the same
   OT-level supply rows behind the command strip's "Abastecimiento
   pendiente" number.

**Deliberately removed:** a separate "Avance físico por OT" bar-chart panel
that duplicated the main table's own progress column. Two panels showing the
same per-OT number was flagged as redundant and merged into one.

## Every current KPI, with limitations (cross-reference table)

| KPI | Definition | Limitation |
|---|---|---|
| OT activas | KPI doc §2 | Uncapped count, but the table below it shows ≤12 rows |
| Sin Packing List | KPI doc §2 | Computed only over the ≤12 visible rows, not all active OTs |
| Abastecimiento pendiente (items + OT count) | KPI doc §2 | Same 12-row cap |
| Fuera de fecha | KPI doc §2 | Simple date comparison, no calendar/grace period |
| Avance físico | KPI doc §1, §2 | Reads 0% honestly when no OT has weight yet |
| Kg avanzado / pendiente / despachado | KPI doc §2 | Same |
| Pendiente galvanizado | KPI doc §2 | Same |
| Avance por proceso (per stage) | KPI doc §3 | Derived from the same 12-row `processes[]` array — not a plant-wide aggregate if there are more than 12 active OTs |

## What is NOT on the Dashboard, and why

- No chart/graph of any kind — the design system explicitly bans decorative
  charts (`TSM_CORE_DESIGN_SYSTEM.md` §1: "Prohibido: ... gráficos
  decorativos, métricas inventadas").
- No cost/HH metrics — blocked on Tareo (not implemented).
- No lifecycle-state breakdown (e.g. "3 en Preparación, 2 en Ejecución") —
  the intended lifecycle isn't wired up (see
  [`OT_LIFECYCLE.md`](OT_LIFECYCLE.md)); showing one would either use the
  meaningless free-text `estado` or invent a state machine that doesn't run.

## Extending this page safely

Before adding a new metric: (1) confirm the value is already computed by an
existing service/read model — do not add a new formula; if genuinely new,
add it to `KPI_AND_PROGRESS_DEFINITIONS.md` first with its exact source; (2)
confirm it degrades honestly to "—" or a real zero, never a fabricated
placeholder, when the underlying data is empty; (3) decide its visual weight
based on how exceptional/actionable it is today, not by defaulting to
another equal-sized card.
