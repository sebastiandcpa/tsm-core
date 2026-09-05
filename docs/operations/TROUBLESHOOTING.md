# TSM Core — Troubleshooting

> Status: CURRENT · Every issue below was actually encountered and diagnosed
> in this repository (this session or the one whose findings are recorded in
> `IMPLEMENTATION_GAPS.md` OPS-01/OPS-02) — not generic filler.

## White page after `npm run build` (the most common incident)

**Symptom:** browser shows a blank page; console shows something like
`Refused to apply style … MIME type ('text/html')` or `Failed to load
module script … MIME type of "text/html"`.

**Root cause:** WhiteNoise indexes `frontend/dist/assets` **once, at Flask
process startup**. Two distinct triggers produce the same symptom:

1. Flask started **before** `frontend/dist/assets` existed at all — the
   `if _REACT_ASSETS.is_dir():` check in `app.py` failed, so WhiteNoise
   never mounted for that prefix. Every `/assets/*` request then falls
   through to the SPA catch-all route, which returns `index.html` (`200
   text/html`) for a JS/CSS request — the browser correctly refuses to
   execute/apply it.
2. Flask has been running for a while, and `npm run build` ran again since
   — the currently-served `index.html` references *new* hashed filenames,
   but the long-lived WhiteNoise mount may still be serving (or failing to
   find) the *old* ones, or vice versa depending on version-specific
   caching behavior.

**Fix (always):** restart the Flask process. This is the entire fix — no
code change is required for normal operation.

**Diagnostic sequence, in order:**

1. Confirm the build actually happened: `ls frontend/dist/assets` — do the
   hashed filenames look freshly modified?
2. Confirm what `index.html` currently references: `cat frontend/dist/index.html`
   — note the exact `index-<hash>.js`/`.css` filenames.
3. Hit the asset directly and check status + content-type:
   ```bash
   curl -sI http://127.0.0.1:5000/assets/index-<hash>.js
   ```
   Expect `200` and `Content-Type: text/javascript`. A `200 text/html` or a
   `404` both confirm this exact issue.
4. Restart the Flask process. Re-run step 3 — it should now return
   `200 text/javascript`/`200 text/css` correctly.
5. Hard-reload the browser tab (cached `index.html` referencing stale
   hashes can otherwise reproduce a *different* symptom after step 4).

**This is exactly why every operational doc in this repository repeats
"restart Flask after every `npm run build`"** — it is not boilerplate
caution, it is the single most-repeated real incident in this project's
session history.

## Flask module not found / import errors on startup

**Symptom:** `ModuleNotFoundError` for a package listed in
`requirements.txt`, or Flask itself not found.
**Cause:** wrong Python interpreter, or the virtualenv isn't activated.
**Fix:** confirm you're running `..\.venv\Scripts\python.exe app.py` (or the
activated venv's `python`), not a system Python. `pip install -r
backend/requirements-dev.txt` if a dev-only dependency is missing.

## "app.py not found" / running from the wrong directory

**Cause:** there is **no** root-level `app.py`, `controllers/`, `models/`,
etc. — the F1-era repository layout had a root `backend`-equivalent; the
current one does not. Everything backend-related lives under `backend/`.
**Fix:** `cd backend` before running `python app.py`, `flask db upgrade`,
`pytest`, or `compileall`. All of these commands assume `backend/` as the
working directory (relative `static/` mount, pytest `rootdir` via
`backend/pytest.ini`, Alembic `script_location`).

## Static assets 404 or wrong MIME type outside the "just rebuilt" case

**Check, in order:**
1. `backend/static/` — is the file actually there? This mount is separate
   from `frontend/dist/assets` (see [`../diagrams/containers.md`](../diagrams/containers.md)).
2. `frontend/dist/assets/` — does the filename in the request match a real
   file? A stale browser tab can request an old hash that no longer exists
   after a fresh build.
3. Confirm you're hitting Flask (`:5000`), not the Vite dev server
   (`:5173`) with a URL that only makes sense on the other one — `/` 404s
   under Vite dev (no SPA-fallback logic there), while `/assets/*` under
   Vite dev is served by Vite itself, not WhiteNoise.

## Database safety — do not run destructive pytest against an unknown `DATABASE_URL`

**Symptom to avoid, not fix:** `pytest -q` silently wipes and recreates
every table in whatever database `DATABASE_URL` (or `TEST_DATABASE_URL`)
currently points to (`backend/tests/conftest.py`). If that happens to be a
shared or production-adjacent database (e.g. Neon), this is data loss.
**Prevention:** always confirm the resolved URL is a disposable local/CI
database before running the full suite; when unsure, run
`pytest --collect-only -q` instead (safe, no DB touch) — see
[`TESTING.md`](TESTING.md).

## Migration offline-mode limitation

If a specific Alembic revision uses `sa.inspect(...)` against a live
connection rather than working from static metadata, it cannot run in
Alembic's `--sql` (offline, no-DB) generation mode. Verify per-migration
before relying on offline SQL generation for a new revision — this was
flagged as a known limitation in an earlier gaps audit; re-check the
specific file before assuming it still applies to new revisions.

## Docker daemon unavailable

**Symptom:** `docker build`/`docker compose` commands fail with a
connection error to the Docker daemon.
**Fix:** this is a local environment issue (Docker Desktop not running, or
not installed) — not a TSM Core code problem. Confirm `docker info`
succeeds before attempting any image build. The CI `docker` job runs on
GitHub-hosted runners with Docker pre-available, so a local daemon issue
will not reproduce there.

## "Everything on the Dashboard reads zero" — not a bug

Seen once already this session as a false alarm: if every active OT has
`packing_lists: 0`, every downstream metric (physical progress, kg
advanced, per-process breakdown, supply counts) will honestly compute to
zero or an empty array. This is correct behavior, not a bug — see
[`../product/KPI_AND_PROGRESS_DEFINITIONS.md`](../product/KPI_AND_PROGRESS_DEFINITIONS.md)
§5 before "fixing" it. Verify against the live `/api/v1/dashboard` response
before assuming a calculation is broken.
