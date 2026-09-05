# TSM Core — Security and RBAC

## Production V1 confirmed RBAC — 2026-09-05

Active normalized grants are a UNION, never exclusive roles. Admin alone now
has OT administration/read plus `production.complete` and `ot.close`, alongside
existing user/system management. It does NOT gain production execution or
warehouse editing. Oficina alone retains production execution/scope but cannot
manage users, complete production at OT level, or close OT. Admin + Oficina has
both sets; Almacén remains responsible for supply, not scope. Authorization uses
role keys/permissions, never display names. Lifecycle service checks both the
Admin key and action permission; API/UI use the same policy.

The canonical permission catalog adds two grants; existing identity initialization
seeds them using its established mechanism. No real account or database was
modified in this mission. Deployments must load the updated catalog before using
new actions. Data-only Alembic revision `20260905_0026` adds only these six Admin
OT grants, preserving other grants and user assignments; this is the deployment
path when AUTO_REPAIR_PRODUCTION_SCHEMA=false. It was tested only on disposable
SQLite; it was not applied to Neon. Its downgrade intentionally does not revoke
grants that might have predated it. Existing legacy Admin→Admin+Oficina compatibility mapping is retained
for unmapped legacy accounts, not imposed on explicitly assigned normalized roles.

Tests: `test_production_lifecycle.py` covers pure Admin, pure Oficina, their union,
Almacén, and terminal-OT mutation denial. See current [scope](../product/MES_SCOPE.md).

## Execution/RBAC delta — 2026-09-05

The effective session permissions now come from PERMISSION_SEED for both login
and auth-me, eliminating divergent manual allowlists that hid warehouse movement
and report generation controls. Normalized roles, when assigned, are authoritative:
legacy admin/editor cannot resurrect removed or inactive permissions. Legacy
endpoint permission names map to canonical keys; fallback is only for accounts
without normalized roles. Role keys likewise omit the stale legacy label once
normalized assignments exist. The compatibility seed only maps unmapped users,
so a worker restart does not restore a deliberately removed role. Covered by
`test_api_v1.py`; no account assignments were changed in the real database.

The new production command adapter reuses `api_permission_required`, checks
`production.view` plus the command-specific permission, derives actor from the
authenticated session, validates component/session/assignment/incident ownership
and refuses old-schema operations without runtime DDL. Capabilities exposed to
React are presentation only; every POST enforces authorization independently.

`assign/end-assignment`: personnel.assign; start/pause/resume/record/complete/
adjust/close/annul/review/resolve: production.edit; report: incident.create.
All keys are existing `production.*` permissions. No new self-service grant.
Legacy editor fallback now includes incident.create to match Oficina's seed.

Scope loading has an explicit narrow compatibility policy `scope_edit_required`:
production.edit OR system administrator (including legacy admin), as authorized
by the owner. It is not `users.manage` implying arbitrary production edits.
User management remains exclusive to users.manage; no wildcard/default business
role elevation and no assignment updates in the actual database.

The older descriptions below are a 04-09 snapshot, not current endpoint counts.
Login rate limiting exists in api_v1_controller now; prior “no login rate limit”
is stale. v1 retains its existing CSRF exemption and cookie policy; all new
commands demand JSON. A full CSRF policy review remains deployment hardening.

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `backend/app.py`, `backend/utils/auth.py`,
> `backend/utils/rbac_catalog.py` (verified exact contents),
> `backend/extensions.py`, `frontend/src/shared/session/`
>
> This is the **permission authority** — other documents link here rather
> than re-listing permissions/roles.

## Authentication

- **Mechanism:** Flask-Login, server-side session cookie. No JWT, no OAuth,
  no refresh tokens.
- **Password hashing:** Werkzeug's `generate_password_hash`/
  `check_password_hash` (`werkzeug.security`), used consistently for login,
  user creation, admin-driven reset and self-service password change.
- **Session cookie config** (`app.py`): `SESSION_COOKIE_HTTPONLY=True`,
  `SESSION_COOKIE_SAMESITE='Lax'`, `SESSION_COOKIE_SECURE` from env
  (production must set it true), `SESSION_COOKIE_PATH='/'`,
  `PERMANENT_SESSION_LIFETIME` configurable via env in hours.
- **CSRF:** `CSRFProtect(app)` applies globally, **except** `api_v1_bp` is
  explicitly exempted (`csrf.exempt(api_v1_bp)`) — the SPA's same-origin
  `fetch(..., credentials:'include')` calls don't carry a CSRF token, so
  `/api/v1` relies on `SameSite=Lax` + session-cookie auth instead. The 5
  legacy blueprints remain CSRF-protected.
- **`GET /api/v1/auth/me` always returns 200** (`{authenticated:false,
  user:null}` when anonymous) — deliberately, so the SPA shell can
  distinguish "not logged in" from "request failed" without treating both as
  the same error state.

## Authorization mechanisms (three, not unified)

