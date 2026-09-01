# Production OT React Parity Audit

## Decision

**NO-GO for this transition.** The per-OT Production workspace remains the
authoritative Flask/Jinja implementation at `/produccion/<id>`. Execution and
Tracking are already safe read-only React verticals, but migrating the OT
workspace now would either remove working capabilities or create a second
mutation implementation. No partial React route was added.

## Current surface and ownership

| Capability | Current owner | Contract / route | React-ready? |
|---|---|---|---|
| Open Production OT | Flask/Jinja | `GET /produccion/<id>` | No: permission-aware redirect is coupled to the legacy route |
| Scheduled end date | Flask controller | `PUT /api/produccion/ot/<id>/fecha-termino` | No: legacy payload and concurrency response |
| Packing List lifecycle | Flask controller | list/create/update/period/reorder/archive under `/api/produccion/packing_lists` | No versioned DTO set |
| Excel import and replacement | Flask + browser state | `POST /api/produccion/importar` | No: large validation and confirmation workflow |
| Routes and process configuration | Flask services/controllers | `/api/produccion/rutas`, `/api/produccion/ot/<id>/configuracion-procesos` | Partial reads only; mutations are not `/api/v1` |
| Component matrix | Flask + `produccion.js` | `/api/produccion/componentes/<pl_id>`, `/api/produccion/actualizar_celda` | No: row state, optimistic guards and legacy response shapes |
| Element detail and real dates | Flask + `produccion.js` | component execution/read and cell mutation endpoints | No versioned aggregate contract |
| Personnel directory and assignment | Flask + Production V5 services | `/api/produccion/personal` plus execution payloads | Domain service exists, React contract does not |
| Retrospective execution | `ProductionExecutionService` | `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | Service is reusable; React mutation/CSRF/idempotency contract is absent |
| Messages | Flask/Jinja | `/api/mensajes/*` | No `/api/v1` contract |
| Read-only progress | Canonical progress/read models | `/api/v1/production/orders`, `/api/v1/production/tracking` | Yes; already used by React |

## Parity blockers

1. The legacy OT page is a 588-line template backed by a 3,613-line stateful
   client and a broad set of mutation endpoints. The UI coordinates selected
   Packing List, import previews, process columns, pending saves, dialogs and
   optimistic version checks.
2. Most write routes predate `/api/v1`. React must not consume their arbitrary
   internal shapes as its permanent contract or duplicate their validation.
3. Full parity requires read DTOs for the OT aggregate, Packing List revisions,
   component/process rows, route versions, personnel assignments and messages.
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

Before authorizing `/production/orders/:id`, define and test a versioned
Production OT API in this order:

1. read-only OT workspace aggregate and Packing List revision DTOs;
2. component matrix pagination/virtualization and process-column contract;
3. mutation envelope with CSRF, expected version, error codes and idempotency;
4. Packing List/import workflow;
5. component/process editing and personnel assignment;
6. retrospective execution and messages;
7. side-by-side parity tests for editor, viewer and admin;
8. browser acceptance against the same real OT before switching links.

Until all rows in the matrix are covered, React Execution, React Tracking and
React Order Summary continue linking to the legacy OT workspace. This preserves
all current functionality and keeps the HTTP/JSON boundary clean.
