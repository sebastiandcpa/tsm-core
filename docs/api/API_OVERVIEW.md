> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — API Overview

## Manual Production V1 lifecycle — 2026-09-05

- GET `/api/v1/orders/<id>/lifecycle`: `ot.view`; state projections, OT version,
  exact progress, readiness/reason and caller capabilities. `data: null` on
  unsupported schemas (no runtime migration).
- POST `/api/v1/orders/<id>/commands/complete-production`: Admin role AND
  `production.complete`; explicit production termination at 100%.
- POST `/api/v1/orders/<id>/commands/close`: Admin role AND `ot.close`; requires
  production explicitly completed first.

Both POSTs accept `{"expected_version": 1}` (OT version, not PL version), return
`data` includes `replayed`, `version`, `stored_state`, `production_status` and
`ot_status` from the committed transition; a satisfied retry returns `replayed:true` and
does not append duplicate audit. Invalid body 400, missing auth 401, denied 403,
invalid transition/stale version/schema 409. The UI reloads lifecycle after the
committed receipt. Closed/completed execution reads expose false write capabilities.
No Quality, Dispatch, Warehouse or Drive API expansion.

Deployment prerequisite: install the additive RBAC grants from revision
`20260905_0026` via the authorized migration workflow; do not turn on runtime
schema repair as a workaround. No real database migration ran in this mission.

## Additive execution surface — 2026-09-05

These routes supplement the historical inventory below, on existing api_v1_bp:

| Method | Route under `/api/v1` | Contract |
|---|---|---|
| GET | `/production/progress/<id>/execution` | production.view; assignments, sessions, events, incidents, capabilities, PL version; before_event_id cursor |
| GET | `/production/personnel?search=...` | production.personnel.assign; active directory, limit 200 |
| POST | `/production/progress/<id>/commands/<command>` | production.view + command permission; mandatory expected_version; atomic transaction |

Commands: assign, end-assignment, start, pause, resume, close-session,
annul-session, record, complete, adjust, report-incident, review-incident,
resolve-incident. Full argument/permission/transition matrix in
[Domain Model](../architecture/DOMAIN_MODEL.md). Start/pause/resume/record/
complete/adjust additionally require idempotency_key, scoped to exact command,
arguments and authenticated actor. Other writes reject a consumed PL version
rather than duplicating it. Client-supplied actor/role never grants authority.

