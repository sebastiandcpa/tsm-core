# Production OT React Parity Audit

> **SUPERSEDED — historical record only.** Written when a legacy Jinja OT
> editor at `/produccion/<id>` still existed alongside the new React read view.
> That Jinja workspace no longer exists (`backend/templates/` was removed in
> the React-only cutover); `/production/orders/:id` is now the only OT
> workspace UI. The underlying legacy JSON mutation endpoints this audit lists
> (`/api/produccion/...`) are still registered in the backend (verified
> `backend/controllers/produccion_controller.py`), but nothing in the current
> frontend calls them — see gap P0-01/P1-01..04 in
> [`docs/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](architecture/TSM_CORE_IMPLEMENTATION_GAPS.md).
> This audit's parity-gate table is still useful evidence of exactly which
> capabilities have no current UI at all. Current architecture doc:
> [`docs/architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).

## Decision

**NO-GO for final cutover; read parity is now PARTIAL.** The per-OT Production
workspace remains authoritative at `/produccion/<id>`. A deliberately labelled
React consultation route now exists at `/production/orders/:id`; it reads the
real OT, Packing Lists, routes, canonical progress and dynamic component/process
matrix from `GET /api/v1/production/orders/<id>`. It does not replace the legacy
link because write parity is not complete.

## Current surface and ownership

| Capability | Current owner | Contract / route | React-ready? |
|---|---|---|---|
| Open Production OT | React read view + Flask editor | `GET /api/v1/production/orders/<id>` / `GET /produccion/<id>` | Partial: real aggregate read, legacy mutations |
| Scheduled end date | Flask controller | `PUT /api/produccion/ot/<id>/fecha-termino` | No: legacy payload and concurrency response |
| Packing List lifecycle | Flask controller | list/create/update/period/reorder/archive under `/api/produccion/packing_lists` | No versioned DTO set |
| Excel import and replacement | Flask + browser state | `POST /api/produccion/importar` | No: large validation and confirmation workflow |
| Routes and process configuration | Flask services/controllers | `/api/produccion/rutas`, `/api/produccion/ot/<id>/configuracion-procesos` | Partial reads only; mutations are not `/api/v1` |
| Component matrix | React read view + Flask editor | versioned aggregate read / `/api/produccion/actualizar_celda` | Read parity: dynamic real process columns; mutations remain legacy |
| Element detail and real dates | Flask + `produccion.js` | component execution/read and cell mutation endpoints | No versioned aggregate contract |
| Personnel directory and assignment | Flask + Production V5 services | `/api/produccion/personal` plus execution payloads | Domain service exists, React contract does not |
| Retrospective execution | `ProductionExecutionService` | `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | Service is reusable; React mutation/CSRF/idempotency contract is absent |
| Messages | Flask/Jinja | `/api/mensajes/*` | No `/api/v1` contract |
| Read-only progress | Canonical progress/read models | `/api/v1/production/orders`, `/api/v1/production/tracking` | Yes; reused by the OT aggregate |

## Implemented read slice

- Explicit presentation DTO; no ORM serialization or legacy JSON exposure.
- Real OT header, planned dates, selected site and canonical kg-weighted progress.
- Packing List selector validated against the requested OT.
- Route and process columns derived from normalized progress/route data, with
  the existing per-OT process configuration used only as the V4 fallback.
- Fabrication-only matrix. Supply rows continue to belong to Warehouse.
- Real `null`/empty states; no invented route, dates, personnel or metrics.
- Explicit links back to Tracking, Reports (permission gated) and the complete
  legacy editor.
- Responsive shell and an internal matrix scroll container.

## Parity blockers

1. The legacy OT page is a 588-line template backed by a 3,613-line stateful
   client and a broad set of mutation endpoints. The UI coordinates selected
   Packing List, import previews, process columns, pending saves, dialogs and
   optimistic version checks.
2. Most write routes predate `/api/v1`. React must not consume their arbitrary
   internal shapes as its permanent contract or duplicate their validation.
3. The aggregate, selected Packing List, component/process rows and routes now
   have a stable read DTO. Packing List revision history, personnel assignments
   and messages still need versioned contracts.
4. Full parity also requires explicit mutation contracts for PL lifecycle,
   import, cell edits, process configuration, real dates, personnel and
   retrospective execution, including CSRF, permission, conflict and
   idempotency behavior.
5. The current route intentionally redirects users without `production.edit`
   to Seguimiento. A React replacement must preserve that authorization and
   navigation behavior rather than only hide controls.
6. Warehouse is still blocked by V5.7/V5.8; the OT workspace must not embed an
   unstable Warehouse replacement during this transition.

## Required next vertical

Before authorizing final cutover of `/production/orders/:id`, complete the
versioned Production OT API in this order:

1. Packing List revision DTOs and safe pagination/virtualization for large OTs;
2. mutation envelope with CSRF, expected version, error codes and idempotency;
4. Packing List/import workflow;
5. component/process editing and personnel assignment;
6. retrospective execution and messages;
7. side-by-side parity tests for editor, viewer and admin;
8. browser acceptance against the same real OT before switching links.

React Execution exposes the new route only as **Vista React de consulta** and
retains **Abrir producción** as the authoritative legacy action. No normal-link
cutover or Jinja deletion occurs until the remaining parity gate is green.

## Parity gate

| Gate | Result |
|---|---|
| PRODUCTION_OT_READ_PARITY | PASS |
| PACKING_LIST_PARITY | PARTIAL — selection/read only |
| ROUTE_PARITY | PASS — actual route/configuration data |
| MATRIX_PARITY | PASS — read-only matrix |
| MATRIX_MUTATION_PARITY | BLOCKED — versioned mutation contract absent |
| PERSONNEL_PARITY | BLOCKED — versioned contract absent |
| RETROSPECTIVE_EXECUTION_PARITY | BLOCKED — React mutation contract absent |
| MESSAGING_ACCESS_PARITY | PARTIAL — legacy workspace fallback |
| REPORT_ACCESS_PARITY | PASS — permission-aware legacy fallback |
| PERMISSION_PARITY | PASS for read; legacy retains edit authorization |
| RESPONSIVE_PARITY | Pending browser acceptance |
| PRODUCTION_OT_CUTOVER | NO_GO |
