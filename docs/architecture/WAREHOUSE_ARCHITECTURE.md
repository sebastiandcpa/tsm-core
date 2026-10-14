> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Warehouse Architecture

## Límites aclarados — 2026-09-05

Almacén trabaja sobre el alcance suministrado por Oficina/Responsable MES,
no carga el Packing List. La matriz actual registra ESTADO DECLARADO de líneas
gestionables y su movimiento auditable, no una contabilidad de existencias.

| Concepto | Qué significa | Persistencia actual |
|---|---|---|
| Requerimiento | Qué cantidad/unidad necesita el alcance de una OT | Componente y cantidad; no agregado formal de requerimiento |
| Disponibilidad | Qué se declara listo en almacén | `estado_suministro`; no demuestra saldo físico |
| Reserva | Cantidad apartada para esa OT | Inexistente; no inferirla de disponibilidad |
| Entrega | Transferencia concreta con receptor/fecha/cantidad | Inexistente como hecho separado; estado Despachado no la sustituye |
| Consumo | Material realmente usado por fabricación | Inexistente; no derivarlo del porcentaje productivo |

Se conservan PERNERIA y visibilidad histórica actual. SUMINISTRO necesita
decisión explícita, no backfill masivo. Compensación de entrega, reparto por
tramo y bloqueo de producción siguen TBD-05/07/08/19. No se añadieron stock,
compras ERP, reservas, consumo, tablas ni gates. La navegación permanece en
`/warehouse/orders/:id`; su barra superior se refresca tras cambiar estado.

> Status: CURRENT · Last verified: 2026-09-04
> Primary sources: `backend/services/warehouse_progress.py`,
> `backend/controllers/mes_controller.py`, `backend/models/produccion.py`
> (`ComponenteOT.estado_suministro`, `MovimientoAlmacen`)

## Model: a field and an audit trail, not an aggregate

Warehouse has **no dedicated table** of its own. What exists:

- `componentes_ot.estado_suministro` — one state string per `PERNERIA`/
  `SUMINISTRO` component: `Pendiente`, `No requerido`, `No comprado`,
  `En compra`, `Comprado`, `En almacén`, `Despachado`.
- `movimientos_almacen` — an append-oriented (not DB-enforced append-only,
  unlike `eventos_produccion`) history row per state change: previous state,
  new state, actor, timestamp, linked component/OT/PL.

This is intentional simplicity, not an oversight — Operating Model §13
explicitly frames Warehouse as OPTIONAL and independent of the CORE, and
warns against presenting this state model as inventory.

## Progress calculation — `services/warehouse_progress.py`

See [`../product/KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md)
§4 for the exact formula and percentage table — not repeated here (that
document is the metric authority).

**The one rule worth restating at the architecture level:** warehouse
progress and physical production progress are computed by two entirely
separate services (`warehouse_progress.py` vs `production_progress.py`),
over different source columns, with different units (quantity-weighted vs.
kg-weighted). No code path derives one from the other. Conflating them in
a UI label was a real, shipped bug (Gap P0-03, now fixed) — any future
Warehouse UI work should re-read that gap entry before touching labels.

## Relation to OT / Packing List

A component becomes Warehouse-visible only if its `categoria` is
`PERNERIA` (currently) — `SUMINISTRO` is recognized at import time but
excluded from the Warehouse read model (see
[TBD-07](../product/PRODUCT_DECISIONS_TBD.md)). There is no separate
Warehouse "site" or grouping concept beyond what the Packing List already
provides.

## API

| Route | Purpose | Auth |
|---|---|---|
| `GET /api/v1/warehouse/orders` | Catalog of OTs with requirements | `ot.view` |
| `GET /api/v1/warehouse/orders/<id>/supplies` | Supply rows + KPIs for one OT | `ot.view` |
| `PUT /api/mes/almacen/componentes/<id>/estado` | **The one real mutation** — change a component's state | `login_required` + `warehouse.movements.create` |

The mutation route is legacy-prefixed but fully live, actively called by
`frontend/src/features/warehouse/api.ts`, and optimistic-concurrency
protected (`expected_version` checked against `packing_lists.version`,
409 on mismatch). See [`../api/WAREHOUSE_API.md`](../api/WAREHOUSE_API.md)
for the exact request/response shapes.

## Permissions

`ot.view` (read), `warehouse.movements.create` (the one mutation). Also
present in the catalog but **enforced nowhere**: `warehouse.view` (read via
`has_permission` for a UI capability flag only), `warehouse.kardex.view`,
`warehouse.adjust` (FUTURE-domain, no Kardex table exists to view or adjust).

## Known gaps

- **No formal Requirement entity** (header + items + partial delivery) —
  `PLANNED V5.7`, blocked on [TBD-05](../product/PRODUCT_DECISIONS_TBD.md).
- **No material-blocks-production linkage** — Production progress can be
  recorded (in the intended model) regardless of Warehouse state; whether it
  *should* gate certain steps is [TBD-08](../product/PRODUCT_DECISIONS_TBD.md).
- **`SUMINISTRO` exclusion** is a deliberate non-decision, not a bug — see
  TBD-07.
- **No inventory/stock quantity anywhere** — `MovimientoAlmacen` records a
  state transition, not a quantity movement in/out of a location.

## Flow diagram

[`../diagrams/warehouse-flow.md`](../diagrams/warehouse-flow.md) shows the
real current flow (PL confirmed → components classified → state changes →
read model → UI) — no procurement-system integration exists or is diagrammed.
