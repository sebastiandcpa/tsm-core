# TSM Core — Backend Architecture

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `backend/controllers/*.py`, `backend/services/*.py`,
> `backend/read_models/*.py`, `backend/models/*.py`, `backend/utils/*.py`
>
> Layer responsibilities are stated as **intent**; each also lists where the
> current code deviates. Deviations are reported, not silently fixed here —
> per `CLAUDE.md` scope discipline.

## Directory map (verified real contents)

```
backend/
  app.py                    Flask app factory, blueprint registration, SPA routing, health checks
  db_config.py               SQLAlchemy() singleton only — no engine config here
  extensions.py
  controllers/                6 files — HTTP layer (see below)
  models/                      4 files — ORM/persistence (see DATA_MODEL.md)
  services/                    6 files — domain/application logic
  read_models/                 3 files — query-only projections
  utils/                       6 files — cross-cutting (auth, RBAC catalog, schema capability probes)
  migrations/                  25 linear Alembic revisions, head 20260830_0025
  scripts/                     one-off/admin scripts (bootstrap admin, V4 rebuild SQL, compatibility checks)
  tests/                       22 test files, 153 tests collected (see TESTING.md)
  static/                      backend-owned static assets (logo, sprite icons)
```

## Layer responsibilities (intent vs. reality)

### Controllers — HTTP/auth/validation

**Intent:** parse the request, enforce auth/permission, call exactly one
service or read model, choose an HTTP status code. No business rule
evaluation.

**Reality:**
- `api_v1_controller.py` (813 lines) mostly holds to this — its route
  bodies are short and delegate outward.
- `produccion_controller.py` (2,647+ lines, the largest controller by far)
  **does not** hold to this — Excel import parsing, cell-update validation,
  process-sequence adjustment and message handling all live directly in the
  controller, not in a service. This is Gap P2-01, explicitly not
  refactored as part of this documentation pass (scope discipline — a
  business-logic move is a code change, not a doc change).
- `mes_controller.py` mixes controller responsibilities with dashboard
  aggregation logic (`_dashboard_context`, `_build_dashboard_operations_payload`)
  that arguably belongs in a read model — it is one of the few places a
  `/api/v1` route (`GET /api/v1/dashboard`) delegates into a *legacy*
  controller module's internals rather than a dedicated read model.

| Controller file | Blueprint | Routes | Notes |
|---|---|---|---|
| `api_v1_controller.py` | `api_v1_bp`, prefix `/api/v1`, CSRF-exempt | 20 | Canonical surface |
| `gestion_ot_controller.py` | `gestion_ot_bp` | 7 | OT edit/archive, seguimiento (tracking) reads, photo upload/publish |
| `produccion_controller.py` | `produccion_bp` | 20 | Legacy production mutation surface — the largest controller |
| `mes_controller.py` | `mes_bp` | 3 | Legacy dashboard aggregation + the one live warehouse mutation |
| `documentos_seguimiento_controller.py` | `documentos_seguimiento_bp` | 6 | Document (planos/otros) management via Drive |
| `reporte_fotografico_controller.py` | `reporte_bp` | 2 | Photo gallery listing for the report dialog |

### Services — business command/orchestration

**Intent:** own state transitions, validation, and event emission for one
bounded capability.

**Reality — real files, real logic, mostly unwired to any HTTP route:**

| Service | Owns | Wired to a route? |
|---|---|---|
| `production_execution_service.py` | open/pause/resume/record_progress/complete_process/adjust_progress/close-annul session, assign/finish_assignment, retrospective capture | **1 of ~12 methods** — only `capture_retrospective_execution`, via the legacy `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva`. The rest (the entire live-execution command set) has zero HTTP exposure. |
| `production_route_service.py` | create_draft/create_next_version/add_step/update_step/publish for Route Versions | No route at all. |
| `production_progress.py` | The one canonical kg-weighted progress formula | Called by every read model — this is the most-adopted service in the codebase. |
| `production_metrics.py` | `PROCESS_DEFINITIONS` (canonical process catalog/order/weights/colors) | Imported by controllers and read models needing process identity. |
| `production_backfill.py` | V5.6 backfill logic (historical data reconciliation, one-time) | Script/migration-support code, not a request-time service. |
| `warehouse_progress.py` | The one canonical supply-progress formula | Called by `mes_controller.py` and the dashboard aggregation. |
| `photo_report_builder.py` | Builds the print-ready HTML for the photo report | Called by `POST /api/v1/production/orders/<id>/photo-report`. |

