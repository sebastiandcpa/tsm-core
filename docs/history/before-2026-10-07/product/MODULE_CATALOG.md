> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Module Catalog

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `frontend/src/features/*`, `frontend/src/app/router/AppRoutes.tsx`,
> `backend/controllers/api_v1_controller.py`, `backend/utils/rbac_catalog.py`
>
> One entry per real, routed React module. For business-rule detail see
> [`BUSINESS_RULES.md`](../../../product/BUSINESS_RULES.md); for API detail see
> [`../api/API_OVERVIEW.md`](../../../api/API_OVERVIEW.md).

## Authentication

- **Purpose:** sign in/out; establish the session the rest of the SPA relies on.
- **Primary user:** everyone.
- **Route:** `/login` (public). Unauthenticated visits to any other route
  redirect here client-side.
- **Inputs:** username, password.
- **Outputs:** Flask-Login session cookie.
- **API:** `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`,
  `GET /api/v1/auth/me` (all unauthenticated-callable by design).
- **Permissions:** none required to reach the form; the account itself must
  be `activo`.
- **Maturity:** CURRENT, complete for its scope.
- **Known limitations:** no password-reset flow, no MFA, no rate-limit
  specific to login beyond the global limiter config (verify in
  [`../architecture/SECURITY_AND_RBAC.md`](../../../architecture/SECURITY_AND_RBAC.md)).

## Dashboard

- **Purpose:** one-screen operational supervision — what needs attention now.
- **Primary user:** Supervisor, Gerencia, anyone with `ot.view`.
- **Route:** `/dashboard` (default landing route).
- **Inputs:** none from the user beyond an implicit 15-second auto-refresh.
- **Outputs:** command strip (OT activas / Sin Packing List / Abastecimiento
  pendiente / Fuera de fecha), a secondary metric line (avance físico, kg
  avanzado/pendiente, kg despachado, pendiente galvanizado), a "Producción por
  OT" table, an alerts panel, an "Avance por proceso" panel, and a compact
  Warehouse supplies panel.
- **Data sources:** `GET /api/v1/dashboard` — a single cached read model
  aggregating `catalogo_ot`, `componentes_ot`, `avance_elemento_proceso` (via
  `production_progress.py`) and warehouse supply state.
- **Key actions:** links out to Orders, a specific OT workspace, and
  Warehouse. No mutation.
- **Dependencies:** the production-progress and warehouse-progress services
  (shared with every other module — one formula, per Master Blueprint §5.4).
- **Permissions:** `ot.view`.
- **Maturity:** CURRENT, actively developed this session (KPI set expanded
  with real, previously-unexposed backend fields — see
  [`DASHBOARD_INFORMATION_MODEL.md`](../../../product/DASHBOARD_INFORMATION_MODEL.md)).
