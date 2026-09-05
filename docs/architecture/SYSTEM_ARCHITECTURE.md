# TSM Core — System Architecture

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `backend/app.py`, `frontend/vite.config.ts`, `Dockerfile`,
> `.github/workflows/ci.yml`
>
> This is the **runtime-shape authority**. For layer-internal detail see
> [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md) and
> [`FRONTEND_ARCHITECTURE.md`](FRONTEND_ARCHITECTURE.md). For deployment
> targets see [`DEPLOYMENT_ARCHITECTURE.md`](DEPLOYMENT_ARCHITECTURE.md).
> C4 diagrams: [`../diagrams/system-context.md`](../diagrams/system-context.md),
> [`../diagrams/containers.md`](../diagrams/containers.md).

## One-line shape

```
Browser → React SPA (built, static) → /api/v1 (JSON) → Flask → services/read models → SQLAlchemy → PostgreSQL
```

React is the **only** visible frontend. `backend/templates/` does not exist;
no controller calls `render_template`. This confirms the "React-only
cutover" described in `CLAUDE.md` is real, not aspirational — verified by
absence, not by a changelog entry.

## Runtime request flow

1. Browser requests `/` or any deep link (`/dashboard`, `/orders/42`, …).
2. Flask's catch-all route (`app.py`, `GET /` and `GET /<path:path>`) serves
   `frontend/dist/index.html` for `/` unconditionally, and for any other path
   **only if it matches an explicit allow-list regex** of known React Router
   client routes (`login`, `dashboard`, `orders(...)`, `production(...)`,
   `warehouse`, `reports`, `profile`, `settings`). Anything else → real 404.
3. The served `index.html` references hashed asset files
   (`/assets/index-<hash>.js`, `/assets/index-<hash>.css`).
4. **WhiteNoise**, mounted over `frontend/dist/assets` at Flask process
   startup, serves those asset requests directly — before Flask's own URL
   dispatch even runs — with correct `Content-Type` (`text/javascript`,
   `text/css`).
5. Once loaded, the SPA calls `/api/v1/*` for all data. Every `/api/v1` route
   is CSRF-exempt (`csrf.exempt(api_v1_bp)`, `app.py`) since it's a
   same-origin fetch API, not a form post, and auth is a session cookie plus
   the app's own permission decorator, not a CSRF token.
6. Flask controllers validate input/permission, call a service or read model,
   which uses SQLAlchemy against PostgreSQL, and return JSON.
7. A handful of routes bypass JSON: two serve binary files (`send_file` for
   tracking photos/documents) and the SPA shell routes serve HTML.

## Why WhiteNoise + Flask startup order matters operationally

**This is the single most-recurring operational incident in this project's
history and deserves its own callout here, not just in Troubleshooting.**
WhiteNoise indexes `frontend/dist/assets` **once, at Flask process
startup** (`app.py`: `if _REACT_ASSETS.is_dir(): app.wsgi_app =
WhiteNoise(...)`). Two distinct failure modes follow from this:

- **If Flask starts before `frontend/dist/assets` exists at all**, the
  `is_dir()` check fails, WhiteNoise never mounts, and `/assets/*` requests
  fall through to the SPA catch-all route, which returns `index.html` with
  `200 text/html` for a JS/CSS request — the browser refuses to execute/apply
  it (`Refused to apply style… MIME type ('text/html')`), and the page
  renders a blank `<div id="root">`.
- **If Flask started fine, but `npm run build` runs again later while the
  same Flask process keeps running**, WhiteNoise's mount already happened
  against the *old* directory listing. Depending on the WhiteNoise version's
  caching behavior, requests for the *new* build's hashed filenames can 404
  even though the files exist on disk, while the *old* hashed filenames
  (which the running `index.html` no longer references, since a fresh build
  changed them) may still 200. **The fix in both cases is the same: restart
  the Flask process after every `npm run build`.** See
  [`../operations/TROUBLESHOOTING.md`](../operations/TROUBLESHOOTING.md) for
  the exact diagnostic sequence.

This is an **operational characteristic**, not a business rule — do not
confuse it with anything in `docs/product/`.

## Components

| Component | Technology | Where |
|---|---|---|
| SPA | React 19 + TypeScript + Vite | `frontend/src/` → built to `frontend/dist/` |
| Static asset serving | WhiteNoise (mounted twice: once for `backend/static/` at `prefix='static/'`, once for `frontend/dist/assets` at `prefix='assets/'`) | `backend/app.py` |
| API boundary | Flask blueprints, JSON only | `backend/controllers/*.py` — see [`API_ARCHITECTURE.md`](API_ARCHITECTURE.md) |
| Session/auth | Flask-Login, server-side session cookie | `backend/utils/auth.py` |
| ORM | SQLAlchemy (Flask-SQLAlchemy) | `backend/models/*.py` |
| Migrations | Alembic via Flask-Migrate | `backend/migrations/` |
| Database | PostgreSQL 14+ | external, `DATABASE_URL` |
| Rate limiting | Flask-Limiter (+ redis dependency present) | `backend/app.py` (`/health*` explicitly exempt; photo-report POST explicitly limited) |
| File storage (photos/documents) | Google Drive, via `google-api-python-client` | `backend/services/photo_report_builder.py`, `documentos_seguimiento_controller.py` |
| WSGI server (production) | Gunicorn | `Dockerfile` CMD |
| Container | Docker, multi-stage (Node build → Python runtime) | `Dockerfile`, `compose.yaml` |
| CI | GitHub Actions: frontend (typecheck/build/audit), backend (compileall/migrate/pytest/pip-audit/gitleaks), docker (build + migrate + smoke test) | `.github/workflows/ci.yml` |

## Legacy coexistence (real, not hypothetical)

Two HTTP surfaces exist simultaneously and are both live: the canonical
`/api/v1/*` (20 routes, all JSON, all documented in
[`API_ARCHITECTURE.md`](API_ARCHITECTURE.md)) and a set of pre-cutover
JSON endpoints under `/api/produccion/*`, `/api/mes/*`, `/api/seguimiento/*`,
`/api/mensajes/*`, `/catalogo-ot/*`, `/reporte/api/*` (42 routes across 5
blueprints). **The legacy endpoints were never deleted** — only the Jinja
templates and client-side JS that used to call them were. Two of them are
still actively called by the current React app (`PUT
/api/mes/almacen/componentes/<id>/estado` for Warehouse, `GET
/reporte/api/fotos/<id>` for the photo report dialog); the rest are reachable
by any authenticated client that knows the contract, but nothing in the
current UI calls them. See Gap P2-02 in
[`IMPLEMENTATION_GAPS.md`](TSM_CORE_IMPLEMENTATION_GAPS.md).

## Deployment target

Container-based (Docker + Gunicorn), with `/health/live` (process liveness,
no DB) and `/health`/`/health/ready` (DB readiness, runs `SELECT 1`) as the
two health surfaces. Azure Container Apps is named in `README.md` as a
**future** target — no evidence of an active Azure deployment exists in this
repository (no Azure-specific config, no deployment workflow beyond the
local/CI Docker build). See
[`DEPLOYMENT_ARCHITECTURE.md`](DEPLOYMENT_ARCHITECTURE.md).
