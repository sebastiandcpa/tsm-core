# TSM Core — Dashboard Information Model

> Status: CURRENT · Last verified against source: 2026-09-09
> Primary source: `frontend/src/features/dashboard/DashboardPage.tsx`,
> `frontend/src/features/dashboard/api.ts`,
> `backend/read_models/dashboard_read_model.py`

## Purpose

The Dashboard is a current-state production command surface. Its first blocks
show compact KPIs and the active OTs whose production has actually started and
has not been completed, followed by interactive analytics. It answers what
is running now, how far it has advanced, where work is stopped, and which OTs
need attention. Every displayed number traces to persisted OT, route,
component/process, lifecycle, Tareo or tracking records.

## Two time semantics

The endpoint returns both scopes in one response:

- `current`: point-in-time OT, process, client, site and tracking facts. These
  do not disappear when the period changes.
- `period`, `kpis`, `charts`, `orders`: period-bound fabrication and Tareo
  analytics retained for compatibility.
- `temporal.recent_activity`: append-only production events inside the selected
  inclusive date range.

The default UI option is **Estado actual**. It keeps a bounded 14-day request
range for labor, recent completions and recent activity; it never bounds
current-state KPIs, current production, current-state charts or global filter
options.

## Current-state population and filters

`current.orders` contains the complete non-archived OT population. Each row
carries its open/closed truth, production
completion, physical progress, current stage, sites, tracking counts,
period-bound HH and applicable process summaries.

The UI defaults to active OTs and can filter the whole current-state surface
by:

- all / active / in production / production completed;
- client;
- site.

All six KPIs are recalculated from the global-filter population. Contextual
charts, lists and the final table then receive the optional exploration axes
described below. This keeps headline truth stable while a supervisor drills
into a subset. The final table renders at most 100 rows and states that slice
in its header; this presentation cap does not affect KPIs, charts or filters.

## Global filters and exploration filters

Global filters are the visible OT state, client and site selectors. They define
the population used by the six KPIs and all downstream content. Selecting a
client bar updates the visible client selector; there is no hidden client state.
Changing a global filter clears the narrower exploration state.

Exploration is a unified, composable object with three independent axes:

- one process plus its not-started / in-progress / completed state;
- one OT progress range;
- production completed but OT not closed (`pending_close`).

Axes combine by intersection. Each active axis is rendered as a removable,
keyboard-accessible chip, alongside the matching count and one `Limpiar
selección` action. Contextual charts, attention lists, temporal lists and the
summary table use global plus exploration filters; headline KPIs use global
filters only.

## Current production rail

`OTs en producción ahora` follows the compact KPI strip. Its population is the
selected OTs where `active = true`,
`production_started = true` and `production_completed = false`. It renders at
most six compact entries with OT, client, current stage, physical progress,
tracking totals and the existing OT workspace route. If more than six match,
the action applies the safe `En producción` filter so the full population is
available in the final summary without expanding the rail indefinitely.

## KPI strip

| KPI | Definition |
|---|---|
| OTs activas | OTs open and not cancelled in the selected population |
| Avance promedio | Arithmetic mean of the accepted physical-progress result per selected OT |
| En producción | Selected OTs with at least one applicable process started and production not completed |
| Producción completa | Explicit lifecycle completion, production end date, or accepted legacy finished state; this does not imply OT closure |
| Con seguimiento | OTs with at least one published photo or linked document |
| Sin fecha de inicio | Active OTs without `fecha_inicio_fabricacion` |

The previous headline cards for hours, participating workers and delayed OTs
were removed. Labor remains available in a smaller period-bound section.
When at least one completed-production OT remains open, the completion card
shows the pending-close count and becomes an accessible exploration control.

## Production complete versus closed

These are separate facts. Production is complete when the explicit lifecycle
state, persisted `fecha_fin_produccion`, or accepted legacy finished state says
the fabrication work ended. An OT is closed only when its V5 lifecycle is
`CERRADA` (or a compatible legacy closed state). A row can therefore be
production-complete and still be active for administrative close-out. The
`pending_close` KPI counts exactly `production_completed && !closed`.

## Temporal intelligence

**Completadas recientemente** shows at most five OTs from the contextual
population whose real production-completion timestamp falls inside the
selected period. Timestamp priority is the latest `BitacoraOT` lifecycle audit
whose message starts with `PRODUCTION_COMPLETED:`; when that event is absent,
the persisted `OTProduccionMeta.fecha_fin_produccion` date is used. Generic
update timestamps, closure time, photos and Tareo are never substituted.

