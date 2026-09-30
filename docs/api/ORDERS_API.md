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

## Operational scope (`20260928_0073`)

Phase 1 of
[`../product/FLUJO_PROPUESTO_PRODUCCION_SUBOTS_SITES_REVISIONES_ENTREGAS.md`](../product/FLUJO_PROPUESTO_PRODUCCION_SUBOTS_SITES_REVISIONES_ENTREGAS.md).
Every route answers `409 SCHEMA_REQUIRED` until the database reaches
`20260928_0073`. Mutations return the re-read scope (`data`) and lock
OT → scope → structures. Rules live in `backend/services/ot_scope_service.py`.

| Method and path | Permission | Purpose |
|---|---|---|
| `GET /api/v1/orders/<id>/scope` | `ot.view` | Sub-OT (with `estado`), scopes with document vs confirmed quantity, clarifications, structures, legacy PL site text, alerts, `permisos` |
| `POST /api/v1/orders/<id>/scope/items` | `ot.scope.edit` | Prepare a scope (`sub_ot_id?`, `granularidad` `ESTRUCTURAS`/`CANTIDAD`, `unidad`). Always born `BORRADOR` |
| `PATCH /api/v1/orders/<id>/scope/items/<item>` | `ot.scope.edit` | `descripcion`; `unidad` only while `BORRADOR`. Needs `expected_version` |
| `POST /api/v1/orders/<id>/scope/items/<item>/clarifications` | `ot.scope.confirm` | Append-only clarification. With `confirmar: true` also needs `cantidad_confirmada`, `unidad`, `referencia`, `expected_version`; `motivo` always |
| `POST /api/v1/orders/<id>/scope/items/<item>/retire` | `ot.scope.edit` | Retire a scope without active structures (`motivo`, `expected_version`) |
| `POST /api/v1/orders/<id>/scope/items/<item>/structures[?dry_run=1]` | `ot.scope.edit` | Create structures from `{prefijo, inicio, cantidad, digitos}` or `{codigos: [...]}`; `dry_run` only previews |
| `PATCH /api/v1/orders/<id>/structures/<sid>` | `ot.scope.edit` | `codigo`, `codigo_cliente`, `tipo_diseno` (`expected_version`) |
| `POST /api/v1/orders/<id>/structures/site` | `ot.scope.edit` | `{site_id | null, motivo?, estructuras: [{id, version}]}`; all-or-nothing; changing an assigned site needs `motivo` |
| `POST /api/v1/orders/<id>/structures/<sid>/retire` | `ot.scope.edit` | Retire (`motivo`, `expected_version`); the code stays reserved |
| `GET /api/v1/sites?search=&cliente=` | `ot.view` | Active sites |
| `POST /api/v1/sites` | `ot.scope.edit` | `{nombre, codigo?, cliente?, referencia?, permitir_homonimo?}` |

Rejections carry `error.code` and, where useful, `error.details` /
`error.current_version`: `VERSION_CONFLICT`, `SCOPE_EXCEEDED`,
`SCOPE_BELOW_STRUCTURES`, `STRUCTURE_CODE_EXISTS`, `DUPLICATE_STRUCTURE_CODE`,
`REASON_REQUIRED`, `SITE_CODE_EXISTS`, `SITE_HOMONYM`, `ORDER_CLOSED`
(CERRADA/CANCELADA, archived), `ORDER_COMPLETED` (COMPLETADA: no expansion).

Re-confirming the origin document (`documento_origen` in `POST`/`PATCH
/orders`) now keeps Sub-OT identity: rows are matched by the `id` returned in
`origin.sub_ot[]`, then by exact number; a Sub-OT no longer listed is deleted
only if nothing references it, otherwise it becomes `RETIRADA`.

## Structure types and batch progress (`20260928_0074`)

Answers `409 SCHEMA_REQUIRED` until `20260928_0074`. The progress row
(`avance_elemento_proceso`) stays the single total per component and process;
`avance_lote_lineas` only says which part belongs to each structure.

| Method and path | Permission | Purpose |
|---|---|---|
| `POST /api/v1/orders/<id>/scope/types` | `ot.scope.edit` | `{codigo, nombre?}` — Tipo A, Tipo B |
| `PATCH /api/v1/orders/<id>/scope/types/<tid>` | `ot.scope.edit` | `codigo`, `nombre` (`expected_version`) |
| `POST /api/v1/orders/<id>/scope/types/<tid>/template[?dry_run=1]` | `ot.scope.edit` | `{pl_id | null, expected_version}`. Fixes the PL coverage = active structures of every type using it (N); preview lists marks whose quantity does not split by N. `COVERAGE_FROZEN` once structure progress exists |
| `POST /api/v1/orders/<id>/structures/type` | `ot.scope.edit` | `{tipo_id | null, estructuras: [{id, version}]}`; never changes coverage |
| `POST .../scope/items/<item>/structures` | `ot.scope.edit` | now also accepts `tipo_id` |
| `GET /api/v1/orders/<id>/structure-progress` | `production.order.view` | processes, structure × process state (`COMPLETO/PARCIAL/PENDIENTE/NO_APLICA`, done/required), per-process summary (`completas/total/pendientes/sin_asignar`), templates with marks, last 20 batches |
| `POST /api/v1/orders/<id>/structure-progress/batches[?dry_run=1]` | `production.edit` | `{proceso_id, estructura_ids, componente_ids?, observacion?, idempotency_key}`. May mix types |
| `POST /api/v1/orders/<id>/structure-progress/batches/<lote>/annul` | `production.edit` | `{motivo, idempotency_key}` |

Batch rules: per-structure quantity = PL quantity ÷ N (non-divisible marks
are excluded and reported); existing progress without structure is
**attributed** first, only the rest is new progress
(`PRODUCTION_PROGRESS_RECORDED` per row, no session); a row that reaches its
required quantity with no open session becomes `COMPLETADO`
(`PROCESS_COMPLETED`); route precedence is enforced per row and per
structure; any blocked mark rejects the whole batch (`BATCH_BLOCKED`, see
`details.bloqueos`). One batch = one `AVANCE_LOTE_REGISTRADO` audit event.
Annulment writes compensating `PRODUCTION_ADJUSTED` events and negative
ledger lines; it is refused while a later process depends on it
(`ANNUL_BLOCKED`). Manual adjustments cannot go below the attributed total.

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
