# ADR-008 — Docker Multi-Stage Frontend Build

**Status:** Accepted, implemented. Verified: `Dockerfile`'s two `FROM`
stages (`node:24-slim` → `python:3.12-slim`), CI's `docker` job builds and
smoke-tests this exact image.

## Context

The production image needs the compiled React SPA (`frontend/dist`)
available for WhiteNoise to serve, but a Node.js toolchain has no reason to
exist in the runtime image serving Python/Gunicorn — it would bloat the
image and expand its attack surface for no runtime benefit.

## Decision

Build in two stages: a `node:24-slim` stage runs `npm ci && npm run build`
and produces `frontend/dist`; a `python:3.12-slim` runtime stage copies only
that built output (`COPY --from=frontend-build /app/frontend/dist
frontend/dist`) plus the backend source, installs only Python dependencies,
and runs as a non-root user.

## Consequences

- The final runtime image contains no Node.js, no `node_modules`, no
  frontend source — only the built static assets.
- The exact same build-then-serve pairing that causes the WhiteNoise
  staleness issue in local dev (see
  [`../operations/TROUBLESHOOTING.md`](../operations/TROUBLESHOOTING.md))
  does **not** apply to a fresh container start — WhiteNoise indexes the
  assets at container startup, and a fresh container always starts *after*
  its own build completed, so this specific failure mode is a local-dev-only
  risk, not a production one, **provided** the deployment platform actually
  restarts/replaces the container on redeploy rather than mutating a
  long-lived one in place.
- Non-root user (`tsmcore`) reduces blast radius of a container-level
  compromise — a deliberate hardening choice, not incidental.

## Alternatives considered

Building the frontend outside Docker (in CI) and `COPY`-ing a pre-built
`dist/` into a single-stage image (rejected — the current approach keeps
the Dockerfile self-sufficient/reproducible without depending on a
CI-specific pre-build step existing first).
