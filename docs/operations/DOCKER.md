# TSM Core — Docker

> Status: CURRENT · Last verified: 2026-09-04 against `Dockerfile`,
> `compose.yaml`, `.github/workflows/ci.yml` `docker` job.

## Build

```bash
docker build -t tsm-core-api:local .
```

Multi-stage: `node:24-slim` builds `frontend/` (`npm ci && npm run build`),
then `python:3.12-slim` installs `backend/requirements.txt`, copies
`backend/` and the built `frontend/dist/` in, and runs as a non-root user
(`tsmcore`). Final image exposes port `8000`.

## Run locally via Compose

```bash
copy .env.container.example .env.container   # fill in real local values
docker compose build
docker compose up -d
```

`compose.yaml` runs one `web` service, `env_file: .env.container`, maps
`8000:8000`, `init: true` (proper signal forwarding to Gunicorn),
`restart: unless-stopped`, `stop_grace_period: 70s`.

## Entrypoint

```
gunicorn --chdir backend --bind 0.0.0.0:${PORT}
  --workers ${WEB_CONCURRENCY:-1} --threads ${WEB_THREADS:-4}
  --timeout ${GUNICORN_TIMEOUT:-120} --graceful-timeout ${GUNICORN_GRACEFUL_TIMEOUT:-60}
  --max-requests ${GUNICORN_MAX_REQUESTS:-1000} --max-requests-jitter ${GUNICORN_MAX_REQUESTS_JITTER:-100}
  app:app
```

All tunables are env-overridable; defaults favor a single-worker, low-memory
footprint suitable for a small deployment, not high concurrency.

## Health checks

- `HEALTHCHECK` directive (Docker-native, 30s interval): polls
  `http://127.0.0.1:${PORT}/health/live`.
- `/health/live` — process liveness only, no DB touch, `@limiter.exempt`.
- `/health`, `/health/ready` — same handler, runs `SELECT 1` against
  PostgreSQL; use this one for a load balancer's readiness probe, not
  `/health/live`.

## What CI actually proves about this image

The `docker` job in `.github/workflows/ci.yml` (depends on `test` passing
first): builds the image, runs `flask db upgrade` **inside the built
container** against a fresh Postgres, starts the container in
`production` mode, polls both health endpoints for up to 60s, dumps logs on
failure, always removes the smoke-test container. This proves the image
boots, migrates, and serves health checks — it does **not** deploy the
image anywhere; there is no push step.

## Restarting the container after a frontend rebuild

The same WhiteNoise-startup-indexing caveat documented in
[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) applies to a running container:
if you rebuild the image, you must actually restart the *container*
(`docker compose up -d --force-recreate`, or an equivalent redeploy) — a
running container's Gunicorn workers keep whatever `frontend/dist` was
baked into the image at build time.

## Path assumptions worth knowing before editing the Dockerfile

Gunicorn's `--chdir backend` means `app:app` resolves relative to
`backend/`, so `backend/app.py`'s own relative paths (e.g.
`REPO_ROOT = PROJECT_ROOT.parent`, computed from `__file__`) resolve
correctly regardless of the container's actual working directory at
`docker run` time. Do not add a second `WORKDIR` change after the `COPY`
steps without re-verifying this.
