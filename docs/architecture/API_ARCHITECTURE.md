# TSM Core — API Architecture

> Status: CURRENT · Last verified against source: 2026-09-04 (full route
> inventory verified directly against `backend/app.py` and all 6 controller
> files — 62 URL rules total)
>
> This is the architecture-level view (boundary, conventions, auth
> mechanisms). For the exhaustive endpoint-by-endpoint catalog see
> [`../api/API_OVERVIEW.md`](../api/API_OVERVIEW.md) and the per-module files
> in `docs/api/`.

## Two boundaries, one is canonical

| Surface | Prefix | Blueprint | CSRF | Auth failure response | Status |
|---|---|---|---|---|---|
| Canonical | `/api/v1/*` | `api_v1_bp` | exempt (`csrf.exempt(api_v1_bp)`) | JSON `{error:{code,message}}`, always | Active, growing |
| Legacy | `/api/produccion/*`, `/api/mes/*`, `/api/seguimiento/*`, `/api/mensajes/*`, `/catalogo-ot/*`, `/reporte/api/*` | 5 separate blueprints | subject to `CSRFProtect` | `login_required` → JSON 401 for `/api/*` paths (via `_expects_json_response()`); `permission_required` → bare `abort(403)`, no JSON, no registered 403 handler | Frozen — no new functionality added here, 2 endpoints still actively called by React |

**62 URL rules total**, 20 under `/api/v1`, 42 legacy, verified by direct
inspection of every `@app.route`/`@blueprint.get/post/put/delete` decorator
in the six controller files plus `app.py`.

## `/api/v1` conventions (verified against actual route bodies)

- Every response is `jsonify(...)`. No route in `/api/v1` renders a
  template or serializes an ORM object directly.
- Auth: a local `api_permission_required(key)` decorator
  (`api_v1_controller.py:41-60`) does its own session + permission check —
  it is **not** `flask_login.login_required` and **not**
  `utils.auth.permission_required`. Three routes (`GET/PUT /api/v1/profile`,
  `PUT /api/v1/profile/password`) skip the decorator and check
  `current_user.is_authenticated` manually instead, since "own profile"
  needs no permission beyond being logged in.
- Errors: `{"error": {"code": "SOME_CODE", "message": "human message"}}`,
  documented per-endpoint in [`../api/ERROR_CONTRACTS.md`](../api/ERROR_CONTRACTS.md).
- DTOs are explicit dicts built in the controller/read-model, never
  `model.__dict__` or a SQLAlchemy serializer — this is a deliberate
  convention stated in the (superseded but still accurate on this point)
  `docs/API_V1_FOUNDATION.md`.
- Pagination: `page`/`page_size` query params, `meta: {page, page_size,
  total, total_pages}` envelope, verified consistent across
  `GET /api/v1/orders` and `GET /api/v1/production/orders`.
- Dates: ISO `YYYY-MM-DD`, no fabricated time/timezone for `DATE`-precision
  columns.
- Rate limiting: `/health*` explicitly `@limiter.exempt`; the photo-report
  POST carries an explicit `@limiter.limit(...)` with a custom key function.
  No other `/api/v1` route has an explicit per-route limit (falls back to
  whatever Flask-Limiter's global default is — verify in
  [`SECURITY_AND_RBAC.md`](SECURITY_AND_RBAC.md) before assuming none exists).

## Public (no-auth) routes — the complete list

- `GET /health/live`, `GET /health`, `GET /health/ready` — process/DB checks.
- `GET /`, `GET /<path:path>` — SPA shell; `<path:path>` only serves
  `index.html` for an explicit allow-listed regex of React Router paths
  (`login|dashboard|orders(...)|production(...)|warehouse|reports|profile|settings`)
  and 404s everything else, including `assets/*`, `api/*`, `static/*`.
- `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`,
  `GET /api/v1/auth/me` — by necessity; `/auth/me` returns `200
  {authenticated:false}` rather than 401, specifically so the SPA can
  distinguish "anonymous" from "request failed."

**No data ever leaves these routes.** Every actual data response is behind
a permission check; the public SPA-shell 200 for an unauthenticated visit to
`/dashboard`, e.g., contains only the static `index.html` — the subsequent
`/api/v1/dashboard` fetch it triggers is what's actually gated, and returns
403 for an anonymous session. (Verified as a deliberate, tested property —
`test_security.py::test_only_admin_can_open_user_management` codifies
exactly this: the shell 200s, the data 403s.)

## The two legacy blueprints React still calls

1. `PUT /api/mes/almacen/componentes/<id>/estado` — Warehouse's only
   mutation. Still permission-gated (`warehouse.movements.create`).
2. `GET /reporte/api/fotos/<id>` (+ `/conteo`) — the photo report dialog's
   gallery source. Still permission-gated (`reports.generate`).

Everything else under the 5 legacy blueprints (38 more routes) has zero
current frontend caller — confirmed by cross-referencing every `fetch`/API
client call across `frontend/src/features/*/api.ts` against this route
list. This is the concrete evidence behind Gap P2-02 ("dos superficies HTTP
paralelas").

## Frontend/backend contract mapping

| Frontend `api.ts` | Backend route | Read model / service | Status |
|---|---|---|---|
| `features/auth/api.ts` | `/api/v1/auth/*` | Flask-Login directly | ✅ |
| `features/dashboard/api.ts` | `GET /api/v1/dashboard` | `mes_controller._dashboard_context` (no dedicated read model — see [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md)) | ✅ |
| `features/orders/api.ts` | `GET /api/v1/orders`, `/orders/<id>` | `read_models/order_read_model.py` | ✅ |
| `features/production/api.ts` | `GET /api/v1/production/orders`, `/orders/<id>`, `/tracking` | `read_models/production_read_model.py`, `production_order_read_model.py` | ✅ read-only |
| `features/warehouse/api.ts` | `GET /api/v1/warehouse/orders*`, `PUT /api/mes/almacen/...` | `mes_controller` internals | ✅ (mixed v1 read + legacy write) |
| `features/reports/api.ts` | `GET /api/v1/reports/orders`, `POST .../photo-report`, `GET /reporte/api/fotos/<id>` | `photo_report_builder.py` | ✅ (mixed v1 + legacy) |
| `features/users/api.ts` | `/api/v1/users*` | inline in `api_v1_controller.py` | ✅ |
| `features/profile/api.ts` | `/api/v1/profile*` | inline in `api_v1_controller.py` | ✅ |

Every live frontend API call maps to a real, verified backend route — no
orphaned frontend call was found. `frontend/src/app/contracts.fixture.ts`
is the automated (compile-time) canary that keeps this mapping honest going
forward — see [`FRONTEND_ARCHITECTURE.md`](FRONTEND_ARCHITECTURE.md).

## What `/api/v1` deliberately does not expose yet

No mutation endpoint exists for: OT create/edit/archive/lifecycle,
Packing List import/publish, route configuration, personnel assignment,
production execution commands (start/pause/resume/record/complete),
incidents. All are BLOCKED per
[`../product/USE_CASE_CATALOG.md`](../product/USE_CASE_CATALOG.md) — the
services and/or legacy endpoints exist, `/api/v1` does not wrap them.
