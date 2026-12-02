# TSM Core — Cloud Readiness Gaps

> Status: CURRENT · Written 2026-09-04 as part of the Azure production-
> readiness mission (PROD-READY-MASTER). Prioritized like
> [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md):
> **P0** blocks a safe first deployment, **P1** should land in the first
> production week, **P2** is later hardening.

## P0 — before deployment

None. Every gap that would have blocked a first deployment to a temporary
Azure hostname was either already solved in prior work on this branch (the
`/assets/*` WhiteNoise-staleness fix, the full health-endpoint pair, the
hardened `Dockerfile`/CI) or fixed directly in this mission (login rate
limiting). See the final report's VERDICT.

## P1 — first production week

| Gap | Risk | Remediation | Requires code? | Requires Azure? | Requires product-owner decision? |
|---|---|---|---|---|---|
| `RATELIMIT_STORAGE_URI=memory://` only correct for exactly 1 replica | Scaling past 1 replica silently multiplies the effective rate limit on login and photo-report generation | Provision Redis (Azure Cache for Redis or any reachable Redis), set `RATELIMIT_STORAGE_URI=redis://…` | No (the `redis` package is already a dependency; Flask-Limiter reads the URI from config) | Yes, if choosing Azure Cache for Redis | Provider choice — see [`CLOUD_COST_GUARDS.md`](CLOUD_COST_GUARDS.md) |
| ~~No `Content-Security-Policy` header~~ — **closed 2026-09-24** | — | Done: `backend/utils/security_headers.py` builds the policy from the SPA's real sources and `app.py` publishes it. `script-src` has no `'unsafe-inline'`; the built page's one inline script is authorized by hash. Roll out with `CSP_REPORT_ONLY=True` first if you want browser-console evidence before enforcing | — | No | No |
| Public landing at `tsmcore.com` cannot be indexed | The landing's `canonical`, `description` and `og:*` tags are nullified by the workspace-wide `X-Robots-Tag: noindex` and `robots.txt Disallow: /`, so the public page returns nothing in search | Backend support landed 2026-09-24 and is **opt-in**: set `PUBLIC_LANDING_HOST=tsmcore.com` in the production environment. Unset, behavior is unchanged | No (done) | No — one env var | **Yes** — opening a domain to search engines is the product owner's call |
| ~~Legacy blueprints return HTML on 403, not JSON~~ — **closed 2026-09-24** | — | Done exactly as prescribed: `app.py` registers `403`/`404`/`405` (and `500`) handlers that return JSON when `_expects_json_response()` and leave the browser's HTML path untouched. The regression pass this asked for was run (full backend suite, before/after against the same HEAD) | — | No | No |
| No automated CD from CI to Azure | Every deployment today would be manual | The workflow skeleton at [`.github/workflows/deploy-azure.yml`](../../.github/workflows/deploy-azure.yml) exists but is `workflow_dispatch`-only and unwired to real secrets | No (skeleton exists) | Yes — needs OIDC federated credential + resource names | Yes — which environment(s) it's allowed to target |
| Backup/restore procedure is documented but never executed against a real disposable copy in this environment | Unverified restore procedure is a false sense of safety | Run the existing [`../BACKUP_RESTORE.md`](../BACKUP_RESTORE.md) restore-test procedure once against a real (non-production) database after the provider is chosen | No | Depends on provider | No |

## P2 — later hardening

| Gap | Risk | Remediation | Requires code? | Requires Azure? | Requires product-owner decision? |
|---|---|---|---|---|---|
| No `ALLOWED_HOSTS`-style Host-header allowlist | One Host-dependent behavior now exists (the landing's indexability, see P1 above). A forged `Host` only removes a `noindex` hint from a response the caller already fetched — no authentication, authorization or data effect | Add an allowlist if Host-derived behavior ever reaches authorization or data scoping | Yes, if ever needed | No | No |
| Attendance ingest token travels in a URL | `POST /api/v1/attendance/events/hook/<token>` puts the device credential in the path because the DS-K1T342's "HTTP Listening" screen has no header field. **The application log leak is fixed** (2026-09-24 — the path parameter is redacted before logging, see `backend/utils/logging_config.py`), but the token still traverses TLS-terminating proxies' own access logs, which this repo does not control | Prefer the header form wherever the firmware allows it; rotate the device token if a proxy log is suspected. A structural fix means a firmware or terminal-model change | No | No | Yes — operational choice |
| No staging environment | Every deployment's first real test is production | Stand up a second Container App / environment once production has run stably for a period | No | Yes | Yes — cost and process |
| **Resolved (verified 2026-12-02: full backend suite green, 1,985 passed).** 20 pre-existing failing backend tests (legacy Jinja-page contracts: `/catalogo-ot`, `/seguimiento/*`, `/produccion/*`, `/admin/*` forms) | None are security- or deployment-relevant; they test pages removed in the React cutover | Classify each per `CLAUDE.md`'s test-debt categories (`RETIRE_OBSOLETE_CONTRACT` vs `MIGRATE_*`) and either delete or rewrite against the current contract | Yes, test-only | No | No — but CLAUDE.md explicitly assigns this to a separate, later mission ("B. Repair/migrate legacy tests"); not touched here by design |
| Azure Container Registry vs. GitHub Container Registry | Neither blocks deployment | Decide once private-networking or geo-replication needs actually appear | No | Yes | Yes |
| No Application Insights / distributed tracing | Structured stdout logs already carry request IDs and durations, sufficient for a first deployment | Add only with an evidenced diagnosis need | No | Yes | Yes |

## Explicitly not a gap

- **Health endpoints** — `/health/live` and `/health` both exist, are
  non-mutating where required, and are test-covered.
- **Asset serving** — the `send_from_directory`-based `/assets/<path:filename>`
  route reads the filesystem per-request; no startup-time indexing
  staleness is possible. Regression-tested.
- **Destructive startup behavior** — verified absent by
  `test_secret_key_has_no_source_fallback`.
- **Secrets in the image or git history at HEAD** — `.gitignore`/
  `.dockerignore` both exclude every real secret pattern; `.env.example`/
  `.env.container.example` (the only tracked env files) contain placeholders
  only. See the final report's GIT / REPOSITORY SANITY note about the one
  stray tracked file found (`antigravity-claude-wip-before-recovery.patch`)
  — a large stray diff artifact, not a secret, but worth the product owner's
  attention.
