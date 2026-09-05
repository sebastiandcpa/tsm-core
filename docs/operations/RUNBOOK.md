# TSM Core — Runbook

> Status: CURRENT · Operational checklist, cross-linking the detailed docs
> rather than repeating them. Last verified: 2026-09-04.

## Start locally

1. Backend: `cd backend && ..\.venv\Scripts\python.exe app.py` (port 5000).
2. Frontend dev server (optional, for UI iteration):
   `cd frontend && npm run dev` (port 5173, proxies to 5000).
3. Full detail: [`LOCAL_DEVELOPMENT.md`](LOCAL_DEVELOPMENT.md).

## Build frontend

```
cd frontend && npm run typecheck && npm run build
```
Then **restart the Flask process** — see next section.

## Restart backend (mandatory after every frontend build)

Kill the running `app.py` process and start it again. This is not optional
— see [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) "White page after `npm run
build`" for why.

## Smoke test after restart

1. `curl -sI http://127.0.0.1:5000/` → expect `200`.
2. `curl -sI http://127.0.0.1:5000/assets/<current-hash>.js` → expect
   `200 text/javascript` (get the current hash from
   `frontend/dist/index.html`).
3. `curl -sI http://127.0.0.1:5000/health/live` → expect `200`.
4. `curl -sI http://127.0.0.1:5000/health` → expect `200` (proves DB
   connectivity too).
5. Open a real browser tab, log in, confirm the Dashboard renders with data.

## Check API

`GET /api/v1/auth/me` should return `{authenticated:true,...}` once logged
in. Spot-check one real data endpoint per module you touched — full catalog
in [`../api/API_OVERVIEW.md`](../api/API_OVERVIEW.md).

## Migration safety

Never run `flask db upgrade` or `pytest -q` against a `DATABASE_URL` you
haven't personally confirmed is disposable/local. See
[`DATABASE_MIGRATIONS.md`](DATABASE_MIGRATIONS.md) and
[`TESTING.md`](TESTING.md).

## Deploy preparation

See [`DEPLOYMENT.md`](DEPLOYMENT.md) — no active deployment target is
evidenced in this repository today; treat any deployment as a from-scratch
exercise against that checklist, not a routine redeploy.

## Rollback principles

No automated rollback exists. Keep the previous image/commit available;
migrations in this codebase are additive by convention (nothing is dropped
without a documented backfill/approval cycle per the Operating Model), which
generally makes rolling back the app without rolling back the schema safe —
verify this per-release, it is a convention, not an enforced guarantee.

## Logs

Structured logging is configured via `backend/utils/logging_config.py`.
Gunicorn/container logs are the first place to look for a 500 traceback
(server-side only — `/api/v1` never returns a traceback to the client, see
[`../api/ERROR_CONTRACTS.md`](../api/ERROR_CONTRACTS.md)).

## Common failure paths (quick index)

| Symptom | See |
|---|---|
| Blank/white page | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §1 |
| Module/import errors on backend start | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §2 |
| "Can't find app.py" | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §3 |
| Static asset 404/wrong type | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §4 |
| Everything on Dashboard reads zero | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §7 — usually real data, not a bug |
| Docker daemon errors | [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) §6 |
