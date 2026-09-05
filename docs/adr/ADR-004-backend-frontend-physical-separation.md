# ADR-004 — Backend/Frontend Physical Repository Separation

**Status:** Accepted, implemented. Verified: no `app.py`, `controllers/`,
`models/`, `migrations/` or `tests/` exists at the repository root — only
under `backend/`; `frontend/` is a fully separate Node/Vite workspace.

## Context

A single flat repository root previously mixed Python backend files with
frontend tooling config, complicating dependency installs, CI job
separation, and Docker's multi-stage build (which needs a clean frontend
build context distinct from the Python runtime context).

## Decision

Split the repository into `backend/` (Flask app, controllers, models,
services, migrations, scripts, tests, all backend config) and `frontend/`
(the entire React/Vite workspace), with `docs/` staying at the root as
shared documentation. CLAUDE.md is explicit: *"the app only boots correctly
with `backend/` as the working directory."*

## Consequences

- CI can install/cache Python and Node dependencies independently
  (`.github/workflows/ci.yml`'s `frontend` and `test` jobs run in parallel).
- Docker's multi-stage build cleanly copies `frontend/package.json` first
  for layer caching, then `backend/requirements.txt` separately.
- Every command in every operational doc must specify `cd backend` or
  `cd frontend` first — a real, repeated source of "app.py not found"
  confusion, addressed directly in
  [`../operations/TROUBLESHOOTING.md`](../operations/TROUBLESHOOTING.md).

## Alternatives considered

Not documented in available sources — this decision predates the
retrievable design discussion; treat the physical split as an accepted
constraint (`CLAUDE.md` states it as fact, not as an open question).