| Mechanism | Used by | Failure mode |
|---|---|---|
| `api_permission_required(key)` (local to `api_v1_controller.py`) | All 15 permission-gated `/api/v1` routes | Structured JSON `401`/`403` |
| `utils.auth.permission_required(key)` | Legacy blueprints (`produccion_controller.py`, `mes_controller.py`, `documentos_seguimiento_controller.py`, parts of `gestion_ot_controller.py`) | `abort(403)` — **no registered `@app.errorhandler(403)`**, so it falls through to Werkzeug's default HTML error page on JSON-only routes |
| `utils.auth.roles_required(*roles)` | Legacy, role-string-based (falls back to `current_user.rol` if `has_role` isn't callable) | `abort(401)`/`abort(403)`, same HTML-fallback issue |

`login_manager.unauthorized_handler` (`app.py`) returns JSON 401 for any
`/api/*` path and redirects elsewhere — this only covers the
"not authenticated at all" case, not the "authenticated but missing
permission" case for the two legacy decorators.

## Permission catalog (verified exact, 44 entries)

Full list and role assignment: `backend/utils/rbac_catalog.py`. Domain
groups: `ot.*` (4), `production.*` (7), `messages.*` (2), `planning.*` (3),
`warehouse.*` (4), `logistics.*` (3), `quality.*` (4), `documents.*` (3),
`photos.*` (3), `reports.*` (3), `client_portal.*` (3, unused domain),
`users.manage`/`roles.manage`/`permissions.manage`/`settings.manage`/
`audit.view` (5).

**FUTURE-domain permissions present in the catalog with no corresponding
UI or enforced backend capability:** `quality.*`, `planning.*`,
`logistics.*`, `client_portal.*`, `warehouse.kardex.view`,
`warehouse.adjust`. Assigning a role that includes these grants a
permission string that currently unlocks nothing — not a security hole
(nothing checks them to grant access to real data), but worth knowing before
assuming a permission's presence implies a working feature. See
[`../product/ACTORS_AND_ROLES.md`](../product/ACTORS_AND_ROLES.md).

**Lifecycle capabilities named in the Operating Model but absent from the
catalog:** `orders.prepare`, `production.release`, `orders.complete`,
`orders.close`, `orders.cancel`, `orders.block` — none of these six keys
exist. This blocks Gap P0-02 (see
[`../product/OT_LIFECYCLE.md`](../product/OT_LIFECYCLE.md)).

**Permissions referenced but not gating any route:** `ot.create` and
`warehouse.view` are read via `has_permission(...)` to compute UI-facing
capability flags (e.g. whether to show a legacy link) but don't appear in
any `@permission_required`/`@api_permission_required` decorator today.

## Roles (10, verified exact)

See the full per-role permission list in
[`../product/ACTORS_AND_ROLES.md`](../product/ACTORS_AND_ROLES.md) — not
duplicated here.

## Legacy fallback: `usuarios.rol`

`Usuario` still carries a single legacy string column `rol` (`admin`/
`editor`/`viewer`) alongside the normalized `roles` relationship, with
`LEGACY_ROLE_ALIASES` and `sync_legacy_role_assignments()` reconciling the
two. `roles_required()` falls back to comparing against `current_user.rol`
directly if `has_role` isn't callable. This dual system is explicitly
**not** the target architecture (`utils/rbac_catalog.py` docstring: "if rol
== 'admin' and usuarios.rol are fallback legacy, not future architecture" —
Operating Model §19.2) but remains load-bearing today; do not remove it
without a migration plan.

## Frontend gating vs. backend enforcement

`frontend/src/shared/session/` exposes `useCan(permission)`, computed from
the permission list `GET /api/v1/auth/me` returns. This **only** controls
what renders (hides a button, redirects a route) — it is never the actual
security boundary. Every real data access is re-checked server-side on the
corresponding `/api/v1` call. This was verified, not assumed:
`test_security.py::test_only_admin_can_open_user_management` explicitly
tests that the SPA shell 200s for a non-admin visiting `/settings`, while
the underlying `GET /api/v1/users` still 403s — proving the split is
intentional and correctly enforced, not an oversight.

## Rate limiting

`Flask-Limiter` is initialized with **`default_limits=[]`** — there is
**no implicit global rate limit** on any route. Only two things carry an
explicit limit today: `/health/live` and `/health` are `@limiter.exempt`
(irrelevant, since there's no default to exempt from), and the photo-report
endpoint (`POST /api/v1/production/orders/<id>/photo-report`) carries an
explicit `@limiter.limit(REPORT_RATE_LIMIT, ...)`, default `'3 per minute'`,
configurable via the `REPORT_RATE_LIMIT` env var. **Login has no rate
limit** — worth flagging as a hardening item, not fixed here.

## Security headers (verified, `app.py` response hook)

`X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin` set unconditionally.
`Strict-Transport-Security` is set only when `is_production and
request.is_secure`. **No `Content-Security-Policy` header is set** — not
present in `app.py`'s response hook; worth a deliberate decision if this
matters for the deployment target.

## Anti-IDOR pattern

Every `/api/v1` route that takes an `<id>` re-derives its permission check
from the *current user's* session, not from a client-supplied role/scope
parameter — verified across `GET /api/v1/orders/<id>`,
`/production/orders/<id>`, `/warehouse/orders/<id>/supplies`: each calls
`api_permission_required('ot.view'|'production.view')` before touching the
ID, and the underlying read model queries by primary key with no
ownership-scoping beyond "does this permission exist" (there is no
per-OT ACL — any user with `ot.view` can view any OT by ID). This matches
the product's intent (Operating Model §20.2 "OT context access" is aspirational —
today, `ot.view` is a blanket grant across all OTs, not scoped).

## Upload validation

Photo/document uploads (`documentos_seguimiento_controller.py`,
`gestion_ot_controller.py` photo endpoints) go through Google Drive's API,
not local disk storage — file type/size validation happens
application-side before the Drive API call, and the photo-report endpoint
additionally enforces a 20-image cap (BR-RPT-001) and rejects malformed
image identifiers (verified by `test_security.py::test_report_image_count_is_limited`,
`test_report_rejects_malformed_image_identifiers`, though these specific
tests currently target the *legacy* route contract — see
[`../operations/TESTING.md`](../operations/TESTING.md) for the note that
this coverage needs rewriting against the `/api/v1` endpoint).
