# TSM Core — Cloud Cost Guards

> Status: INTENDED/FUTURE — no Azure resource is provisioned. This is a
> spending guardrail for whoever provisions the design in
> [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md), written before any
> resource exists so the minimum-viable footprint is decided deliberately,
> not discovered after a bill arrives.
> Last written: 2026-09-04.

Goal: the smallest infrastructure footprint that satisfies
[`PRODUCTION_READINESS_CHECKLIST.md`](PRODUCTION_READINESS_CHECKLIST.md) for
a small MES with a small, predictable user count. Every resource below is
marked so a reviewer can see at a glance what's non-negotiable versus what
inflates the bill for no evidenced benefit yet.

## REQUIRED

| Resource | Why | Cost shape |
|---|---|---|
| Azure Container Apps Environment | Hosting requirement, no substitute in this design | Environment itself has no direct charge; billed via the Container App's vCPU-seconds/GiB-seconds and requests |
| Container App (1 replica, 0.5 vCPU / 1 Gi, min=max=1) | Runs the application | Smallest practical always-on footprint — see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) sizing rationale |
| Log Analytics Workspace | Container Apps' native log destination; without it, `docs/operations/RUNBOOK.md`'s "Logs" guidance has nowhere to point in Azure | Billed per GB ingested — keep `LOG_LEVEL=INFO`, not `DEBUG`, to control volume |
| Outbound egress to PostgreSQL and Google Drive | The app's two external dependencies | Normal egress bandwidth charges only |

## OPTIONAL (real value, but not needed for a first deployment)

| Resource | Value | Recommendation |
|---|---|---|
| Azure Container Registry | Private, geo-replicated image storage, tighter Azure-native RBAC on the registry itself | Start with GitHub Container Registry (ghcr.io) instead — free for this use, already integrated with the GitHub Actions identity that builds the image. Revisit only if a private-networking requirement appears |
| Azure Database for PostgreSQL Flexible Server | Keeps the whole stack inside one cloud, simpler network path | The application already works against an external Postgres provider today (see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) "What stays external") — migrating providers is a distinct, deliberate decision with its own migration/backup plan, not a deployment prerequisite |
| Azure Front Door / Application Gateway | WAF, multi-region failover, advanced routing | No evidenced need for a small, single-region MES; Cloudflare already sits in front as DNS/registrar. Revisit only with a real multi-region or WAF requirement |
| Azure Cache for Redis | Would fix the `RATELIMIT_STORAGE_URI=memory://` single-replica constraint documented in [`CLOUD_READINESS_GAPS.md`](CLOUD_READINESS_GAPS.md) | **Becomes REQUIRED, not optional, the moment max replicas is raised above 1** — listed here as optional only because the initial recommendation is exactly 1 replica |
| Application Insights / full APM | Deeper tracing than stdout JSON logs | The app already emits structured JSON logs with request IDs and durations (`backend/utils/logging_config.py`) — sufficient for a first deployment; add APM only if a real performance-diagnosis need appears |

## AVOID INITIALLY

| Resource | Why to avoid for now |
|---|---|
| Multiple Container Apps Environments (e.g. separate staging + production environments) | No staging environment currently exists or is evidenced anywhere in this repository (`DEPLOYMENT_ARCHITECTURE.md`); adding one before a first production deployment even exists is architecture inflation. Revisit once production has run stably. |
| Azure Front Door / CDN in front of the app | See above — this app is authenticated and dynamic, not cacheable content |
| Autoscaling beyond max replicas = 1 | Blocked by the in-memory rate limiter today, and unjustified without real load evidence — see [`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md) |
| Dedicated (non-Consumption) Container Apps plan | Consumption-based billing fits a small, low-traffic MES; a dedicated plan trades cost for guaranteed capacity this workload hasn't demonstrated needing |
| Azure Key Vault, as a *new* requirement | Container Apps' own built-in secrets already satisfy "never commit a secret" for this app's current variable count; Key Vault is a reasonable future upgrade (centralized rotation, audit trail) but not a blocker for a first deployment |

## Standing guardrail

Before provisioning anything from this document, confirm with the product
owner: region, registry choice, Postgres provider/region, and an explicit
budget ceiling — all four are marked **TBD** in
[`AZURE_CONTAINER_APPS.md`](AZURE_CONTAINER_APPS.md). No resource in this
document should be created without that sign-off; this checklist bounds
*what* to ask approval for, not a substitute for asking.
