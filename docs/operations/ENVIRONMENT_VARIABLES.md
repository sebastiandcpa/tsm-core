# TSM Core — Environment Variable Reference

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `backend/app.py`, `backend/extensions.py`,
> `backend/controllers/*.py`, `.env.example`, `.env.container.example`
>
> This is the canonical, per-variable reference. `.env.example` (development)
> and `.env.container.example` (container/production) carry the same
> variables with different defaults — copy one of them, never commit the
> copy. Nothing in this document is a real value; every example is a
> placeholder.

## Core application

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `FLASK_APP` | Yes | Entry module for Flask CLI (`flask db upgrade`, etc.) | No | `app.py` | Same |
| `FLASK_DEBUG` | No | Enables Werkzeug's debugger/reloader when running `python app.py` directly | No | `True` | Must be `False` (Gunicorn ignores it, but never leave it `True` in any shared environment) |
| `APP_ENV` | Yes | Switches production-only checks (`SECRET_KEY` length, `SESSION_COOKIE_SECURE` default, HSTS header, optional startup DB check) | No | `development` | `production` |
| `SECRET_KEY` | **Yes, hard fail without it** | Flask session/CSRF signing key | **Yes** | 32+ char placeholder in `.env.example` (never a real value) | Random, ≥32 characters, unique per environment, injected as a platform secret — never committed |
| `DATABASE_URL` | **Yes, hard fail without it** | SQLAlchemy connection string, application role | **Yes** | Local/dev Postgres | Managed secret; `sslmode=require` for any non-local database |
| `MIGRATIONS_DATABASE_URL` | Yes for `flask db upgrade` | Direct Postgres connection, owner role, used by Alembic and backup/restore | **Yes** | Same shape as `DATABASE_URL` | Managed secret, distinct role from the app's `DATABASE_URL` where the provider supports it |

## Product / organization identity

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `PRODUCT_NAME` | No | Displayed product name | No | `TSM Core` | Usually unchanged |
| `PRODUCT_TAGLINE` | No | Displayed tagline | No | `Technology for Smart Manufacturing` | Usually unchanged |
| `PRODUCT_DOMAIN` | No | Canonical product URL shown in the UI | No | `https://tsmcore.com` | Set to the real deployed domain once known |
| `ORGANIZATION_NAME` | No | Deployment-specific customer/org label | No | empty | Optional |
| `ORGANIZATION_LOGO_FILENAME` | No | Logo filename served from `backend/static/` | No | empty | Optional |
| `ORGANIZATION_WEBSITE` | No | Deployment-specific org link | No | empty | Optional |
| `ORGANIZATION_CONTACT` | No | Deployment-specific contact info | No | empty | Optional |

