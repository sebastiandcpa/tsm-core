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
| No `Content-Security-Policy` header | Reduced defense-in-depth if a script-injection vector is ever found | Enumerate the SPA's real script/style/image/connect sources and add a CSP `after_request` header | Yes, small | No | No — implementation detail, but should be reviewed once written since an overly strict policy can silently break the SPA |
| Legacy blueprints return HTML on 403, not JSON | A JSON API client hitting a legacy (non-`/api/v1`) route on a permission failure gets an unparseable HTML body | Register `@app.errorhandler(403)` returning JSON when `_expects_json_response()` | Yes, small, but touches every legacy blueprint's expected contract — needs its own regression pass | No | No |
| No automated CD from CI to Azure | Every deployment today would be manual | The workflow skeleton at [`.github/workflows/deploy-azure.yml`](../../.github/workflows/deploy-azure.yml) exists but is `workflow_dispatch`-only and unwired to real secrets | No (skeleton exists) | Yes — needs OIDC federated credential + resource names | Yes — which environment(s) it's allowed to target |
| Backup/restore procedure is documented but never executed against a real disposable copy in this environment | Unverified restore procedure is a false sense of safety | Run the existing [`../BACKUP_RESTORE.md`](../BACKUP_RESTORE.md) restore-test procedure once against a real (non-production) database after the provider is chosen | No | Depends on provider | No |

## P2 — later hardening

| Gap | Risk | Remediation | Requires code? | Requires Azure? | Requires product-owner decision? |
|---|---|---|---|---|---|
| No `ALLOWED_HOSTS`-style Host-header allowlist | Theoretical Host-header-dependent behavior if any is ever added; nothing currently depends on it | Add an allowlist only if/when a Host-header-dependent feature is introduced | Yes, if ever needed | No | No |
| No staging environment | Every deployment's first real test is production | Stand up a second Container App / environment once production has run stably for a period | No | Yes | Yes — cost and process |
| 20 pre-existing failing backend tests (legacy Jinja-page contracts: `/catalogo-ot`, `/seguimiento/*`, `/produccion/*`, `/admin/*` forms) | None are security- or deployment-relevant; they test pages removed in the React cutover | Classify each per `CLAUDE.md`'s test-debt categories (`RETIRE_OBSOLETE_CONTRACT` vs `MIGRATE_*`) and either delete or rewrite against the current contract | Yes, test-only | No | No — but CLAUDE.md explicitly assigns this to a separate, later mission ("B. Repair/migrate legacy tests"); not touched here by design |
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
