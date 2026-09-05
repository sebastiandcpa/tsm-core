# Warehouse API

> Status: CURRENT · Verified against `frontend/src/features/warehouse/api.ts`
> and `backend/controllers/mes_controller.py`/`api_v1_controller.py`

## `GET /api/v1/warehouse/orders`

Permission: `ot.view`. No query params (returns the full catalog of OTs
with requirements).

```json
{ "data": [{
  "ot_id": 1, "ot": "2026-0124", "cliente": "EQUANS", "description": "...",
  "start": "2026-08-24", "end": null, "ot_state": "En Proceso",
  "requirements": 12, "pending": 4, "in_purchase": 2, "purchased": 1,
  "not_purchased": 0, "available": 5, "dispatched": 0, "in_progress": 3,
  "eligible_quantity": 120, "advanced_quantity": 60,
  "progress": 41.7,
  "packing_lists": 2,
  "production_progress": 18.3,
  "warehouse_state": "En proceso"
}]}
```

**`progress` is warehouse workflow-maturity; `production_progress` is
physical progress — two different formulas, both real, never interchange
their labels.** See
[`../product/KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md).

## `GET /api/v1/warehouse/orders/<id>/supplies`

Permission: `ot.view`.

```json
{ "data": { "supplies": [{
    "id": 1, "ot_id": 1, "ot": "2026-0124", "cliente": "EQUANS",
    "pl_id": 3, "pl": "PL-1", "site": "Site A", "code": "PER-001",
    "category": "PERNERIA", "subcategory": "Tornillo", "description": "...",
    "quantity": 100, "unit": "UND", "weight_kg": 12.4, "state": "En compra",
    "pl_version": 4
  }],
  "kpis": { "requirements": 12, "pending": 4, "in_purchase": 2, "purchased": 1,
    "not_purchased": 0, "available": 5, "dispatched": 0, "in_progress": 3,
    "eligible_quantity": 120, "advanced_quantity": 60, "progress": 41.7 }
}}
```

`pl_version` **must** be sent back as `expected_version` on the next write —
it is not the same as any client-side revision counter.

## `PUT /api/mes/almacen/componentes/<id>/estado` — the one real mutation

Legacy-prefixed, still live, called by the current React app.
Permission: `login_required` + `warehouse.movements.create` (hidden control,
not just disabled, when the caller lacks it).

Request:
```json
{ "estado": "En almacén", "expected_version": 4 }
```

`estado` must be one of: `Pendiente`, `No requerido`, `No comprado`,
`En compra`, `Comprado`, `En almacén`, `Despachado` (verified against the
frontend's `SUPPLY_STATES` constant, which is comment-annotated as mirroring
the backend's allow-list — `controllers/mes_controller.SUPPLY_STATES`).

Response (success):
```json
{ "success": true, "estado": "En almacén", "packing_list_version": 5, "kpis": { "...": "recomputed WarehouseKPIs" } }
```

Response (concurrency conflict): `409` — another user updated this OT's
Packing List since `expected_version` was read; the client must re-fetch
before retrying. This was a real shipped bug (Gap P0-05, sending a hardcoded
`expected_version: 1`, now fixed) — do not regress it.

Side effects (server-side, same transaction): writes a `MovimientoAlmacen`
audit row (previous/new state, actor, timestamp) and a bitácora entry.
