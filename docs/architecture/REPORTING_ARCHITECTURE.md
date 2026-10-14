> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Reporting Architecture

> Status: CURRENT (photo report) + honest placeholder (everything else)
> Last verified: 2026-09-04
> Primary sources: `backend/services/photo_report_builder.py`,
> `backend/controllers/api_v1_controller.py` (photo-report route),
> `backend/controllers/reporte_fotografico_controller.py`,
> `frontend/src/features/reports/*`

## The one real report: photographic report

**AVAILABLE**, gated by `reports.generate`.

1. `GET /reporte/api/fotos/<ot_id>` (legacy-prefixed, still live) lists an
   OT's Google Drive photo gallery (id, name, thumbnail) for the picker UI.
2. User groups the selected photos by process in
   `PhotoReportDialog.tsx` — **grouping is always a user decision, never
   inferred** (explicit design constraint, stated in
   `IMPLEMENTATION_GAPS.md` P1-06 and honored in the current implementation).
3. `POST /api/v1/production/orders/<id>/photo-report` (rate-limited, default
   3/min via `REPORT_RATE_LIMIT`) calls `photo_report_builder.py`, which
   generates a print-ready HTML string server-side (a plain-Python HTML
   builder — **not** Jinja `render_template`; the comment in
   `photo_report_builder.py` explicitly documents this as an intentional
   replacement for the old template-based version).
4. The HTML is returned as a JSON field and opened by the browser in a new
   tab. **Nothing is persisted** — no report artifact table, no history of
   generated reports.

Limits: max 20 images per request (BR-RPT-001), malformed image identifiers
rejected. Requires Google Drive configured — absence surfaces as a 503,
shown by the dialog, not swallowed.

## The four UI PLACEHOLDER report types

Explicitly listed in `ReportsPage.tsx`'s `PLANNED_REPORTS` array and always
rendered with an `is-planned` class + "Próximamente" chip, never a
functional-looking control: **Avance de la OT**, **Elementos faltantes**,
**Pendiente de galvanizado**, **Abastecimiento**. **NOT IMPLEMENTED** — no
generator, no endpoint, no data-shaping logic exists for any of them. Per
Operating Model §16, these will be built "cuando sus fuentes sean
estables" — no committed timeline.

## Availability classification (per the mission's own three-way split)

| Report type | Classification |
|---|---|
| Photographic report | **AVAILABLE** |
| Avance de la OT | **UI PLACEHOLDER** |
| Elementos faltantes | **UI PLACEHOLDER** |
| Pendiente de galvanizado | **UI PLACEHOLDER** |
| Abastecimiento (as a report) | **UI PLACEHOLDER** |
| Trazabilidad/auditoría exportable | **NOT IMPLEMENTED**, not even a placeholder card exists |

## Permissions

`reports.view` (see the module, see the OT list), `reports.generate`
(actually invoke the photo report). `reports.export` exists in the RBAC
catalog and is assigned to most roles but **gates nothing currently** — no
export capability exists for anything.

## Google Drive integration

Current infrastructure dependency (`google-api-python-client`,
`google-auth*`), used for photo/document storage and retrieval — see
[`SECURITY_AND_RBAC.md`](SECURITY_AND_RBAC.md) upload-validation note. This
is explicitly framed as *infrastructure*, not domain identity — the
Operating Model's target is a storage-neutral abstraction
(`storage_provider`/`storage_key`) that doesn't exist yet; `drive_file_id`/
`drive_folder_id` are still directly on the domain models
(`DocumentoSeguimiento`, `FotoSeguimiento`).

## Sequence diagram

[`../diagrams/photo-report-flow.md`](../diagrams/photo-report-flow.md) —
React → permission check → Drive gallery fetch → user grouping → HTML
generation → new-tab open, including the Drive-not-configured error branch.
