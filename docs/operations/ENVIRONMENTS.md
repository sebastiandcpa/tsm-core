# TSM Core — Environment Matrix

> Status: CURRENT (Local, Test) + INTENDED (Production, not yet deployed)
> Last verified against source: 2026-09-04

Three environments exist in this codebase's configuration surface today.
"Production" below describes what the code is *built to support*
(`APP_ENV=production`, `.env.container.example`, the CI `docker` job) — no
production instance is currently running anywhere, see
[`../architecture/DEPLOYMENT_ARCHITECTURE.md`](../architecture/DEPLOYMENT_ARCHITECTURE.md).

| Aspect | LOCAL | TEST (CI / `pytest`) | PRODUCTION (intended) |
|---|---|---|---|
| Runtime | `python app.py` (Werkzeug dev server), Vite dev server optional on 5173 | `pytest` in-process Flask test client | Gunicorn in the Docker image, `--workers 1 --threads 4` |
| `APP_ENV` | `development` | `test` | `production` |
| `FLASK_DEBUG` | `True` (reloader/debugger) | not applicable (no `app.run()`) | `False` |
| Database | Local/shared Postgres via `DATABASE_URL` in `.env` (may be a real Neon branch — verify before use) | **Disposable SQLite**, one file per test-runner process (`tests/conftest.py` generates `sqlite:///…/tsm-core-tests-<pid>.sqlite` whenever `TEST_DATABASE_URL` is unset), or the ephemeral Postgres 16 service container in CI when `TEST_DATABASE_URL`/`DATABASE_URL` are explicitly set (`.github/workflows/ci.yml`) | Managed PostgreSQL 14+, reached via `DATABASE_URL`/`MIGRATIONS_DATABASE_URL` secrets; provider TBD (see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md)) |
| Frontend build | Optional — `npm run dev` (unbuilt, HMR) or `npm run build` then served by Flask | Not built; backend tests never touch `frontend/dist` except the two asset-serving regression tests, which skip themselves if `frontend/dist/assets` doesn't exist | `npm run build` in the Docker image's Node stage, baked into the image — see [`DOCKER.md`](DOCKER.md) |
| Server | Werkzeug dev server (`app.run(debug=...)`) — **never for production** | Flask test client (no network socket) | Gunicorn, `sh -c` entrypoint in `Dockerfile` |
| Secrets | Local `.env`/`.env.local` (gitignored), developer's own values | Hardcoded test-only values (`SECRET_KEY=test-only-secret-key`, set in `conftest.py`), never real | Platform secret store (Azure Container Apps secrets, GitHub Actions secrets for CI) — never a committed file |
| Migrations | Manual `flask db upgrade` against the developer's own database | `flask db upgrade` runs for real against the CI Postgres service container (`test` job) and again inside the built image against a second disposable Postgres (`docker` job) | Manual, reviewed, backed-up `flask db upgrade` — see [`../operations/DATABASE_MIGRATIONS.md`](DATABASE_MIGRATIONS.md); **never automatic on container start** |
| Logging | JSON to stdout (same code path as production) | JSON to stdout, captured by `pytest` | JSON to stdout — Azure Container Apps log stream/Log Analytics consumes it directly, no log file |
| Domain / HTTPS | `http://localhost:5000` (and `http://127.0.0.1:5173` for the Vite proxy) — no TLS | No network exposure | Azure-generated HTTPS hostname first, then `app.tsmcore.com` behind Cloudflare DNS-only — see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) §Domain and §TLS |
| Rate limiter storage | `memory://` (fine — single process) | `memory://`, reset between tests (`limiter.reset()` in the `app` fixture) | `memory://` is only correct for exactly one running replica — flagged in [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md) |
| `CHECK_DATABASE_ON_STARTUP` | `False` (fast local iteration) | `False` (fixture manages schema explicitly) | `True` recommended — fail fast on bad DB config instead of serving traffic |

## Why the disposable-SQLite test default matters

`backend/tests/conftest.py` sets `os.environ['DATABASE_URL']` to a per-process
temp-directory SQLite file *before* `app.py` is imported, and only switches to
a real Postgres connection when `TEST_DATABASE_URL` is explicitly exported.
This means `pytest -q` is safe to run locally with no environment
configuration at all — it cannot reach a real database by accident. CI's
`test` job deliberately opts into a real (ephemeral) Postgres via
`TEST_DATABASE_URL` to catch Postgres-specific behavior SQLite would miss
(check constraints, `JSON` columns, the append-only trigger on
`eventos_produccion`). See [`TESTING.md`](TESTING.md).