**Actividad reciente** shows at most eight entries in the UI from the bounded
API feed of append-only `EventoProduccion` facts. Supported event types are
process start, pause, resume, progress, completion, production adjustment and
reported issue. `MIGRATION_SNAPSHOT` is excluded because it is not operator
activity. The endpoint retrieves up to 100 events in one joined query and
returns an explicit `truncated` flag and note when more exist.

No temporal trend chart is included. The persisted stream mixes distinct event
types and the completion sources have different timestamp precision; forcing
them into one trend would imply a single measure that the data does not have.

## Charts and operational table

1. **Estado por proceso** — compact 100% stacked horizontal bars with OT counts
   for not started, in progress and completed. Series can be visually toggled;
   selecting a real segment focuses the contextual lists and OT summary on the
   matching process state.
2. **Distribución global** — one compact interactive donut for 0%, 1–49%,
   50–99% and 100% OT progress. Selecting a segment or its keyboard-accessible
   legend focuses the contextual population. 100% progress never closes an OT
   automatically.
3. **Avance promedio por proceso** — low vertical bars computed from the real
   per-OT process ratios. Hover and focus expose the full process name, average
   and applicable-OT count.
4. **OTs con menor avance** — five lowest-progress OTs initially, each linked
   to its workspace; `Ver más` reveals up to ten on demand.
5. **OTs por cliente** — horizontal top-five distribution with count and share
   tooltips; selecting a row applies the visible global client filter and `Ver
   todos` reveals up to ten on demand.
6. **Seguimiento** — compact OT coverage, published photo/document totals and
   one small progress track.
7. **Mano de obra** — compact stacked HH by OT/process for the selected period;
   an honest small empty state appears when validated Tareo is unavailable.
8. **Resumen de OTs** — the actionable table with OT, client, progress, current
   stage, tracking, period HH and status. It receives the optional local chart
   focus without changing the six global KPIs or the source aggregates.

Both interactive charts use the fully intersected global-plus-exploration
population; when an intersection is empty they show the honest empty state and
the visible chips remain available to remove an axis. Tooltips are available
on pointer hover and keyboard focus. Interactive marks
have explicit accessible names and selection state; non-actionable marks do not
use a pointer cursor. A chart focus is always announced with the matching OT
count and can be removed without resetting the global filters.

## Density and first viewport

The screen is a control surface, not a report. On a desktop first viewport the
header, the global filters, the KPI strip, `OTs en producción ahora` and the
start of the primary analysis are all reachable without scrolling:

- KPI cards are ~98 px tall (~90 px under 640 px, ~103 px under 400 px when the
  label wraps) and never grow into hero cards;
- chart panel bodies are bounded at ~220–250 px;
- `OTs en producción ahora` renders at most six ~82 px entries;
- `Seguimiento` is a small coverage block, not a full-width photo card;
- degraded sections collapse instead of reserving vertical space: with no
  validated Tareo the labor panel shrinks to a single compact line.

Layout steps at 1180 px (KPI columns), 1024 px (single-column analysis, the OT
table scrolls inside its own container) and 640 px / 400 px. The page itself
never scrolls horizontally at any of these widths.

Colours, borders and states come from the shared token layer, so the whole
surface follows the light/dark contract. The only dashboard-local values are
the four `--dashboard-range-*` progress-scale steps declared on
`.dashboard-page`; three of them alias existing tokens and the intermediate
step is a neutral mid-tone chosen to stay legible on both the light and the
dark surface.

## Query and population integrity

The current OT population is exhaustive and has no silent 500-row cap. Related
lifecycle, production metadata, completion audits, tracking counts, physical
progress and period labor are loaded in grouped queries rather than per-OT
queries. The activity stream is intentionally bounded at 100 rows for one
dashboard response and announces truncation explicitly. No schema migration or
synthetic temporal record is required by this revision.

## Process and tracking integrity

Only normalized `avance_elemento_proceso` rows where `aplica = true` enter
process counts and denominators. Manual-route “No aplica” rows are excluded.
Quality release, surface preparation and dispatch remain outside this
manufacturing summary. A custom physical process is shown only when it exists
in the real process catalog and is present in an OT route.

Published photos and documents are currently related to an OT, not to a
production process. Therefore the Dashboard does not invent a “photos by
process” split: it shows real OT-level totals and an explicit data-model note.
When a process relation is persisted in the future, `current.tracking.by_process`
is the extension point.

## Empty and degraded states

- Missing routes produce a composed “Sin ruta de fabricación” state.
- Missing Tareo affects only the labor section, not current-state supervision.
- Missing tracking displays zero real files, never sample marks.
- API failures render an error state and never zero-valued analytics.
- Pre-V5 schemas return a catalog-only current snapshot and explicitly report
  unavailable production/Tareo capabilities.
