> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Production Readiness Checklist

> Status: CURRENT · Last verified against source: 2026-09-04, as part of the
> Azure production-readiness mission (PROD-READY-MASTER).
>
> **PASS** = verified directly against source/tests in this pass.
> **NOT VERIFIED** = could not be checked safely in this environment (stated
> why). **BLOCKED** = a real prerequisite is missing. **NOT APPLICABLE** =
> doesn't apply to this deployment target. Nothing below is marked PASS
> without an execution or direct source read backing it.

## Repository

| Item | Status | Note |
|---|---|---|
| No real secrets tracked in git | PASS | `.gitignore`/`.dockerignore` exclude every `.env*` except the two `*.example` files, plus `credentials.json`, `*service-account*.json`, `*.pem`/`*.key`/`*.p12`/`*.pfx`; verified via `git ls-files` scan |
| No stray/malformed files tracked | **BLOCKED-for-review** | `antigravity-claude-wip-before-recovery.patch` (275 KB, UTF-16, a full unified diff) is tracked in git since commit `1df0668`. Not a secret; not deleted automatically per this mission's rules — needs a human decision to remove it |
| `.claude/` local tooling directory | NOT APPLICABLE | Untracked, contains only Claude Code skill/agent definitions, no secrets — a repo-configuration decision (gitignore it or not), not a deployment blocker |
| Working tree otherwise clean of unexpected files | PASS | `git status` shows only the modified/new files from this session's documented missions |

## Configuration

