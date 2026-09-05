# TSM Core — Deployment

> Status: INTENDED/FUTURE (no active deployment evidenced) · Last verified: 2026-09-04
> See [`../architecture/DEPLOYMENT_ARCHITECTURE.md`](../architecture/DEPLOYMENT_ARCHITECTURE.md)
> for the full evidence-based writeup — this document is the operational
> checklist version.

## What is actually deployable today

A single Docker image (see [`DOCKER.md`](DOCKER.md)) containing the built
React SPA and the Flask API, run behind Gunicorn, requiring:

- A reachable PostgreSQL 14+ instance (`DATABASE_URL`,
  `MIGRATIONS_DATABASE_URL`).
- `SECRET_KEY` (≥32 chars).
- Google Drive service credentials, if photo/document features are needed.
- `SESSION_COOKIE_SECURE=True` and HTTPS termination in front of it, in any
  real deployment (the app sets `Strict-Transport-Security` only when it
  detects `is_production and request.is_secure` — a proxy/load balancer
  terminating TLS must forward that correctly, e.g. via `X-Forwarded-Proto`,
  or the app must be told it's behind one).

## What is NOT evidenced

- No Azure Container Apps configuration (Bicep/Terraform/ARM) exists in
  this repository.
- No CD pipeline pushes the CI-built image anywhere — `.github/workflows/ci.yml`'s
  `docker` job builds and smoke-tests locally within the CI runner only.
- No staging environment, no production URL, no DNS configuration for the
  named future domain (`tsmcore.com`) exists in-repo.

**Do not tell a reader this is deployed to Azure, or deployed anywhere,
without independent evidence beyond this repository.**

## Pre-deployment checklist (when that day comes)

1. Confirm `DATABASE_URL` points at the real target database — not a local
   or CI database.
2. Run `flask db upgrade` against it, having reviewed the pending migration
   SQL and taken a verified backup.
3. Build the image (`docker build`), verify `/health/live` and `/health`
   both succeed locally against it before pushing anywhere.
4. Set `SESSION_COOKIE_SECURE=True`, a strong unique `SECRET_KEY`, and
   correct Google Drive credentials in the target environment's secrets
   store — never in a committed `.env` file.
5. After deploying, restart is not optional if you redeploy the *same*
   running process with a new build underneath it — see the WhiteNoise
   caveat in [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md); most container
   platforms redeploy a fresh process per release, which sidesteps this,
   but verify your specific platform's redeploy semantics.
6. Confirm CI's three jobs (frontend, test, docker) are green on the commit
   being deployed — none of them alone proves production-readiness, but a
   red one is a hard stop.

## Future Azure deployment sequence

Once the product owner approves the TBD items in
[`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) (region, registry,
Postgres provider, budget), the exact order of operations is:

```
PREPARE            confirm region/registry/DB provider approved; secrets ready
  → BUILD           docker build (or CI's docker job) produces the image
  → PUSH IMAGE      push to the chosen registry (ghcr.io recommended — see
                     CLOUD_COST_GUARDS.md)
  → CREATE AZURE     resource group, Log Analytics workspace, Container Apps
    RESOURCES         Environment, Container App (infra/azure/main.bicep)
  → CONFIGURE        SECRET_KEY, DATABASE_URL, MIGRATIONS_DATABASE_URL,
    SECRETS           Google Drive credentials as Container Apps secrets
  → MIGRATE DATABASE  flask db upgrade against the real target, after a
                       verified backup (see ../BACKUP_RESTORE.md)
  → DEPLOY APP        first Container App revision
  → TEST AZURE        /health/live, /health, /, /login on the Azure-generated
    HOSTNAME           *.azurecontainerapps.io hostname
  → ADD CUSTOM DOMAIN  app.tsmcore.com, per AZURE_CONTAINER_APPS.md "Domain
                        plan"
  → TLS                per AZURE_CONTAINER_APPS.md "TLS / HTTPS sequence"
  → FINAL SMOKE        full smoke test (see RUNBOOK.md) against the real
                        custom domain
  → MONITOR            watch Log Analytics / structured stdout logs for the
                        first real traffic
  → ROLLBACK IF NEEDED  per AZURE_CONTAINER_APPS.md "Revision mode and
                         rollback" — application only, never an automated
                         schema downgrade
```

No step above has been executed. This is the planned sequence, not a log of
what happened — see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) for
full detail on each step.

## Rollback principle

No automated rollback exists. The general principle: keep the previous
image tag available, and Alembic migrations in this codebase are additive/
compatibility-preserving by explicit convention (see
[`../TSM_CORE_OPERATING_MODEL.md`](../TSM_CORE_OPERATING_MODEL.md) — no
column is dropped before a documented backfill/reconciliation/approval
cycle), which makes rolling back the application image without rolling back
the schema *usually* safe — but this is a property to verify per-release,
not an automatic guarantee.
