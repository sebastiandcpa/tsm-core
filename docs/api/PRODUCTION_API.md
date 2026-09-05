# Production API

> Status: CURRENT (read) / BLOCKED (write) · Verified against
> `frontend/src/features/production/*`, `backend/read_models/production_read_model.py`,
> `backend/read_models/production_order_read_model.py`

All three routes below are read-only. For why no mutation contract exists
yet, see
[`../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).

## `GET /api/v1/production/orders`

Permission: `production.view`. Query: `page`, `page_size` (default 18, max
100), `search`, exact `status` (from the response's own `facets.statuses`).

Response includes: order identity, dates, preparation totals (`packing_lists`,
`fabrication_items`, `sites[]`), the real route process strip
(`route.processes[]`, each with `code`/`name`/`progress`), `attention_codes`
(`DUE_DATE_PASSED`, `PACKING_LIST_MISSING`), weight-based physical progress,
pagination metadata, status facets, and queue summary totals
(`total`, `in_progress`, `prepared`, `delayed`).

## `GET /api/v1/production/orders/<id>`

Permission: `production.view`. Optional `packing_list_id` (must belong to
the OT — `422` if malformed, `404` if foreign/missing).

Response: order identity, real dates, kg-weighted summary, available
Packing Lists, selected-lot summary, actual assigned route(s), dynamic
process columns, fabrication components, permission-gated legacy fallback
links. Never serializes an ORM instance; never re-derives progress with a
second formula.

## `GET /api/v1/production/tracking`

Permission: `production.summary.view`. Query: `search`, `attention` (one of
`all`/`attention`/`delayed`/`unprepared`).

Response: summary (`active_orders`, `physical_progress`, `delayed_orders`,
`prepared_orders`, `total_weight_kg`, `advanced_weight_kg`), active-order
monitoring rows, aggregate process progress, real alerts, filter metadata
(`total_active`, `filtered`, `attention`).

## What's deliberately absent

No cell-edit, no import, no route configuration, no personnel assignment, no
session start/pause/complete, no incident reporting. All BLOCKED — see the
command-by-command table in
[`../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).
