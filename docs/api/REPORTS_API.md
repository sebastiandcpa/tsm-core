# Reports API

> Status: CURRENT (photo report) · Verified against
> `frontend/src/features/reports/*`, `backend/controllers/api_v1_controller.py`,
> `backend/controllers/reporte_fotografico_controller.py`

## `GET /api/v1/reports/orders`

Permission: `reports.view`. Simple OT list for the reports table — id,
number, client, description, status. No pagination (returns the full
active/archived-excluded set).

## `GET /reporte/api/fotos/<ot_id>/conteo` and `GET /reporte/api/fotos/<ot_id>`

Legacy-prefixed but live, called by `PhotoReportDialog.tsx`.
Permission: `reports.generate`. Returns a cached count, then the Drive
photo gallery (id, name, thumbnail URL) for the OT.

## `POST /api/v1/production/orders/<id>/photo-report`

Permission: `reports.generate`, rate-limited
(`REPORT_RATE_LIMIT`, default `3 per minute`, keyed per the route's own
`_report_rate_limit_key` function — verify exact key scope in
`api_v1_controller.py` before assuming it's per-user vs. per-IP).

Request: photo ids grouped by process (user-selected grouping — nothing
inferred server-side).

Response: a JSON field carrying the generated HTML page as a string (built
by `backend/services/photo_report_builder.py`, plain Python, not
`render_template`). The client opens this HTML in a new tab.

Limits: max 20 images (BR-RPT-001). Malformed image identifiers → `422`.
Google Drive not configured → `503`, surfaced verbatim by the dialog.

## What's NOT here

The other four report types (avance de la OT, elementos faltantes,
pendiente de galvanizado, abastecimiento) have no endpoint at all — see
[`../architecture/REPORTING_ARCHITECTURE.md`](../architecture/REPORTING_ARCHITECTURE.md).
