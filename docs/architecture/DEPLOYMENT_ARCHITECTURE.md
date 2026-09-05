# TSM Core — Deployment Architecture

> Status: CURRENT (container build) + INTENDED/FUTURE (cloud target)
> Last verified: 2026-09-04
> Primary sources: `Dockerfile`, `compose.yaml`, `.github/workflows/ci.yml`,
> `README.md`
>
> No evidence of an active cloud deployment exists in this repository. Every
> claim below is either verified from the build/CI files (CURRENT) or
> explicitly named as a future target in `README.md` (FUTURE) — nothing in
> between is asserted.

## CURRENT: container build

Multi-stage `Dockerfile`:

1. **Stage 1** (`node:24-slim`): `npm ci` + `npm run build` in
   `frontend/`, producing `frontend/dist/`.
2. **Stage 2** (`python:3.12-slim`): installs `backend/requirements.txt`,
   copies `backend/` and the built `frontend/dist/` in, creates and switches
   to a non-root user (`tsmcore`), exposes port `8000`.
3. **Entrypoint:** Gunicorn, `--chdir backend --bind 0.0.0.0:${PORT}`, worker/
   thread/timeout counts all configurable via env
   (`WEB_CONCURRENCY`, `WEB_THREADS`, `GUNICORN_TIMEOUT`,
   `GUNICORN_GRACEFUL_TIMEOUT`, `GUNICORN_MAX_REQUESTS*`), running `app:app`.
4. **Health check** (Docker `HEALTHCHECK` directive): polls
   `http://127.0.0.1:${PORT}/health/live` every 30s.

`compose.yaml` runs this image as a single `web` service, `env_file:
.env.container`, port `8000:8000`, `init: true`, `restart: unless-stopped`,
`stop_grace_period: 70s` (long enough for Gunicorn's graceful worker
shutdown).

## CURRENT: CI pipeline (`.github/workflows/ci.yml`)

Three jobs, `docker` depends on `test`:

1. **`frontend`** — `npm ci`, `npm run typecheck`, `npm run build`,
   `npm audit --audit-level=high`.
2. **`test`** — real Postgres 16 service container, `pip install -r
   requirements-dev.txt`, `python -m compileall -q .`, `flask db upgrade`
   (applies all 25 migrations against the disposable CI database), `pytest
   -q`, `pip-audit`, then `gitleaks-action` for committed-secret detection.
3. **`docker`** — builds the production image, runs `flask db upgrade`
   *inside* the built container against a second disposable Postgres,
   starts the container in `production` mode, polls `/health/live` and
   `/health` for up to 60s, dumps container logs on failure, always removes
   the smoke-test container.

This is the closest thing to a "deployment rehearsal" that exists today —
it proves the image boots, migrates and serves health checks, but does not
deploy anywhere.

## Configuration surface (`.env` / `.env.container.example`)

Required: `SECRET_KEY` (≥32 chars in production), `DATABASE_URL`,
`MIGRATIONS_DATABASE_URL`. Google Drive vars required only for photo/
document features. `PRODUCT_NAME`/`PRODUCT_TAGLINE`/`PRODUCT_DOMAIN` vs.
`ORGANIZATION_NAME`/`ORGANIZATION_LOGO_FILENAME`/`ORGANIZATION_WEBSITE`/
`ORGANIZATION_CONTACT` are deliberately separate concerns — the product
identity is fixed (TSM Core), organization identity is deployment-specific
and optional.

## INTENDED / FUTURE: cloud target

A full deployment design now exists at
[`../operations/AZURE_CONTAINER_APPS.md`](../operations/AZURE_CONTAINER_APPS.md),
with a draft Bicep template at [`../../infra/azure/main.bicep`](../../infra/azure/main.bicep)
and a manually-triggered (`workflow_dispatch`-only) deploy workflow skeleton
at [`../../.github/workflows/deploy-azure.yml`](../../.github/workflows/deploy-azure.yml)
— written 2026-09-04. **None of it is provisioned.** No Azure resource
exists, the Bicep template has never been run, and the deploy workflow has
no real secret configured (it fails at the login step if manually
triggered). Region, container registry, and PostgreSQL provider are all
explicitly TBD, pending product-owner approval — see
[`../operations/CLOUD_COST_GUARDS.md`](../operations/CLOUD_COST_GUARDS.md).
The (superseded) `docs/diagrams/TSM_CORE_COMPONENT_ARCHITECTURE.md` names
"Azure Container Apps" as a future hosting target for the SPA/API — this is
now a concrete design, not just a direction, but "designed" and "deployed"
remain distinct: nothing here should be read as an active deployment.

Planned product domain: `tsmcore.com` (named in `README.md`, not
registered/provisioned as far as this repository shows). Domain/TLS
sequence: [`../operations/AZURE_CONTAINER_APPS.md`](../operations/AZURE_CONTAINER_APPS.md)
"Domain plan" and "TLS / HTTPS sequence".

## What this document does not claim

- No claim of an active staging or production environment.
- No claim of a CDN, load balancer, or multi-region setup.
- No claim of automated deployment from CI (the `docker` CI job builds and
  smoke-tests an image; it does not push or deploy it anywhere).
