# TSM Core — Azure Container Apps Deployment Design

> Status: INTENDED/FUTURE — a design, not a deployment. Nothing described
> here has been provisioned. No Azure resource exists for TSM Core as of
> this writing (verified: no `.azure/` state, no Bicep/Terraform, no Azure
> CLI session, no Azure-specific CI step in this repository before this
> document).
> Last written: 2026-09-04. Companion: [`../architecture/DEPLOYMENT_ARCHITECTURE.md`](../architecture/DEPLOYMENT_ARCHITECTURE.md)
> (what's CURRENTLY deployable — the Docker image), [`CLOUD_COST_GUARDS.md`](CLOUD_COST_GUARDS.md),
> [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md).
>
> Every region, registry, and cost figure below is a **conservative starting
> recommendation**, not a decision. Items requiring explicit product-owner
> sign-off are marked **TBD**.

## Target shape

```
Internet
  ↓
Cloudflare DNS (registrar + DNS only, not proxied — see "Domain plan")
  ↓
Azure Container Apps ingress (HTTPS, external)
  ↓
TSM Core container (Gunicorn: 1 worker × 4 threads, this repo's Dockerfile)
  ↓
PostgreSQL (provider TBD — may remain the existing external provider; see
"What stays external")
```

## What stays external

The application's `DATABASE_URL`/`MIGRATIONS_DATABASE_URL` already point at
"an external PostgreSQL 14+ instance" ([`SYSTEM_ARCHITECTURE.md`](../architecture/SYSTEM_ARCHITECTURE.md))
— `CLAUDE.md` names Neon explicitly as a possibility. **This design does not
assume Azure Database for PostgreSQL.** Provisioning a new Azure-managed
Postgres is an **option**, not a requirement — whichever provider is chosen,
it is a product-owner decision (cost, region, existing data) and is called
out as TBD below rather than assumed. Google Drive (photo/document storage)
also stays external and unchanged.

## Resource inventory

| Resource | Status | Notes |
|---|---|---|
| Resource Group | TBD name | One group for TSM Core's Azure resources |
| Region | **TBD** | Pick for latency to the actual user base and to the chosen Postgres provider's region; not guessable from this repository |
| Log Analytics Workspace | Recommended | Container Apps' native way to query stdout/stderr JSON logs (see [`../operations/RUNBOOK.md`](RUNBOOK.md) "Logs") — required to back a Container Apps Environment with log-based diagnostics |
| Container Apps Environment | Required | One per resource group; hosts the Container App |
| Container App (`tsm-core-api`, name TBD) | Required | Single container, see sizing below |
| Container image registry | **TBD provider** | Recommend **GitHub Container Registry (ghcr.io)** initially — no extra Azure billable resource, reuses the GitHub Actions identity already building the image in CI. Azure Container Registry is an option later (private networking, geo-replication) — see [`CLOUD_COST_GUARDS.md`](CLOUD_COST_GUARDS.md) |
| PostgreSQL | **TBD provider** | Keep external (current state) unless the product owner decides to migrate to Azure Database for PostgreSQL Flexible Server |

## Compute sizing (conservative starting point)

The Dockerfile already runs Gunicorn with `--workers 1 --threads 4` by
design — this is a small MES, not a high-concurrency service (see
[`DOCKER.md`](DOCKER.md)). Starting recommendation:

- **CPU:** 0.5 vCPU
- **Memory:** 1.0 Gi
- **Min replicas: 1** — deliberately not 0. Scale-to-zero would cold-start
  Gunicorn (plus the app's own PostgreSQL connection setup) on the first
  request of a shift, which is a poor experience for an operational tool
  people open at the start of a workday. Revisit only if usage patterns
  prove otherwise.
- **Max replicas: 1** — see the constraint below before ever raising this.

These are starting numbers for a small user count, not a load-tested
conclusion; adjust with real metrics after the first deployment.

## The one real blocker to horizontal scaling

`RATELIMIT_STORAGE_URI` defaults to `memory://` (Flask-Limiter's in-process
store). `.env.container.example` already carries this exact caveat inline:
*"Correcto solo mientras exista una unica replica del contenedor"* (correct
only while a single container replica exists). With `memory://` and more
than one replica, each replica enforces the rate limit independently — the
effective limit becomes `limit × replica_count`, silently weakening
`LOGIN_IP_RATE_LIMIT`, `LOGIN_USERNAME_RATE_LIMIT`, password-reset limits, and
`REPORT_RATE_LIMIT`. **Do not set max replicas above
1 until `RATELIMIT_STORAGE_URI` points at a shared store** (Redis — already
a `backend/requirements.txt` dependency, not yet provisioned anywhere).
Tracked as a P0-before-scaling item in [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md).

## Ingress and health probes

- **Ingress:** external, HTTPS only, **target port 8000** (matches this
  repo's `Dockerfile` `EXPOSE 8000` / `PORT` default — keep the Container
  App's `targetPort` and the image's `PORT` env var in sync if either
  changes).
- **Liveness probe:** `GET /health/live` — no DB query, matches the existing
  Docker `HEALTHCHECK` target exactly (`backend/app.py`).
- **Readiness probe:** `GET /health` — runs `SELECT 1`; use this one to gate
  whether a revision receives traffic, not the liveness probe.
- Azure Container Apps holds traffic on the last healthy revision if a new
  revision's probes fail — this is the platform's built-in deployment safety
  net, and it's why both probes already exist in the application (added
  before this mission, exercised by `backend/tests/test_mvp_hardening.py`).

## Revision mode and rollback

Recommend **single revision mode** to start (one active revision at a time,
100% traffic) — simplest operational model for a small team, no need for
canary/blue-green complexity yet. Azure Container Apps still retains
previous revisions even in single revision mode, which is what makes
rollback possible without a rebuild:

```powershell
# Illustrative — do not run without a real resource group/app name
az containerapp revision list `
  --name <container-app-name> --resource-group <resource-group> -o table

az containerapp ingress traffic set `
  --name <container-app-name> --resource-group <resource-group> `
  --revision-weight <previous-revision-name>=100
```

This rolls back the **application code** instantly. It does **not** roll
back the database schema — the existing principle in
[`RUNBOOK.md`](RUNBOOK.md) and [`DEPLOYMENT.md`](DEPLOYMENT.md) still holds:
migrations in this codebase are additive by convention, which is what makes
"roll back the app, leave the schema" usually safe, but that must be
verified per release, never assumed. Never script an automated schema
downgrade.

## Environment variables and secrets

Every variable in [`ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md)
applies. In Azure Container Apps terms: values marked **Secret? Yes** become
Container Apps **secrets** (referenced by env vars via `secretRef`, stored
encrypted, never visible in `az containerapp show` output); everything else
is a plain environment variable on the Container App revision. Set
`APP_ENV=production`, `SESSION_COOKIE_SECURE=True`,
`WTF_CSRF_SSL_STRICT=True`, `TRUST_PROXY_HOPS=1` (Container Apps' own
ingress is the one hop in front of Gunicorn), and
`CHECK_DATABASE_ON_STARTUP=True`.