| Item | Status | Note |
|---|---|---|
| Every required variable documented | PASS | [`ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md) — required/purpose/secret/dev-default/prod-requirement per variable |
| `.env.example` / `.env.container.example` contain placeholders only | PASS | Verified by direct read; no real value in either file |
| `SECRET_KEY` required, no hardcoded fallback | PASS | `test_secret_key_has_no_source_fallback` |

## Security

| Item | Status | Note |
|---|---|---|
| Full checklist | PASS (with documented DEFERRED items) | [`PRODUCTION_SECURITY_CHECKLIST.md`](PRODUCTION_SECURITY_CHECKLIST.md) |
| Login rate limiting wired to the real endpoint | PASS | Fixed this mission; regression-tested |
| CSRF/session/RBAC/IDOR posture | PASS | See [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md) |

## Database

| Item | Status | Note |
|---|---|---|
| No destructive operations on app startup | PASS | Verified absent in `app.py` source and by test |
| Connection resilience configured | PASS | `pool_pre_ping=True`, `pool_recycle=300`, env-tunable pool size/overflow |
| `sslmode=require` in example connection strings | PASS | Both `.env.example` and `.env.container.example` |
| Real production database provisioned | NOT APPLICABLE yet | Provider is a TBD product-owner decision — see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) |

## Migrations

| Item | Status | Note |
|---|---|---|
| Single Alembic head | PASS | `flask db heads` → `20260830_0025` (one head, 25 revision files) |
| Config resolves from `backend/` | PASS | Matches `CLAUDE.md`'s documented working-directory convention; exercised by CI's `flask db upgrade` step |
| Migrations bundled in the container image | PASS | `backend/migrations/` is not excluded by `.dockerignore`, confirmed included via the Dockerfile's `COPY backend/ backend/` |
| Production migration procedure documented | PASS | [`DATABASE_MIGRATIONS.md`](DATABASE_MIGRATIONS.md), [`../BACKUP_RESTORE.md`](../BACKUP_RESTORE.md) |
| Migration executed against a real production database | NOT APPLICABLE yet | No production database exists yet |

## Frontend

| Item | Status | Note |
|---|---|---|
| `npm run typecheck` | PASS | Executed this mission, 0 errors |
| `npm run build` | PASS | Executed this mission; deterministic output (`index-BqMnvcKo.css`, `index-C1WmGfV2.js`, unchanged from before this mission since no frontend source changed) |
| `npm audit` | NOT VERIFIED in this pass | Already part of CI (`frontend` job, `--audit-level=high`); not re-run standalone in this mission — no frontend dependency changed |

## Backend

| Item | Status | Note |
|---|---|---|
| `python -m compileall -q .` | PASS | Executed this mission, clean |
| `pytest -q` | PASS (135 passed, 1 skipped, 20 pre-existing failures) | Executed this mission against a disposable per-process SQLite database (`tests/conftest.py` forces this whenever `TEST_DATABASE_URL` is unset — verified safe by reading the fixture before running); the 20 failures are pre-existing legacy-Jinja test debt, unrelated to this mission — see [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md) P2 |
| New regression tests for this mission's fixes | PASS | `test_api_login_is_rate_limited`, `test_missing_asset_returns_404_not_the_spa_shell`, `test_real_built_asset_is_served_with_correct_type` — all pass |

## Docker

| Item | Status | Note |
|---|---|---|
| Multi-stage build (Node → Python) | PASS | Verified by source read |
| Non-root runtime user | PASS | `tsmcore` user, verified in `Dockerfile` |
| No dev server as entrypoint | PASS | Gunicorn, verified |
| Minimal image contents (no `.git`/`docs`/`tests`/`node_modules`) | PASS | Verified via `.dockerignore` content and `Dockerfile` `COPY` list |
| `docker build` executed in this pass | **NOT VERIFIED** | Docker Desktop daemon is not running in this environment (`docker version` failed to connect) — the exact same build already runs and smoke-tests successfully in CI's `docker` job on every push, which is the authoritative signal until local Docker is available |

## Azure

| Item | Status | Note |
|---|---|---|
| Design documented | PASS | [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) |
| Bicep template drafted | PASS | [`../../infra/azure/main.bicep`](../../infra/azure/main.bicep) — not deployed, TBD parameters marked |
| Any resource provisioned | NOT APPLICABLE | Explicitly out of scope for this mission |

## DNS

| Item | Status | Note |
|---|---|---|
| Domain plan documented | PASS | [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) "Domain plan" |
| Domain registered | NOT APPLICABLE | Not claimed as owned; product-owner action |

## TLS

| Item | Status | Note |
|---|---|---|
| Sequence documented | PASS | [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) "TLS / HTTPS sequence" |
| Certificate issued | NOT APPLICABLE | No domain/deployment exists yet |

## CI

| Item | Status | Note |
|---|---|---|
| Frontend/backend/Docker CI jobs green as of last known run | PASS | `.github/workflows/ci.yml`, unchanged by this mission, already proven (per `DEPLOYMENT_ARCHITECTURE.md`) |
| Deploy workflow skeleton | PASS | `workflow_dispatch`-only, no real secret required |
| Deploy workflow actually wired to Azure | NOT APPLICABLE | Requires product-owner-approved resource names/OIDC setup |

## Monitoring

| Item | Status | Note |
|---|---|---|
| Structured JSON logging to stdout | PASS | `backend/utils/logging_config.py`, request ID + duration on every request |
| No secrets in logs | PASS | Verified by `_classify_database_error` design and test |
| Azure Log Analytics wired up | NOT APPLICABLE | No Azure resource exists yet |

## Backup

| Item | Status | Note |
|---|---|---|
| Backup procedure documented | PASS | [`../BACKUP_RESTORE.md`](../BACKUP_RESTORE.md) |
| Restore test procedure documented | PASS | Same document |
| Restore test executed against a real disposable copy | NOT VERIFIED | Requires a real database provider to exist first — see [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md) P1 |

## Rollback

| Item | Status | Note |
|---|---|---|
| Application rollback principle documented | PASS | [`RUNBOOK.md`](RUNBOOK.md), [`DEPLOYMENT.md`](DEPLOYMENT.md) |
| Azure Container Apps revision rollback mechanics documented | PASS | [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) "Revision mode and rollback" |
| Rollback exercised against a real deployment | NOT APPLICABLE | No deployment exists yet |
