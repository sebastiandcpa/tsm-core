# Photo Report Flow — CURRENT

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/REPORTING_ARCHITECTURE.md`](../architecture/REPORTING_ARCHITECTURE.md).

```mermaid
sequenceDiagram
    participant U as User (reports.generate)
    participant R as React PhotoReportDialog
    participant LEG as GET /reporte/api/fotos/<id>
    participant API as POST /api/v1/production/orders/<id>/photo-report
    participant BLD as photo_report_builder.py
    participant DRV as Google Drive

    U->>R: open dialog for an OT
    R->>LEG: fetch photo gallery
    LEG->>DRV: list files in OT's Drive folder
    alt Drive not configured
        LEG-->>R: 503
        R-->>U: show configuration error
    else Drive OK
        DRV-->>LEG: file list (id, name, thumbnail)
        LEG-->>R: gallery
        U->>R: select photos, group by process (manual, never inferred)
        R->>API: submit grouped selection (rate limited, max 20 images)
        alt more than 20 images
            API-->>R: 422
        else valid
            API->>BLD: build_report(ot, grouped_photos)
            BLD->>DRV: fetch image bytes as needed
            BLD-->>API: HTML string
            API-->>R: {html: "..."}
            R->>U: open HTML in new tab
        end
    end
```

Nothing is persisted — no report-artifact table, no history. Every run
regenerates the HTML fresh from current Drive contents and the user's
grouping choice made in that session.