- **Known limitations:** capped to the 12 most recent active OTs per list
  (API contract); no drill-down beyond linking out; every metric can
  legitimately read zero when no OT has an imported Packing List yet — this
  is real data, not a bug (documented explicitly in the KPI doc so a future
  agent doesn't "fix" it by inventing numbers).

## Orders (Órdenes)

- **Purpose:** find, understand and enter a Work Order.
- **Primary user:** everyone with `ot.view`.
- **Routes:** `/orders` (catalog), `/orders/:id` (summary).
- **Inputs:** search text, status tab filter, pagination.
- **Outputs:** paginated OT table with per-state counts, and a read-only
  order summary page.
- **Data sources:** `GET /api/v1/orders`, `GET /api/v1/orders/<id>`.
- **Key actions:** open an order; no create/edit/archive in the SPA (those
  mutations exist only via the legacy `POST /catalogo-ot/guardar` and
  `POST /catalogo-ot/eliminar/<id>` routes, not called by React).
- **Permissions:** `ot.view`.
- **Maturity:** CURRENT for read; mutation is a real gap (see
  [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)).
- **Known limitations:** no create/edit/archive UI at all today.

## Production — Ejecución (Execution queue)

- **Purpose:** the fabrication work queue — what's available to work, with
  progress, readiness and weight.
- **Primary user:** Supervisor de Producción.
- **Route:** `/production`.
- **Inputs:** search, status filter, pagination.
- **Outputs:** a dense queue table (OT/client, description, preparation
  counts, route process chips with mini progress bars, physical progress,
  kg, due date, status).
- **Data sources:** `GET /api/v1/production/orders`.
- **Key actions:** open an OT's workspace. No mutation.
- **Permissions:** `production.view`.
- **Maturity:** CURRENT for read.
- **Known limitations:** entirely read-only; this is the module most
  affected by Gap P0-01 (no execution surface for the operator).

## Production — Seguimiento (Tracking)

- **Purpose:** cross-OT supervisor monitoring — attention/exception view
  across all active orders.
- **Primary user:** Supervisor de Producción, Gerencia.
- **Route:** `/production/tracking`.
- **Inputs:** search, an "attention" filter (`all` / `attention` / `delayed`
  / `unprepared`).
- **Outputs:** active-order list, aggregate process-progress panel, real
  alerts panel.
- **Data sources:** `GET /api/v1/production/tracking`.
- **Permissions:** `production.summary.view`.
- **Maturity:** CURRENT for read.

## Production OT (per-order workspace)

- **Purpose:** the master workspace for one OT — identity, route, KPI strip,
  Packing List rail, component/process matrix.
- **Primary user:** Supervisor de Producción.
- **Route:** `/production/orders/:id`.
- **Inputs:** optional `packing_list_id` selector.
- **Outputs:** OT identity strip, route stepper, KPI strip (lot progress,
  planned/advanced weight, ABA/compras), Packing List rail, dynamic
  process-column matrix (real components, real per-process progress).
- **Data sources:** `GET /api/v1/production/orders/<id>`.
- **Key actions:** select a different Packing List; open the photo report
  dialog (permission-gated). No cell edits, no import, no route
  configuration, no personnel assignment — all read-only.
- **Permissions:** `production.view`; `reports.generate` additionally gates
  the photo-report entry point.
- **Maturity:** CURRENT for read (PASS on `PRODUCTION_OT_READ_PARITY`,
  `MATRIX_PARITY`, `ROUTE_PARITY` per the (superseded but still evidentially
  useful) `docs/PRODUCTION_OT_REACT_PARITY_AUDIT.md`); every mutation
  capability is BLOCKED — no versioned contract exists.
- **Known limitations:** the single biggest surface gap in the product. See
  [`../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](../../../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).

## Warehouse (Almacén)

- **Purpose:** track and update the readiness of purchased/supplied
  components (`PERNERIA`) per OT.
- **Primary user:** Responsable de Almacén.
- **Route:** `/warehouse`.
- **Inputs:** OT selector (dropdown), search, state tabs, per-item state
  `<select>` (when permitted).
- **Outputs:** catalog-level readout (OTs with requirements / pending / en
  gestión / disponibles / no comprados), then a drill-down per-OT supply
  table with a real inline state-change control.
- **Data sources:** `GET /api/v1/warehouse/orders`,
  `GET /api/v1/warehouse/orders/<id>/supplies`.
- **Key actions:** **the only fully wired, real mutation in the current
  SPA outside Users/Profile** — `PUT /api/mes/almacen/componentes/<id>/estado`
  (a legacy-prefixed but live and actively used endpoint), with
  optimistic-concurrency `expected_version`.
- **Permissions:** `ot.view` for reads; `warehouse.movements.create` gates
  the state-change control (hidden, not just disabled, for users without it).
- **Maturity:** CURRENT, including the one real write path.
- **Known limitations:** "avance de abastecimiento" is a workflow-maturity
  score, not inventory — see
  [`../architecture/WAREHOUSE_ARCHITECTURE.md`](../../../architecture/WAREHOUSE_ARCHITECTURE.md).
  No formal Requirement/delivery entity (V5.7, not built).

## Reports (Reportes)

- **Purpose:** generate and consult OT-level reports.
- **Primary user:** anyone with `reports.view`; generation needs `reports.generate`.
- **Route:** `/reports`.
- **Inputs:** search; per-row "Fotográfico" action button.
- **Outputs:** a capability grid (1 available, 4 explicitly "Próximamente" —
  never presented as functional), an OT table, and a photo-report dialog
  (photo selection grouped by process, 20-image cap, opens the generated
  HTML in a new tab).
- **Data sources:** `GET /api/v1/reports/orders`,
  `POST /api/v1/production/orders/<id>/photo-report`,
  `GET /reporte/api/fotos/<id>` (legacy-prefixed but live, used by the dialog).
- **Permissions:** `reports.view`, `reports.generate`.
- **Maturity:** CURRENT for the photographic report; the other four report
  types are UI placeholders, honestly labeled.
- **Known limitations:** requires Google Drive configured; if not, the API
  returns 503 and the dialog surfaces that.

## Profile (Perfil)

- **Purpose:** self-service account data and password change.
- **Primary user:** any authenticated user.
- **Route:** `/profile`.
- **Data sources:** `GET/PUT /api/v1/profile`, `PUT /api/v1/profile/password`.
- **Key actions:** real mutation — update own name/username, change own
  password (current-password verification, new/confirm match check).
- **Permissions:** authenticated session only (no RBAC permission gate — any
  logged-in user can edit their own profile).
- **Maturity:** CURRENT, complete.

## User / Access Management (Gestión de accesos)

- **Purpose:** administer user accounts and role assignment.
- **Primary user:** `administrador_sistema`.
- **Route:** `/settings`.
- **Data sources:** `GET/POST /api/v1/users`, `PUT /api/v1/users/<id>`.
- **Key actions:** real mutation — create user, edit user (name, username,
  active flag, roles), with server-side guards against an admin deactivating
  or de-roling their own account.
- **Permissions:** `users.manage`.
- **Maturity:** CURRENT, complete for the scope shown (no role/permission
  catalog editor — roles are assigned from the fixed catalog, not created
  here).

## Not modules (explicitly out of this list)

Planeamiento, Calidad, Logística and Comercial have RBAC permissions defined
and are named in the Operating Model, but have **no route, no page, and no
API** in the current frontend — they are not "hidden" placeholders, they
simply do not exist as UI today. Do not add them to this catalog until a real
route exists.
