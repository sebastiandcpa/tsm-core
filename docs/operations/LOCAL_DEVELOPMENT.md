# TSM Core — Local Development

> Status: CURRENT · Last verified: 2026-09-04, commands re-run this session
> (typecheck/build) or matched against `.github/workflows/ci.yml`.

## Prerequisites

Python 3.12 (repo pins `>=3.12,<3.13` in `backend/pyproject.toml`), Node 24
(matches CI and the Dockerfile's `node:24-slim` stage), a PostgreSQL 14+
instance you control.

## First-time setup (Windows/PowerShell)

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
copy .env.example .env
cd backend
pip install -r requirements-dev.txt
flask db upgrade
cd ..
```

Edit `.env` with a real local `DATABASE_URL`/`MIGRATIONS_DATABASE_URL` and a
`SECRET_KEY` of at least 32 characters. Never commit `.env`.

Linux/macOS: `source .venv/bin/activate` and `cp` instead of `copy`/
`Activate.ps1`.

## Running the backend

```powershell
cd backend
..\.venv\Scripts\python.exe app.py
```

Serves on `http://127.0.0.1:5000`, including the **built** `frontend/dist`
(if present) as the SPA. If you haven't built the frontend yet, `/` will
return a plain-text 500 with the message "El frontend React no está
construido" — this is expected, not a bug.

## Running the frontend in dev mode (recommended for UI work)

```powershell
cd frontend
npm ci
npm run dev
```

Serves on `http://127.0.0.1:5173`. Vite proxies `/api/v1/*` and `/reporte/*`
to `127.0.0.1:5000` (`frontend/vite.config.ts`) and reuses your Flask
session cookie (cookies aren't port-scoped). **Sign in against the Flask
origin (`:5000`) at least once first**, or log in directly at `:5173` — both
work since the proxy forwards the login POST too. Open
`http://127.0.0.1:5173/dashboard` (or any real route — `/` alone will 404
under Vite dev, since Vite doesn't run the SPA-fallback logic Flask does).

## Building the frontend

```powershell
cd frontend
npm run typecheck
npm run build
```

`npm run typecheck` runs `tsc -b --pretty false` — this also type-checks
`app/contracts.fixture.ts`, the cross-feature API-contract canary (see
[`../architecture/FRONTEND_ARCHITECTURE.md`](../architecture/FRONTEND_ARCHITECTURE.md)).
`npm run build` outputs hashed assets to `frontend/dist/assets/`.

## CRITICAL — restart Flask after every `npm run build`

WhiteNoise indexes `frontend/dist/assets` once, at Flask process startup.
If you rebuild the frontend while a Flask process is still running, that
process may keep serving the previous build's asset hashes, or 404 on the
new ones — either way, the browser can render a blank page. **Always
restart the Flask process after `npm run build` before doing any browser
QA against `:5000`.** Full diagnosis steps:
[`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) "White page after build."

This does not apply to `npm run dev` (Vite) — that server hot-reloads and
needs no restart.

## Typical loop for a full-stack change

1. `cd backend && ..\.venv\Scripts\python.exe app.py` (leave running).
2. `cd frontend && npm run dev` (leave running) — do UI iteration here,
   against `:5173`.
3. Before calling it done: `npm run typecheck && npm run build`, then kill
   and restart the Flask process, then re-verify against `:5000` (the real
   production-shaped path) at least once.
4. Backend-only change: `python -m compileall -q .` from `backend/`, and
   run relevant tests per [`TESTING.md`](TESTING.md) — never the full
   destructive suite against an unconfirmed database.

## Validation commands (safe, non-destructive)

```powershell
cd backend
..\..\.venv\Scripts\python.exe -m compileall -q .
cd ..\frontend
npm run typecheck
npm run build
```

For anything that touches the database, see
[`TESTING.md`](TESTING.md) and
[`DATABASE_MIGRATIONS.md`](DATABASE_MIGRATIONS.md) before running.
