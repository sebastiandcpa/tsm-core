# TSM Core — KPI and Progress Definitions

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `backend/services/production_progress.py`,
> `backend/services/warehouse_progress.py`, `backend/controllers/mes_controller.py`
> (`_dashboard_context`, `_dashboard_operations_payload`), `frontend/src/features/dashboard/*`
>
> This is the **metric authority**. Every KPI shown anywhere in the product
> (Dashboard, Orders, Production queue/tracking/OT, Warehouse) traces to
> exactly one of the formulas below. No other document should redefine these.
> **Do not add a new "progress" number anywhere without adding it here first.**

## 1. Physical production progress (Avance físico)

The one and only production-progress formula. Every module that shows
production progress calls into `services/production_progress.py` — there is no
second implementation.

```
ratio_paso        = clamp(cantidad_completada / cantidad_requerida, 0, 1)
avance_componente = Σ(ratio_paso × peso_paso) / Σ(peso_paso_aplicable) × 100
avance_agregado    = Σ(kg_componente × avance_componente) / Σ(kg_componente)
```

- **Inputs:** `avance_elemento_proceso.cantidad_completada` per (component,
  process); the applicable route step's weight (`ruta_version_procesos.peso`
  → falls back to `ruta_procesos.peso` → falls back to
  `procesos_produccion.peso_default`); component weight
  (`componentes_ot.peso_total_kg`).
- **Despacho (`des`) is excluded** from this weighting — it never counts
  toward physical progress (Master Blueprint §5.3 invariant 7).
- **Zero/null behavior:** a component with no valid weight is **excluded from
  the denominator** and surfaced as a visible exception
  (`unweighted_components`) — never assigned an invented weight. If a route
  has zero total applicable weight, progress is reported as 0 with the gap
  shown, never fabricated.
- **Scope:** can be computed per component, per Packing List/site, or per OT
  (same formula, different aggregation level).
- **Where shown:** Dashboard (`kpis.physical_progress`, per-order `progress`
  in the orders table), Orders (`progress.production`), Production queue/
  tracking/OT (progress bars and KPI strips).
- **Known limitation:** some PL/process-level breakdowns in older read paths
  still fall back to a quantity-based (not kg-weighted) calculation for
  components without a normalized weight — the Operating Model flags this as
  an "INCOMPATIBILIDAD ACTUAL" still pending full reconciliation (§10.2).

## 2. Dashboard command-strip metrics

All computed by `backend/controllers/mes_controller.py::_dashboard_context`
(cached `TTL`-based, shared across all viewers) and exposed via
`GET /api/v1/dashboard`.

| Metric | Formula / source | Unit | Zero means |
|---|---|---|---|
| OT activas | `count(OT where estado in {'En Proceso'} and not archivado)` — the *fast* catalog-only count, uncapped | count | No OT currently marked active |
| Sin Packing List | `count(active orders where packing_lists == 0)`, computed **client-side** in `DashboardPage.tsx` from the (≤12-row) orders array the API returns | count | Every visible active OT has ≥1 imported PL |
| Abastecimiento pendiente | `sum(supply.pending)` across the OT-level warehouse supply rows the API returns, plus a distinct OT-count (`supplies.filter(pending>0).length`) | items / OT-count | No pending supply items on the visible OTs |
| Fuera de fecha | `count(active orders where fecha_termino < today)` — fast catalog-only count | count | No active OT is past its planned end date |
| Avance físico (dashboard) | `Σ(kg_componente × avance_componente) / Σ(kg_componente)` over **active orders with weight > 0** — same formula as §1, aggregated dashboard-wide | % | No active OT has any weighted component yet (true today — see §5) |
| Kg avanzado / Kg pendiente | `advanced_weight_kg` (Σ actually-advanced kg) and `total_weight_kg − advanced_weight_kg` (both from the same aggregate query) | kg | No weight advanced yet / nothing pending |
| Kg despachado | `Σ(kg_componente × ratio_despacho)` — weight whose `des` process ratio is complete, tracked **separately** from physical progress since `des` is excluded from the physical formula | kg | No OT has reached the despacho step |
| Pendiente galvanizado | `Σ(kg_componente × max(ratio_liberacion − ratio_galvanizado, 0))` — weight that's been released (`lib`) but not yet through galvanizing (`gal`) | kg | Nothing released-but-ungalvanized |