**No `ProductionIncidentService` file exists** despite being referenced in
`IMPLEMENTATION_GAPS.md` — verify against current `backend/services/`
listing before relying on that gap entry; if this changed, note it in
[`PRODUCTION_EXECUTION_ARCHITECTURE.md`](PRODUCTION_EXECUTION_ARCHITECTURE.md)
rather than here.

### Read models — query/projection only

**Intent:** assemble a presentation-shaped DTO from one or more tables/
services, with zero write capability.

**Reality:** holds. All three files are pure query code:

| Read model | Backs |
|---|---|
| `order_read_model.py` | `GET /api/v1/orders`, `GET /api/v1/orders/<id>` |
| `production_read_model.py` | `GET /api/v1/production/orders`, `GET /api/v1/production/tracking` |
| `production_order_read_model.py` | `GET /api/v1/production/orders/<id>` |

Dashboard and Warehouse have **no dedicated read-model file** — their
aggregation lives inline in `mes_controller.py` instead. This is a real,
minor layering inconsistency (everything else in `/api/v1` reads from
`read_models/`; Dashboard and Warehouse read from a legacy controller
module's private functions).

### Models — persistence/domain data

Pure SQLAlchemy declarative models, no business logic beyond DB-level
constraints (check constraints, unique indexes, one append-only trigger).
See [`DATA_MODEL.md`](DATA_MODEL.md) for the full inventory. One notable
exception to "no logic": `EventoProduccion` registers `before_update`/
`before_delete` SQLAlchemy event listeners that raise `ValueError` — this is
domain-critical (append-only enforcement) and deliberately lives at the
model layer, not a service, so it can't be bypassed by any future service.

### Utils — cross-cutting only

| File | Purpose |
|---|---|
| `auth.py` | `permission_required` decorator (legacy blueprints), login-manager wiring |
| `rbac_catalog.py` | The canonical 44-permission/10-role seed — see [`SECURITY_AND_RBAC.md`](SECURITY_AND_RBAC.md) |
| `logging_config.py` | Structured logging setup |
| `production_schema.py`, `tracking_schema.py`, `schema_capabilities.py` | Runtime schema-capability probes (detect whether a given column/table exists, for compatibility across DB states — not business logic) |

## Two authorization mechanisms coexist

1. **`utils.auth.permission_required`** (legacy blueprints) — on failure,
   calls `abort(403)`. **No registered `@app.errorhandler(403)`** exists, so
   this falls through to Werkzeug's default HTML error page even though
   every one of these routes is a JSON API. A client parsing JSON on 403
   from a legacy route will fail to parse an HTML body.
2. **`api_permission_required`** (local to `api_v1_controller.py`) — always
   returns a structured `{"error": {"code", "message"}}` JSON body on 401/403.

This inconsistency is real and worth fixing (return JSON from the legacy
403 path too), but is a code change outside this documentation mission's
scope — recorded here and in
[`IMPLEMENTATION_GAPS.md`](TSM_CORE_IMPLEMENTATION_GAPS.md) instead of fixed.

## Dependency direction (as observed, not as enforced by tooling)

```
controllers → services → models (via db.session)
controllers → read_models → models (query-only, via db.session)
services → models
read_models → services (e.g. read models call production_progress.py)
utils ← imported by controllers, services and read_models (never the reverse)
```

No dependency-direction linting exists (no `import-linter` or equivalent
config found) — this diagram is a description of current behavior, not an
enforced contract.
