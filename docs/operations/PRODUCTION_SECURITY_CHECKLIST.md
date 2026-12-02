# TSM Core — Production Security Checklist

> Status: CURRENT · Last verified against source: 2026-09-04, as part of the
> Azure production-readiness mission (PROD-READY-MASTER).
> Full technical detail and evidence: [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md)
> (the permission authority — this document is the deployment-facing
> checklist form of it, not a re-audit).
>
> **READY** = verified in code today, no action needed before deployment.
> **REQUIRES CONFIG** = the mechanism exists; a deployment-time value must be
> set correctly. **DEFERRED** = a real, known gap, explicitly not fixed as
> part of this mission (scope discipline — see rationale per item).

## READY

| Item | Evidence |
|---|---|
| Password hashing | Werkzeug `generate_password_hash`/`check_password_hash` used consistently for login, creation, reset, self-service change |
| Session cookie flags | `HttpOnly=True`, `SameSite=Lax` set unconditionally; `Secure` is env-driven (see REQUIRES CONFIG) |
| CSRF protection | `CSRFProtect(app)` global; `/api/v1` is deliberately exempt (SPA same-origin fetch, relies on `SameSite=Lax` + session cookie); the 5 legacy blueprints remain CSRF-protected |
| Anti-IDOR pattern | Every `/api/v1/<id>` route re-derives permission from the current session, never from a client-supplied scope; verified across orders/production/warehouse routes |
| RBAC enforcement split (frontend vs. backend) | `test_security.py::test_only_admin_can_open_user_management` proves the SPA shell renders for non-admins while the underlying `/api/v1` call still 403s — the frontend gate is cosmetic by design, the backend gate is real |
| Structured logging never exposes secrets | `_classify_database_error()` returns a fixed safe reason code, never the raw exception/connection string; verified by `test_database_error_classification_does_not_expose_details` |
| No destructive startup behavior | `db.create_all()`/`db.drop_all()` do not appear in `app.py`; verified by `test_secret_key_has_no_source_fallback` (asserts absence in source) |
| `SECRET_KEY` has no hardcoded fallback | App raises `RuntimeError` if unset; ≥32 chars enforced when `APP_ENV=production` |
| Security response headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/mic/geolocation denied) set unconditionally on every response |
| `Strict-Transport-Security` | Set when `APP_ENV=production` and the request is genuinely HTTPS (via `request.is_secure`, which depends on `ProxyFix`/`TRUST_PROXY_HOPS` correctly reading the ingress's forwarded-proto header) |
| Report/upload limits | Photo-report endpoint caps image count (BR-RPT-001) and rejects malformed image identifiers; upload size caps are env-configured, enforced application-side before any Google Drive API call |
| Login rate limiting on the real auth endpoint | `POST /api/v1/auth/login` has separate IP (`LOGIN_IP_RATE_LIMIT`, default `5 per minute`) and normalized-username-plus-address (`LOGIN_USERNAME_RATE_LIMIT`, default `10 per 15 minutes`) throttles; account-wide guessing is stopped by the persistent account lock (`ACCOUNT_LOCK_THRESHOLD`, see `docs/architecture/SECURITY_AND_RBAC.md`). The former accepts legacy `LOGIN_RATE_LIMIT` as a compatibility alias. Regression test: `backend/tests/test_mvp_hardening.py::test_api_login_is_rate_limited`. |
| Second factor (TOTP) for login | Optional per account from Perfil > Contraseña; mandatory for administrators when `MFA_REQUIRED_FOR_ADMINS=true` (off by default). Five wrong codes lock it 15 min, counted in the database. Recovery: `backend/scripts/reset_user_mfa.py`. Tests: `backend/tests/test_auth_mfa.py`. |
| `/assets/*` never falls back to the SPA shell | Fixed in a prior session on this branch (`backend/app.py`'s `react_assets` route uses `send_from_directory`, matched by Werkzeug before the catch-all). Regression tests: `test_missing_asset_returns_404_not_the_spa_shell`, `test_real_built_asset_is_served_with_correct_type`. |

## REQUIRES CONFIG (mechanism exists, deployment must set the value)

| Item | Required value | Where |
|---|---|---|
| `SECRET_KEY` | Random, ≥32 chars, unique per environment | Platform secret |
| `SESSION_COOKIE_SECURE` | `True` | Env var — `.env.container.example` already defaults this to `True` |
| `WTF_CSRF_SSL_STRICT` | `True` | Env var — same file, already `True` |
| `TRUST_PROXY_HOPS` | `1` behind exactly one reverse proxy (Azure Container Apps ingress) | Env var — verify against the actual ingress topology at deploy time; a wrong value either trusts a spoofable header or fails to see the real client |
| `DATABASE_URL` / `MIGRATIONS_DATABASE_URL` | Real credentials, `sslmode=require` | Platform secret, never committed |
| `CHECK_DATABASE_ON_STARTUP` | `True` recommended | Fails the container fast on bad DB config instead of serving traffic that will 503 |
| `RATELIMIT_STORAGE_URI` | `memory://` only while **exactly one replica** runs | See [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) — this is the hard constraint blocking horizontal scaling until a shared store (Redis) is wired up |
| Google Drive credentials | Only if photo/document features are used | Platform secret |

## DEFERRED (real gaps, not fixed in this mission — scope discipline)

| Item | Risk | Why deferred |
|---|---|---|
| ~~No `Content-Security-Policy` header~~ | — | **Closed 2026-09-24.** The policy is built in `backend/utils/security_headers.py` and published by `app.py`'s response hook, with `script-src` carrying no `'unsafe-inline'` (the one inline script is authorized by hash, read from the build). See [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md) for why `style-src`/`img-src` stay permissive, and `CSP_REPORT_ONLY=True` for a report-only rollout |
| ~~Legacy `403` responses are HTML, not JSON~~ | — | **Closed 2026-09-24.** `app.py` registers `403`/`404`/`405` handlers that answer JSON when `_expects_json_response()` and otherwise return Werkzeug's own page unchanged, plus a `500` handler that says only that a failure happened (the detail stays in the structured log with its `request_id`). `413` is deliberately excluded: the controllers with their own size/format limits already return a specific 413 body, and Werkzeug's `MAX_CONTENT_LENGTH` 413 was left alone rather than changed unasked. Covered by `backend/tests/test_json_error_contract.py`, including the half that must not change — a browser navigation still gets HTML |
| Attendance ingest token travels in the URL path | `POST /api/v1/attendance/events/hook/<token>` carries the terminal's credential in the path (the DS-K1T342's "HTTP Listening" screen has no header field). The **application** log leak is closed — `utils/logging_config.py` redacts any `token` route parameter before logging, covered by `backend/tests/test_log_redaction.py` — but the URL still passes through TLS-terminating proxies whose own access logs this repo does not control | Structurally deferred: fixing it needs firmware or a different terminal. Prefer the header form where the firmware allows it (the controller does), and reissue the device token if a proxy log is suspected |
| `ot.view` is a blanket grant, not scoped per-OT | Any user holding `ot.view` can view any OT by ID — matches current product intent (Operating Model §20.2 names per-OT scoping as aspirational), not an oversight, but worth knowing | Product decision, not a code defect — see [`../product/PRODUCT_DECISIONS_TBD.md`](../product/PRODUCT_DECISIONS_TBD.md) |
| No `ALLOWED_HOSTS`-style Host-header allowlist | Flask/Werkzeug do not validate the `Host` header by default. There is now **one** host-header-derived behavior: with `PUBLIC_LANDING_HOST` set, a request whose `Host` matches it gets no `X-Robots-Tag: noindex` on `/` and `/assets/*`, and a permissive `/robots.txt`. A forged `Host` therefore buys an attacker only the removal of a `noindex` hint from a response they already fetched — no authentication, authorization or data effect, and a crawler cannot attribute a forged-`Host` fetch to another domain | Azure Container Apps' own ingress is the actual edge; the one host-dependent behavior is non-sensitive by construction. Add an allowlist if host-derived behavior ever reaches authorization or data scoping |
| Pre-existing legacy-route test debt (20 failing tests, see final report TEST RESULTS) | None of these are `/api/v1` or security-relevant — they test removed Jinja page contracts (`/catalogo-ot`, `/seguimiento/*`, `/produccion/*`, `/admin/*` GET/POST forms) | Explicitly out of scope: CLAUDE.md assigns test-debt repair to a separate, later mission ("B. Repair/migrate legacy tests") and forbids restoring Jinja to satisfy them |

## Verdict inputs

Nothing in DEFERRED blocks a first deployment to a temporary Azure hostname
with no public custom domain and a single replica — see the final report's
AZURE TEMP-HOST READY? line. The `RATELIMIT_STORAGE_URI` constraint blocks
scaling past one replica, not the first deployment itself.
