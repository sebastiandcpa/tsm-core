# API v1 Foundation

> **SUPERSEDED — historical record only.** This document describes the Phase 1
> read-only `/api/v1` boundary, before Dashboard/Warehouse/Reports/Users/Profile
> gained real React screens and mutation endpoints (`PUT` supply state,
> user create/update, password change, photo-report generation). "Mutations...
> are out of Phase 1" is no longer true for those modules.
> Current canonical doc: [`docs/architecture/API_ARCHITECTURE.md`](architecture/API_ARCHITECTURE.md)
> and [`docs/api/API_OVERVIEW.md`](api/API_OVERVIEW.md).
> The DTO conventions and error envelope described below are still accurate.

## Objective and boundary

`/api/v1` is the stable HTTP/JSON boundary between the incremental React
frontend and the existing Flask application. It does not replace Jinja routes,
expose SQLAlchemy objects, or move business rules into HTTP controllers.

The Phase 1 path is:

```text
React -> API v1 controller -> Orders read model -> existing progress services
      -> SQLAlchemy -> PostgreSQL
```

No database schema changes are part of this foundation.

## Authentication

Development reuses the Flask-Login session cookie. Vite proxies `/api/*` to
Flask, and the API client sends `credentials: include`. There is no JWT,
refresh token, OAuth provider, or CORS dependency in Phase 1.

`GET /api/v1/auth/me` always returns `200` so the shell can distinguish an
anonymous browser from a failed request:

```json
{"data":{"authenticated":false,"user":null}}
```

An authenticated response contains only ID, display name, active role keys and
the small permission subset needed for navigation. Passwords, hashes and
session internals are never serialized. Protected resources return `401` or
`403` rather than an HTML redirect.

## Read endpoints

### `GET /api/v1/orders`

Permission: `ot.view`.

Query parameters:

- `page`: positive integer, default `1`.
- `page_size`: positive integer, default `25`, maximum `100`.
- `search`: optional OT/client/description search, maximum 100 characters.
- `status`: optional exact legacy status filter.

Response envelope:

```json
{
  "data": [{
    "id": 123,
    "number": "2026-0124",
    "client": "EQUANS",
    "description": "...",
    "status": "En Proceso",
    "dates": {"start": "2026-08-24", "end": null},
    "progress": {"production": 62.0, "warehouse": 20.0}
  }],
  "meta": {"page": 1, "page_size": 25, "total": 124, "total_pages": 5}
}
```

### `GET /api/v1/orders/<id>`

Permission: `ot.view`. Returns the same identity fields plus site, compact
operational totals and explicit legacy routes. It is a read-only summary, not
the complete production, Packing List or Warehouse contract. Legacy routes are
included only when the current user has permission to open that module.

### `GET /api/v1/production/orders`

Permission: `production.view`. This Phase 2A read model supplies the React
fabrication queue without changing the legacy Production workspace.

It accepts `page`, `page_size` (default `18`, maximum `100`), `search`, and an
exact canonical `status`. The response contains explicit order identity,
dates, preparation totals, weight-based physical progress, the actual route
process strip, attention codes, pagination metadata, status facets and queue
summary totals. Progress is sourced from the existing production snapshot and
`production_progress.py`; the API does not implement another formula.

The only action URL currently returned is the permission-protected legacy
workspace `/produccion/<id>`.

### `GET /api/v1/production/tracking`

Permission: `production.summary.view`. This read-only contract supplies the
React supervisor workspace from the same canonical production snapshot and
progress services used by the legacy Tracking view.

Optional query parameters are `search` and `attention`, where `attention` is
one of `all`, `attention`, `delayed` or `unprepared`. The response contains an
explicit summary, active-order monitoring rows, aggregate process progress,
real alerts and filter metadata. It does not expose ORM objects, legacy JSON
blobs or invented efficiency metrics. Each order keeps its permission-protected
legacy workspace URL `/produccion/<id>` until Production OT is migrated.

The complete Production OT mutation contract remains intentionally deferred.

### `GET /api/v1/production/orders/<id>`

Permission: `production.view`. Returns the read-only aggregate used by the
React Production OT consultation route. The explicit DTO contains order
identity, real dates, canonical kg-weighted summary, available Packing Lists,
selected lot summary, actual routes, dynamic process columns, fabrication
components and permission-gated legacy fallbacks.

Optional `packing_list_id` must be a positive integer belonging to the OT.
Invalid input returns `422`; a foreign or missing Packing List returns `404`.
The endpoint never serializes SQLAlchemy models and never duplicates the
progress formula. Mutations, import, personnel, messages and retrospective
execution intentionally remain outside this read contract.

## DTO conventions

- Response fields express the API contract, not arbitrary database names.
- Dates with database precision `DATE` use ISO `YYYY-MM-DD` without fabricated
  time or timezone.
- Missing values are JSON `null`; presentation labels belong to React.
- Backend enum/state values remain canonical; React maps visual labels.
- Percentages are clamped to 0–100 and rounded to one decimal for presentation.
- ORM instances and sensitive/legacy configuration fields are not serialized.

## Errors and status codes

All API v1 errors use:

```json
{"error":{"code":"ORDER_NOT_FOUND","message":"La orden solicitada no existe."}}
```

The foundation uses `400` for malformed pagination, `401` unauthenticated, `403`
forbidden, `404` missing order, `422` invalid search input and `500` for a safe
unexpected failure. Tracebacks remain server-side.

## Legacy coexistence and new endpoint rules

- Existing Jinja and `/api/...` routes remain unchanged.
- New APIs must be versioned and must define explicit DTOs.
- Controllers validate HTTP input and select status codes only.
- Business calculations remain in services/read models such as
  `production_progress.py` and `warehouse_progress.py`.
- Mutations require a separate CSRF/concurrency design and are out of Phase 1.
- A new frontend must never depend directly on SQLAlchemy field names, legacy
  JSON blobs or database internals.
