# Containers — TSM Core

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/SYSTEM_ARCHITECTURE.md`](../architecture/SYSTEM_ARCHITECTURE.md).

```mermaid
flowchart TB
    subgraph BROWSER[Browser]
      SPA[React 19 + TypeScript SPA\nbuilt static bundle]
    end

    subgraph DOCKER[Docker container — one Gunicorn process]
      FLASK[Flask app\nbackend/app.py]
      WN1[WhiteNoise\nserves backend/static/*]
      WN2[WhiteNoise\nserves frontend/dist/assets/*]
      APIV1[/api/v1 controllers\nCSRF-exempt/]
      LEGACY[5 legacy blueprints\n/api/produccion, /api/mes,\n/api/seguimiento, /api/mensajes,\n/catalogo-ot, /reporte/api]
      SVC[Services + read models]
    end

    PG[(PostgreSQL 14+)]
    DRIVE[["Google Drive"]]

    SPA -- fetch, credentials:include --> APIV1
    SPA -- fetch, session cookie --> LEGACY
    SPA -- GET / and asset requests --> WN2
    FLASK --> WN1
    FLASK --> WN2
    APIV1 --> SVC
    LEGACY --> SVC
    SVC -- SQLAlchemy --> PG
    SVC -- Drive API --> DRIVE

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class SPA,FLASK,WN1,WN2,APIV1,LEGACY,SVC,PG,DRIVE current;
```

**One container, one process** — not micro-services. Gunicorn runs
`app:app` with configurable worker/thread counts (`WEB_CONCURRENCY`,
`WEB_THREADS`); there is no separate frontend server in production (`npm run
dev`/Vite is development-only, proxying to this same Flask process on port
5000).

**Why two WhiteNoise mounts:** `backend/static/` (logos, sprite icons —
backend-owned assets) and `frontend/dist/assets/` (the Vite build output)
are different directories with different lifecycles; the second one is the
source of the recurring "white page after `npm run build`" operational
issue — see
[`../operations/TROUBLESHOOTING.md`](../operations/TROUBLESHOOTING.md).