## Domain plan

Planned pattern (named in `README.md`, not yet registered/provisioned):

```
tsmcore.com         (registrar/root — Cloudflare Registrar, per CLAUDE.md's stack)
app.tsmcore.com     (the application itself)
```

DNS records, once a Container App exists and its Azure-generated hostname
(`<app-name>.<hash>.<region>.azurecontainerapps.io`) is known:

| Type | Name | Value | Purpose |
|---|---|---|---|
| CNAME | `app` | `<container-app-name>.<hash>.<region>.azurecontainerapps.io` | Points the custom domain at the Container App |
| TXT | `asuid.app` | The verification ID Azure generates for this custom domain (`az containerapp hostname list` / the Custom Domains blade) | Proves domain ownership to Azure before it will bind a certificate |

**Keep both records DNS-only (Cloudflare's grey cloud, not the orange
proxy).** Two independent reasons, not just a bootstrapping step:

1. Azure's managed-certificate issuance validates the domain by resolving
   DNS directly to Azure and serving its own validation challenge from the
   Container App's ingress. Cloudflare's proxy sits in front of that
   resolution and can break or complicate validation.
2. TSM Core is an authenticated, session-cookie-driven operational
   application, not a cacheable public site — proxying it through a shared
   CDN adds a second TLS hop, can interfere with cookie/header forwarding
   unless carefully configured, and provides little benefit (nothing here
   should be edge-cached). Recommend keeping DNS-only permanently, not just
   until validation completes.

The **Azure-generated hostname** (`*.azurecontainerapps.io`) is the first
real validation target after any deployment — reachable and HTTPS-secured
by Azure automatically, before any custom-domain work begins.

## TLS / HTTPS sequence

No certificate action happens until deployment day. The sequence, in order:

1. Deploy the Container App (image, env vars, secrets, ingress as above).
2. Verify the Azure-generated HTTPS hostname works: `/health/live`,
   `/health`, `/`, `/login` all 200, exactly as validated locally in this
   mission (see VALIDATION in the final report).
3. Add `app.tsmcore.com` as a custom domain on the Container App in Azure.
4. Retrieve the domain-verification TXT value Azure returns.
5. Create the Cloudflare DNS records (`CNAME app`, `TXT asuid.app`) — DNS
   only, per above.
6. Validate the domain in Azure once DNS propagates.
7. Issue/bind Azure's managed certificate for `app.tsmcore.com`.
8. Verify HTTPS on the custom domain directly (not just the generated
   hostname).
9. Test redirects, cookie behavior, and a real login on the custom domain —
   `SESSION_COOKIE_SECURE=True` and `WTF_CSRF_SSL_STRICT=True` both depend
   on the request genuinely arriving over HTTPS with `TRUST_PROXY_HOPS`
   correctly forwarding that fact from the ingress.

## CI/CD

See the workflow skeleton at
[`.github/workflows/deploy-azure.yml`](../../.github/workflows/deploy-azure.yml)
— `workflow_dispatch` only (never triggered by a push), every Azure/registry
credential referenced by name only, no real secret required to exist for
this repository's CI to stay green. Full design notes in
[`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md).

## What requires product-owner approval before any of this is executed

- Region.
- Container registry provider (ghcr.io vs Azure Container Registry).
- PostgreSQL provider/region for production (stay external vs. provision
  Azure Database for PostgreSQL).
- Actual `tsmcore.com` domain registration and Cloudflare account setup.
- Budget/cost ceiling — see [`CLOUD_COST_GUARDS.md`](CLOUD_COST_GUARDS.md).