**Important:** "OT activas" and "Fuera de fecha" are counted against **all**
active orders (fast query, no cap). "Sin Packing List" and the supply
metrics are computed only over the **≤12 orders actually returned** in the
`orders`/`supplies` arrays. If there are more than 12 active orders, the
Dashboard UI shows a "N de M" truncation note precisely so this discrepancy
is visible, not hidden.

## 3. Avance por proceso (Dashboard rail panel)

**Not a new formula.** The Dashboard's "Avance por proceso" panel
client-side-averages the *same* per-OT, per-process progress values already
present in the `operations.processes[]` array the API returns (one entry per
active OT, each listing its route's processes with their individual
progress). For each process code present in
`hab,arm,sol,lim,lib,gal,are,pin,des` order, it averages the progress value
across the OTs whose route includes that process. This answers "which stage
is lagging across the floor," a different question from the per-OT progress
column — deliberately not shown as a separate backend endpoint, to avoid a
second formula.

## 4. Warehouse / supply progress (Avance de abastecimiento)

Computed by `backend/services/warehouse_progress.py`. **Different formula, different meaning from §1 — never label one with the other's name.**

```
progreso_abastecimiento = Σ(cantidad_item × factor_estado) / Σ(cantidad_item)
```

| `estado_suministro` | Factor |
|---|---|
| `Pendiente` | 0% |
| `No comprado` | 0% (exception, not equivalent to "not started") |
| `En compra` | 25% |
| `Comprado` | 50% |
| `En almacén` | 75% |
| `Despachado` | 100% |
| `No requerido` | Excluded from both numerator and denominator |

- **Inputs:** `componentes_ot.estado_suministro`, weighted by quantity
  (`cantidad`), not by kg.
- **Zero/null behavior:** an OT with zero `PERNERIA`/`SUMINISTRO` components
  has no supply progress to show — the UI shows "Sin requerimientos," not 0%.
- **Scope:** per-OT and per-catalog aggregate (Warehouse module's readout
  strip sums the per-OT counters).
- **Known limitation:** this is a **workflow-maturity** percentage, not
  inventory. 100% means "flowed through this simplified state model," not
  "physically in stock." A real Kardex/inventory ledger is FUTURE, not built.

## 5. Why most Dashboard numbers read zero today — this is real data

As of this writing, the real production dataset has active OTs with **no
imported Packing List** (verified live via the API this session: all active
OTs return `packing_lists: 0`, `weight_kg: 0`, `processes: []`,
`supplies: []`). Every formula above correctly evaluates to 0 or an empty
set under those honest inputs — there is no bug to fix and **no reason to
invent placeholder numbers**. A future agent seeing "everything is 0" should
verify against the live `/api/v1/dashboard` response before assuming
anything is broken. This exact scenario is why the Dashboard's command strip
treats "Sin Packing List" as the dominant, loud signal rather than burying it
under six identically-weighted zeroed metrics — see
[DASHBOARD_INFORMATION_MODEL.md](DASHBOARD_INFORMATION_MODEL.md).

## 6. "Ready" / "late" OT — derived, not stored

- **"Ready for production" (lista para producción):** derived client-side as
  `orders.length − blockedOrders` (i.e., has ≥1 Packing List). Not a stored
  flag; not the same as the intended lifecycle's `PREPARACION`-complete gate
  (§ OT_LIFECYCLE.md), which does not exist in current code.
- **"Late" (fuera de fecha):** `fecha_termino < today` for an active order.
  Simple date comparison, no grace period, no business-day calendar.

## 7. What does NOT exist as a KPI (do not invent these)

- Cost/HH-based metrics (cost per kg, cost per hour) — blocked on Tareo,
  which does not exist (see [BUSINESS_GLOSSARY.md](BUSINESS_GLOSSARY.md)).
- Lead time / cycle time per process — the data model has real dates
  (`fecha_inicio`, `fecha_fin` on `avance_elemento_proceso`) but no service
  currently aggregates them into a duration metric product-wide.
- On-time delivery rate, OEE, throughput — none of these are computed
  anywhere in the current backend.