## Session, cookies, CSRF, proxy

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `SESSION_COOKIE_SECURE` | No | Marks the session cookie HTTPS-only | No | `False` (plain HTTP local dev) | `True` — required behind real HTTPS |
| `SESSION_LIFETIME_HOURS` | No | Session/CSRF token lifetime | No | `10` | Tune to org policy; also drives `WTF_CSRF_TIME_LIMIT` |
| `WTF_CSRF_SSL_STRICT` | No | Enforces HTTPS-origin checks for CSRF-protected (non-`/api/v1`) form posts | No | `False` | `True` |
| `TRUST_PROXY_HOPS` | No | Number of reverse-proxy hops `ProxyFix` trusts for `X-Forwarded-*` headers | No | `0` (dev, no proxy) | `1` for a single reverse proxy/ingress (e.g. Azure Container Apps' own ingress) in front of the container |
| `MAX_CONTENT_MB` | No | Global max request body size | No | `50` | Keep unless a specific upload profile requires more |

## Database pool

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `DB_POOL_SIZE` | No | SQLAlchemy engine pool size | No | `5` | Lower for small deployments (`.env.container.example` uses `3`) — must fit the target Postgres's max connections across all replicas |
| `DB_MAX_OVERFLOW` | No | Extra connections beyond pool size | No | `5` | `2` in the container example; same connection-budget caveat |
| `CHECK_DATABASE_ON_STARTUP` | No | When `True` **and** `APP_ENV=production`, runs `SELECT 1` at process start and refuses to boot if it fails | No | `False` | `True` recommended — fails fast on misconfigured secrets instead of serving traffic that will 503 on first real request |

## Rate limiting

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `RATELIMIT_STORAGE_URI` | No | Flask-Limiter backend | No | `memory://` | `memory://` is **only correct for a single running replica** — see [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md). A shared store (Redis) is required before scaling past 1 replica; the `redis` package is already a backend dependency. |
| `LOGIN_IP_RATE_LIMIT` | No | Per-IP limit applied to `POST /api/v1/auth/login` (`LOGIN_RATE_LIMIT` remains a compatibility alias) | No | `5 per minute` | Keep or tighten |
| `MFA_REQUIRED_FOR_ADMINS` | No | `true` forces administrators to enroll a TOTP second factor before using the app (TSM-SEC-004) | No | off | Turn on only after every administrator enrolled from Perfil > Contraseña |
| `LOGIN_USERNAME_RATE_LIMIT` | No | Per normalized username + client address login limit | No | `10 per 15 minutes` | Requires shared storage when using multiple replicas |
| `PASSWORD_RESET_IP_RATE_LIMIT` | No | Per-IP password-reset request limit | No | `5 per hour` | Requires shared storage when using multiple replicas |
| `PASSWORD_RESET_USERNAME_RATE_LIMIT` | No | Per-normalized-username password-reset request limit | No | `3 per hour` | Requires shared storage when using multiple replicas |
| `REPORT_RATE_LIMIT` | No | Rate limit applied to photo-report generation | No | `3 per minute` | Keep or tighten |

## Google Drive (photos/documents — optional feature)

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `GOOGLE_CREDENTIALS` | One of `GOOGLE_CREDENTIALS` / `GOOGLE_CREDENTIALS_BASE64` / the split fields below, only if photo/document features are used | Full service-account JSON, single line | **Yes** | empty | Managed secret |
| `GOOGLE_CREDENTIALS_BASE64` | Alternative to `GOOGLE_CREDENTIALS` | Base64-encoded service-account JSON (for platforms that mangle raw JSON env values) | **Yes** | empty | Managed secret |
| `GOOGLE_SERVICE_ACCOUNT_PROJECT_ID`, `GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `GOOGLE_SERVICE_ACCOUNT_TOKEN_URI` | Alternative split-field form | Same credential, split across fields | `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` is **Yes**; the rest are identifiers, not secret | empty | Managed secret for the private key field |
| `GOOGLE_DRIVE_USER_CREDENTIALS` | Optional personal Drive connection | OAuth authorized_user JSON with client_id, client_secret and refresh_token; takes priority over the service account; consent must grant the Drive scope for the configured existing folders | **Yes** | empty | Managed secret; never frontend or Git |
| `DRIVE_PARENT_FOLDER_ID`, `DRIVE_PARENT_FOLDER_ID_2025`, `DRIVE_PARENT_FOLDER_ID_2026` | Only if photo/document features are used | Target Drive folder(s) | No (identifier, not a credential) | `replace-me` | Real folder ID |
| `AUTO_REPAIR_PRODUCTION_SCHEMA` | No | Legacy schema self-heal flag | No | `false` | Leave `false` unless explicitly diagnosing a schema-capability issue |

## Upload / report limits

All of the following are No/No (not required, not secret) tuning knobs with safe defaults already set in both example files; production values are typically unchanged unless a specific incident (oversized upload, slow report generation) motivates a change: `MAX_TRACKING_PHOTO_UPLOAD_BYTES`, `MAX_TRACKING_DOCUMENT_UPLOAD_BYTES`, `MAX_IMPORT_COMPONENTS`, `MAX_MESSAGE_LENGTH`, `MAX_TRACKING_PHOTOS`, `MAX_TRACKING_DOCUMENT_BYTES`, `MAX_REPORT_IMAGES`, `MAX_REPORT_LOCAL_IMAGES`, `MAX_REPORT_IMAGE_BYTES`, `MAX_REPORT_TOTAL_BYTES`, `MAX_REPORT_LOCAL_TOTAL_BYTES`, `MAX_REPORT_IMAGE_PIXELS`, `MAX_REPORT_TEXT_LENGTH`, `REPORT_WORKERS`, `ALLOW_PARTIAL_DRIVE_FOLDER_MATCH`, `PHOTO_COUNT_CACHE_TTL`, `PHOTO_COUNT_CACHE_MAX_ITEMS`.

Capacity knobs added for concurrent use (defaults are the recommended production values):

- `MAX_CONCURRENT_REPORTS` (`2`): photo reports built at once. Two reports with `REPORT_WORKERS=3` measured ~760 MB; the next request waits `REPORT_SLOT_WAIT_SECONDS` (`30`) and then receives `429 REPORTS_BUSY`. Raise only together with container memory.
- `REPORT_SOURCE_SIZE` (`1600`): longest side, in pixels, of the Drive rendition used for each report photo (the report is rendered at 800 px). `0` downloads the original photograph as before.
- `DASHBOARD_ANALYTICS_TTL_SECONDS` (`30`): requests for the same dashboard period within this window share one calculation. `0` disables it.
- `DRIVE_THUMBNAIL_CACHE_TTL` (`43200`), `DRIVE_THUMBNAIL_CACHE_MAX_ITEMS` (`600`), `DRIVE_THUMBNAIL_CACHE_MAX_ENTRY_BYTES` (`262144`): in-process cache of gallery thumbnails; worst case ~150 MB.

## Validation toggles

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `REQUIRE_IMPORT_VERSION` | No | Enforces optimistic-concurrency version on Packing List import | No | `True` | Keep `True` |
| `REQUIRE_COMPONENT_VERSION` | No | Enforces optimistic-concurrency version on component updates | No | `True` | Keep `True` |

## Logging

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `LOG_LEVEL` | No | `backend/utils/logging_config.py` JSON stdout log level | No | `INFO` | `INFO`; `DEBUG` only for temporary incident diagnosis, never left on |

## Container-only (Gunicorn, `Dockerfile` CMD)

| Variable | Required | Purpose | Secret? | Dev default | Production requirement |
|---|---|---|---|---|---|
| `PORT` | No | Gunicorn bind port | No | `8000` (image default) | Azure Container Apps sets/expects this via its own ingress `targetPort` — keep in sync, see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) |
| `WEB_CONCURRENCY` | No | Gunicorn worker count | No | `1` | `1` is deliberate for this app's expected load — see [`DOCKER.md`](DOCKER.md) |
| `WEB_THREADS` | No | Gunicorn threads per worker | No | `8` | Report and photo requests wait on Google Drive; 8 keeps quick requests from queueing behind them |
| `GUNICORN_TIMEOUT`, `GUNICORN_GRACEFUL_TIMEOUT`, `GUNICORN_MAX_REQUESTS`, `GUNICORN_MAX_REQUESTS_JITTER` | No | Worker timeout/recycling | No | `120`/`60`/`1000`/`100` | Keep unless a specific slow-request profile requires more |

## Never committed, never logged

`SECRET_KEY`, `DATABASE_URL`, `MIGRATIONS_DATABASE_URL`, `GOOGLE_CREDENTIALS*`, and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` must never appear in a committed file, a log line, or an error message. Verified in code: `_classify_database_error()` (`backend/app.py`) returns a fixed safe reason code (`authentication_failed`, `dns_failed`, …) and never the underlying exception text or connection string; `.gitignore`/`.dockerignore` both exclude `.env*` (except the two `*.example` files), `credentials.json`, `*service-account*.json`, `*.pem`, `*.key`, `*.p12`, `*.pfx`.
