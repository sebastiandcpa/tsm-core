# Orders API

> Status: CURRENT · Verified against `frontend/src/features/orders/types.ts`,
> `backend/read_models/order_read_model.py`, `backend/controllers/api_v1_controller.py`

## `GET /api/v1/orders`

Permission: `ot.view`. Query: `page` (default 1), `page_size` (default 25,
max 100), `search` (OT/client/description, max 100 chars), `status` (exact
legacy status match).

```json
{
  "data": [{
    "id": 123, "number": "2026-0124", "client": "EQUANS", "description": "...",
    "status": "En Proceso", "dates": {"start": "2026-08-24", "end": null},
    "progress": {"production": 62.0, "warehouse": 20.0}
  }],
  "meta": {"page": 1, "page_size": 25, "total": 204, "total_pages": 9}
}
```

`progress.production` and `progress.warehouse` are the two distinct
formulas from
[`../product/KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md)
§1 and §4 — never the same number.

## `GET /api/v1/orders/<id>`

Permission: `ot.view`. Returns `OrderListItem` plus:

```json
{
  "site": "Site A",
  "summary": {
    "packing_lists": 2, "fabrication_items": 40, "supply_items": 12,
    "total_weight_kg": 5230.5, "advanced_weight_kg": 3200.1
  },
  "legacy_routes": {
    "orders": "/catalogo-ot", "production": "/produccion/123",
    "tracking": "/api/seguimiento/123", "warehouse": "/almacen"
  }
}
```

`legacy_routes` entries are only present when the current user's permission
set allows that legacy module — a route the caller isn't allowed to open is
simply absent from the object, not present-but-403.

## What this contract does not cover

Create/edit/archive (Gap, see
[`../product/USE_CASE_CATALOG.md`](../product/USE_CASE_CATALOG.md) UC-OT-03),
full Packing List detail, full Production/Warehouse detail — this is a
summary contract only, by design (`API_V1_FOUNDATION.md`, still accurate on
this specific point).

## Errors

Standard envelope, see [`ERROR_CONTRACTS.md`](ERROR_CONTRACTS.md).
`400` malformed pagination, `401`/`403` auth, `404` unknown order id, `422`
invalid search input.