Example record payload (session must belong to the URL's progress):

```json
{"expected_version": 12, "idempotency_key": "unique-client-request-id", "session_id": 34, "quantity_delta": 2}
```

Success: `{data: execution_snapshot, replayed: boolean}`. Error envelope remains
`{error: {code, message}}`: 401 anonymous, 403 permission, 404 unavailable,
409 schema/version/state/relationship/key conflict; 500 unexpected error with
rollback. New execution requires V5.5 capabilities, never creates/migrates schema.

Auth login and auth-me now serialize the same effective catalog permissions,
including warehouse.movements.create and reports.generate. Scope loading remains
legacy, with explicit Oficina/system-admin policy and history protection.

> Status: CURRENT · Last verified against source: 2026-09-04 — every route
> below was found by direct inspection of `backend/app.py` and all 6
> controller files (62 URL rules total), not copied from an older document.
>
> Architecture-level context (boundaries, conventions, auth mechanisms):
> [`../architecture/API_ARCHITECTURE.md`](../architecture/API_ARCHITECTURE.md).
> Per-module request/response detail: `AUTH_API.md`, `ORDERS_API.md`,
> `PRODUCTION_API.md`, `WAREHOUSE_API.md`, `REPORTS_API.md`, `USERS_API.md`.
> Error envelope: [`ERROR_CONTRACTS.md`](ERROR_CONTRACTS.md).

## `/api/v1/*` — canonical (20 routes, all JSON, CSRF-exempt)

| Method | Path | Permission | File:line |
|---|---|---|---|
| GET | `/api/v1/auth/me` | none (session-based) | `api_v1_controller.py:88` |
| POST | `/api/v1/auth/login` | none | `api_v1_controller.py:306` |
| POST | `/api/v1/auth/logout` | none | `api_v1_controller.py:349` |
| GET | `/api/v1/orders` | `ot.view` | `api_v1_controller.py:117` |
| GET | `/api/v1/orders/<int:order_id>` | `ot.view` | `api_v1_controller.py:157` |
| GET | `/api/v1/production/orders` | `production.view` | `api_v1_controller.py:177` |
| GET | `/api/v1/production/orders/<int:order_id>` | `production.view` | `api_v1_controller.py:219` |
| GET | `/api/v1/production/tracking` | `production.summary.view` | `api_v1_controller.py:269` |
| POST | `/api/v1/production/orders/<int:order_id>/photo-report` | `reports.generate` + rate limit | `api_v1_controller.py:796` |
| GET | `/api/v1/dashboard` | `ot.view` | `api_v1_controller.py:369` |
| GET | `/api/v1/warehouse/orders` | `ot.view` | `api_v1_controller.py:401` |
| GET | `/api/v1/warehouse/orders/<int:order_id>/supplies` | `ot.view` | `api_v1_controller.py:417` |
| GET | `/api/v1/reports/orders` | `reports.view` | `api_v1_controller.py:447` |
| GET | `/api/v1/users` | `users.manage` | `api_v1_controller.py:486` |
| POST | `/api/v1/users` | `users.manage` | `api_v1_controller.py:529` |
| PUT | `/api/v1/users/<int:user_id>` | `users.manage` | `api_v1_controller.py:585` |
| GET | `/api/v1/profile` | authenticated (manual check) | `api_v1_controller.py:655` |
| PUT | `/api/v1/profile` | authenticated (manual check) | `api_v1_controller.py:670` |
| PUT | `/api/v1/profile/password` | authenticated (manual check) | `api_v1_controller.py:708` |

No mutation exists yet for OT lifecycle, Packing List, routes, personnel,
production execution or incidents — see
[`../product/USE_CASE_CATALOG.md`](../product/USE_CASE_CATALOG.md) for
which use cases this blocks.

## Legacy — `gestion_ot_bp` (7 routes) — `gestion_ot_controller.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/catalogo-ot/guardar` | `ot.edit` | Create/edit OT, optimistic locking |
| POST | `/catalogo-ot/eliminar/<int:id>` | `ot.archive` | Archive OT |
| PUT | `/api/produccion/ot/<int:id>/fecha-termino` | `ot.edit` | Update end date |
| GET | `/api/seguimiento/<int:id>` | login only | Full tracking summary |
| POST | `/api/seguimiento/<int:id>/fotos/subir` | `photos.upload` | Upload tracking photo to Drive |
| PUT | `/api/seguimiento/<int:id>/fotos` | `photos.publish` | Publish selected photos |
| GET | `/seguimiento/fotos/<int:photo_id>/imagen` | login only | Stream photo bytes (binary) |

## Legacy — `produccion_bp` (20 routes) — `produccion_controller.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/produccion/personal` | login only | List personnel |
| POST | `/api/produccion/personal` | `production.personnel.assign` | Create personnel |
| GET | `/api/produccion/packing_lists/<int:ot_id>` | login only | List PLs |
| POST | `/api/produccion/packing_lists` | `production.edit` | Create PL |
| PUT | `/api/produccion/packing_lists/<int:pl_id>` | `production.edit` | Rename PL |
| PUT | `/api/produccion/packing_lists/<int:pl_id>/periodo` | `production.edit` | Update real dates |
| POST | `/api/produccion/packing_lists/reordenar` | `production.edit` | Reorder PLs |
| DELETE | `/api/produccion/packing_lists/<int:pl_id>` | `production.edit` | Archive PL |
| GET | `/api/produccion/rutas` | login only | List routes |
| POST | `/api/produccion/importar` | `production.edit` | Bulk import components |
| GET | `/api/produccion/componentes/<int:component_id>/ejecucion` | login only | Per-process execution detail |
| PUT | `/api/produccion/avances/<int:progress_id>/ejecucion-retrospectiva` | `production.edit` | **Retrospective execution — the one live path into `ProductionExecutionService`** |
| GET | `/api/produccion/componentes/<int:pl_id>` | login only | List components (ETag/304) |
| GET | `/api/produccion/ot/<int:ot_id>/avance` | `production.summary.view` | Persisted progress summary |
| POST | `/api/produccion/actualizar_celda` | `production.edit` | Update one component field |
| PUT | `/api/produccion/ot/<int:ot_id>/configuracion-procesos` | `production.process.edit` | Update process weights config |
| GET | `/api/mensajes/<int:ot_id>` | `messages.view` | List bitácora messages |
| POST | `/api/mensajes/enviar` | `messages.write` | Post a message |
| DELETE | `/api/mensajes/eliminar/<int:msg_id>` | `messages.write` | Delete a message |
| GET | `/api/produccion/buscar_codigo/<string:codigo>` | login only | Search components by code |

## Legacy — `mes_bp` (3 routes) — `mes_controller.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/mes/dashboard/resumen` | login only | Fast dashboard summary (superseded by `/api/v1/dashboard`) |
| GET | `/api/mes/dashboard/operacion` | login only | Full dashboard payload (superseded) |
| PUT | `/api/mes/almacen/componentes/<int:component_id>/estado` | `warehouse.movements.create` | **Live — the only real Warehouse mutation, called by React today** |

## Legacy — `documentos_seguimiento_bp` (6 routes) — `documentos_seguimiento_controller.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/seguimiento/<int:ot_id>/documentos` | login only | List published documents |
| GET | `/api/seguimiento/<int:ot_id>/documentos/<category>/candidatos` | `documents.upload` | List Drive candidates |
| POST | `/api/seguimiento/<int:ot_id>/documentos/<category>/subir` | `documents.publish` | Upload document |
| PUT | `/api/seguimiento/<int:ot_id>/documentos/<category>` | `documents.publish` | Select/clear published document |
| GET | `/api/seguimiento/documentos/<int:document_id>/contenido` | login only | Inline PDF preview (binary) |
| GET | `/api/seguimiento/documentos/<int:document_id>/descargar` | login only | Download (binary) |

## Legacy — `reporte_bp` (2 routes) — `reporte_fotografico_controller.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/reporte/api/fotos/<int:ot_id>/conteo` | `reports.generate` | Cached photo count |
| GET | `/reporte/api/fotos/<int:ot_id>` | `reports.generate` | **Live — photo gallery, called by the React report dialog** |

## App-level (no blueprint) — `app.py`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health/live` | none, `@limiter.exempt` | Process liveness only |
| GET | `/health`, `/health/ready` | none, `@limiter.exempt` | Runs `SELECT 1` |
| GET | `/` | none | Serves SPA `index.html` |
| GET | `/<path:path>` | none | SPA fallback, allow-listed client routes only, else 404 |

## Deduplicated permission strings referenced anywhere in `backend/controllers/**`

20 distinct keys are checked somewhere (as a route gate or a UI-capability
flag): `documents.publish`, `documents.upload`, `messages.view`,
`messages.write`, `ot.archive`, `ot.create`*, `ot.edit`, `ot.view`,
`photos.publish`, `photos.upload`, `production.edit`,
`production.personnel.assign`, `production.process.edit`,
`production.summary.view`, `production.view`, `reports.generate`,
`reports.view`, `users.manage`, `warehouse.movements.create`,
`warehouse.view`*.

\* `ot.create` and `warehouse.view` are read via `has_permission(...)` for a
capability flag only — neither gates a route directly.

Full permission catalog (all 44 seeded permissions, including the 24 never
referenced in `backend/controllers/**` at all — mostly FUTURE-domain):
[`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md).
