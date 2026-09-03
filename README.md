# TSM Core

**Technology for Smart Manufacturing**

TSM Core is a Manufacturing Execution System designed to manage production
operations, work orders, manufacturing processes, materials, traceability,
documentation and shop-floor activity.

## Current capabilities

- Work-order catalog with dates, status and operational progress.
- Packing List import and classification of fabrication and warehouse items.
- Production progress by component, route and manufacturing process.
- Warehouse requirements and audited material status changes.
- Personnel assignments, activity history and production traceability.
- Production photographs and documents through Google Drive integration.
- Role-based access control for operational modules and administration.
- Operational dashboard for active work orders, supplies and alerts.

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
docs/      Architecture, design and domain documentation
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

Open `http://127.0.0.1:5173/orders`. The Vite proxy forwards `/api/v1/*` to
Flask and reuses the existing session cookie. Legacy modules continue at
`http://127.0.0.1:5000`.

## Local setup

```bash
python -m venv .venv
.venv/Scripts/activate
copy .env.example .env
cd backend
pip install -r requirements-dev.txt
flask db upgrade
flask run


On Linux or macOS, use `source .venv/bin/activate` and `cp` instead of
the Windows commands. Complete `.env` with local values and never commit it.

## Environmen

The application requires:

- `SECRET_KEY`: random value of at least 32 characters in production.
- `DATABASE_URL`: PostgreSQL application connection string.
- `MIGRATIONS_DATABASE_URL`: direct PostgreSQL connection used by Alembic and
  database administration tools.

Google Drive variables are required only for photographs and production
documents. See [.env.example](.env.example) for the complete configuration
inventory.

Product and organization identity are separate configuration concepts:

```tex
Produc
├── PRODUCT_NAME
├── PRODUCT_TAGLINE
└── PRODUCT_DOMAIN

Organization
├── ORGANIZATION_NAME
├── ORGANIZATION_LOGO_FILENAME
├── ORGANIZATION_WEBSITE
└── ORGANIZATION_CONTACT


The product defaults to TSM Core. Organization values are optional so a
deployment can represent a customer without changing source code.

## Database migrations

Alembic is the canonical source of the PostgreSQL schema:

```bash
cd backend
flask db upgrade


Do not create or repair production tables manually during application startup.
Review generated SQL and create a verified backup before a production migration.

The provider-neutral V4 reconstruction script is available a
`backend/scripts/rebuild_tsm_core_mes_v4.sql` for an explicitly authorized clean
reconstruction. It is destructive and is not part of normal application startup.

## Validation

```bash
cd backend
pytest -q
python -m compileall -q .
cd ..
cd frontend && npm ci && npm run typecheck && npm run build && npm run build:icons
docker build -t tsm-core-api:local .


GitHub Actions validates tests, Python compilation, dependency vulnerabilities,
committed secrets, migrations and the production Docker image.

## Docker

```bash
copy .env.container.example .env.container
docker compose build
docker compose up -d


The container runs Gunicorn as a non-root user. `/health/live` validates the
application process and `/health` validates PostgreSQL readiness.

## Operations

- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Data retention](docs/DATA_RETENTION.md)
- [Production data model](docs/produccion_v2.md)

TSM Core is prepared for container-based infrastructure. Azure deployment is a
future phase and is not included in this baseline.

## Identity

**TSM Core** means **Technology for Smart Manufacturing**. It is an independen
software product and does not identify a specific customer or organization.

Planned product domain: [tsmcore.com](https://tsmcore.com)
