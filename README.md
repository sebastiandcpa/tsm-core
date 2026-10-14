# TSM Core

**Technology for Smart Manufacturing**

TSM Core is a Manufacturing Execution System designed to manage production
operations, work orders, manufacturing processes, materials, traceability,
documentation and shop-floor activity.

Full documentation lives in [`docs/README.md`](docs/README.md) — start there
for product, architecture, API, diagrams, operations and open decisions.

The product and onboarding documentation was reconciled with local source on
**2026-10-07**. The [launch package](docs/launch/README.md) includes a general
presentation for every area, first steps, an access matrix and eleven role
guides. Deployment and account-specific availability require their own
environment verification.

## Current capabilities

- Work-order creation and editing, reviewed PDF extraction, scope and structures.
- Packing List preparation, import preview and independent fabrication lots.
- Component/process execution, routes, personnel assignments and traceability.
- Planning, commitments, priorities and process schedules.
- Warehouse supply status and purchase/service requirements with Excel export.
- Production labor declarations, time intervals, authorized costs and review.
- Dedicated plant-photo workspace, explicit Drive synchronization and reviewed
  routing to work orders.
- Attendance, shifts, justifications, period approval, exports and labor comparison.
- Published OT documents, photographs, messages and photo reports.
- Operational dashboard, role-based access, notifications, support and onboarding.

See [`docs/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](docs/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
for what is implemented today versus intended and [`docs/CURRENT_VS_INTENDED.md`](docs/CURRENT_VS_INTENDED.md)
for a capability-by-capability status table.

## Current stack

- Python 3.12 and Flask (`backend/`)
- SQLAlchemy, Flask-Migrate and Alembic
- PostgreSQL 14 or later
- React 19, TypeScript and Vite (`frontend/`)
- Gunicorn and Docker
- Pytest and GitHub Actions

React is the only visible frontend. Flask serves the built `frontend/dist`
as the SPA shell and exposes data through the versioned `/api/v1` boundary.

## Repository layout

```
backend/   Flask app, controllers, models, services, migrations, tests
frontend/  React + TypeScript + Vite SPA
docs/      Product, architecture, API, diagrams, operations and design docs
```

### React development

Run Flask on port 5000, sign in there, and start Vite separately:

```powershell
cd backend
..\.venv\Scripts\python.exe app.py
```

In another shell:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/dashboard`. The Vite proxy forwards `/api/v1/*`
and `/reporte/*` to Flask and reuses the existing session cookie.

**After every `npm run build`, restart the Flask process** before browser QA.
WhiteNoise indexes `frontend/dist/assets` once at process startup; a long-lived
Flask process will keep serving the previous build's asset hashes (or 404 on
the new ones) until it restarts. See
[`docs/operations/TROUBLESHOOTING.md`](docs/operations/TROUBLESHOOTING.md).

## Local setup

```bash
python -m venv .venv
.venv/Scripts/activate
copy .env.example .env
cd backend
pip install -r requirements-dev.txt
flask db upgrade
flask run
```

On Linux or macOS, use `source .venv/bin/activate` and `cp` instead of the
Windows commands. Complete `.env` with local values and never commit it.

Full walkthrough: [`docs/operations/LOCAL_DEVELOPMENT.md`](docs/operations/LOCAL_DEVELOPMENT.md).

## Environment

The application requires:

- `SECRET_KEY`: random value of at least 32 characters in production.
- `DATABASE_URL`: PostgreSQL application connection string.
- `MIGRATIONS_DATABASE_URL`: direct PostgreSQL connection used by Alembic and
  database administration tools.

Google Drive variables are required only for photographs and production
documents. See [`.env.example`](.env.example) for the complete configuration
inventory.

Product and organization identity are separate configuration concepts:

```text
Product
├── PRODUCT_NAME
├── PRODUCT_TAGLINE
└── PRODUCT_DOMAIN

Organization
├── ORGANIZATION_NAME
├── ORGANIZATION_LOGO_FILENAME
├── ORGANIZATION_WEBSITE
└── ORGANIZATION_CONTACT
```

The product defaults to TSM Core. Organization values are optional so a
deployment can represent a customer without changing source code.

## Database migrations

Alembic is the canonical source of the PostgreSQL schema:

```bash
cd backend
flask db upgrade
```

Do not create or repair production tables manually during application startup.
Review generated SQL and create a verified backup before a production migration.
See [`docs/operations/DATABASE_MIGRATIONS.md`](docs/operations/DATABASE_MIGRATIONS.md).

The provider-neutral V4 reconstruction script is available at
`backend/scripts/rebuild_tsm_core_mes_v4.sql` for an explicitly authorized clean
reconstruction. It is destructive and is not part of normal application startup.

## Validation

```bash
cd backend
pytest -q
python -m compileall -q .
cd ..
cd frontend && npm ci && npm run typecheck && npm run build
docker build -t tsm-core-api:local .
```

GitHub Actions validates tests, Python compilation, dependency vulnerabilities,
committed secrets, migrations and the production Docker image — see
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).

`pytest -q` runs destructive setup (`db.drop_all()` / `db.create_all()`)
against whatever database it resolves. Never run it locally against a
`DATABASE_URL` that isn't a confirmed disposable database — see
[`docs/operations/TESTING.md`](docs/operations/TESTING.md).

## Docker

```bash
copy .env.container.example .env.container
docker compose build
docker compose up -d
```

The container runs Gunicorn as a non-root user. `/health/live` validates the
application process and `/health` validates PostgreSQL readiness. See
[`docs/operations/DOCKER.md`](docs/operations/DOCKER.md).

## Operations

- [Documentation portal](docs/README.md)
- [Local development](docs/operations/LOCAL_DEVELOPMENT.md)
- [Testing](docs/operations/TESTING.md)
- [Troubleshooting](docs/operations/TROUBLESHOOTING.md)
- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Data retention](docs/DATA_RETENTION.md)
- [Production data model](docs/produccion_v2.md)

TSM Core includes container-based infrastructure and Azure release procedures.
See [`docs/operations/IMAGE_RELEASES.md`](docs/operations/IMAGE_RELEASES.md) for
image digests, deployment and rollback. Architecture proposals and historical
audits retain their original verification dates; this documentation update did
not inspect the active cloud deployment.

## Identity

**TSM Core** means **Technology for Smart Manufacturing**. It is an independent
software product and does not identify a specific customer or organization.

Planned product domain: [tsmcore.com](https://tsmcore.com)
