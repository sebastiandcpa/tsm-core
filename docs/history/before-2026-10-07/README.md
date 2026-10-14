> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Documentation Portal

> Last verified against source: 2026-09-04. This portal was built by
> auditing current code directly (routes, models, migrations, RBAC catalog,
> CI/Docker config) alongside the existing design/business documentation —
> not by trusting any single prior document. Every linked page states
> whether it is CURRENT, INTENDED, FUTURE, or MIXED at its own top.

## Start here

New to TSM Core? Read in this order:

1. [`product/PRODUCT_OVERVIEW.md`](../../product/PRODUCT_OVERVIEW.md) — what the
   product is, why the OT matters, the biggest current gap.
2. [`product/BUSINESS_GLOSSARY.md`](../../product/BUSINESS_GLOSSARY.md) —
   terminology, and the distinctions that matter (progress ≠ progress,
   assignment ≠ session ≠ event).
3. [`product/MODULE_CATALOG.md`](../../product/MODULE_CATALOG.md) — every real
   screen, what it does, what it's missing.
4. [`CURRENT_VS_INTENDED.md`](../../CURRENT_VS_INTENDED.md) — one table, every
   major capability, no ambiguity about what's real.
5. [`architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) —
   the prioritized (P0–P3) gap register, with concrete next actions.

## Product

| Doc | Answers |
|---|---|
| [PRODUCT_OVERVIEW.md](../../product/PRODUCT_OVERVIEW.md) | What is TSM Core? What is it not? |
| [BUSINESS_GLOSSARY.md](../../product/BUSINESS_GLOSSARY.md) | What does this term mean, precisely? (terminology authority) |
| [ACTORS_AND_ROLES.md](../../product/ACTORS_AND_ROLES.md) | Who uses it, and how does that map to RBAC roles? |
| [MODULE_CATALOG.md](../../product/MODULE_CATALOG.md) | What does each screen do? |
| [BUSINESS_RULES.md](../../product/BUSINESS_RULES.md) | What rules are actually enforced, and where? |
| [USE_CASE_CATALOG.md](../../product/USE_CASE_CATALOG.md) | Every real/blocked/intended use case, with flows (per-case English reference) |
| [USE_CASE_ANALYSIS.md](../../product/USE_CASE_ANALYSIS.md) | Business actor vs. system actor: criteria, misclassifications, discarded cases, discarded UML relationships |
| [USE_CASE_CURRENT.md](../../product/USE_CASE_CURRENT.md) | What a user can actually do today — and the LEGACY-ONLY surface nobody can reach |
| [USE_CASE_FUTURE.md](../../product/USE_CASE_FUTURE.md) | INTENDED / BLOCKED / FUTURE cases and their dependency order |
| [ACTOR_USE_CASE_MATRIX.md](../../product/ACTOR_USE_CASE_MATRIX.md) | Actor × case × module × status × permission × evidence |
| [ORG_CHART_DELTA_REVIEW.md](../../product/ORG_CHART_DELTA_REVIEW.md) | Second pass against the company org chart: PCP, Coordinador de Taller, Residente de Obra, Compras/Almacén/Despacho, Grating, and the org↔code contradictions |
| **[MES_SCOPE.md](../../product/MES_SCOPE.md)** | **Scope authority.** What TSM Core is, what it must never become, and the hard financial boundary |
| [MES_CAPABILITY_MAP.md](../../product/MES_CAPABILITY_MAP.md) | Every capability classified CORE NOW / CORE TARGET / EXPANSION / NOT MES |
| [TSM_CORE_PRODUCT_ROADMAP.md](../../product/TSM_CORE_PRODUCT_ROADMAP.md) | Six phases, no dates, production first |
| [USE_CASE_TARGET_MES.md](../../product/USE_CASE_TARGET_MES.md) | Layer B (target production MES) and layer C (cross-area future) |
| [OT_DIGITAL_WORKSPACE.md](../../product/OT_DIGITAL_WORKSPACE.md) | The OT as a digital operational workspace — proposal, critique and migration path |
| [PRODUCT_OWNER_DECISIONS_V3.md](../../product/PRODUCT_OWNER_DECISIONS_V3.md) | TBD-V3-01…10 — decisions blocking the roadmap |
| [OT_LIFECYCLE.md](../../product/OT_LIFECYCLE.md) | How does an OT flow through the MES? (lifecycle authority) |
| [TSM_CORE_FLUJO_OT_FABRICACION.md](../../TSM_CORE_FLUJO_OT_FABRICACION.md) | How does an OT move from creation to fabrication, tareo, photos and closure? (end-to-end flow) |
| [KPI_AND_PROGRESS_DEFINITIONS.md](../../product/KPI_AND_PROGRESS_DEFINITIONS.md) | What does "progress" mean, exactly? (metric authority) |
| [DASHBOARD_INFORMATION_MODEL.md](../../product/DASHBOARD_INFORMATION_MODEL.md) | Why does the Dashboard look the way it does? |
| [PRODUCT_DECISIONS_TBD.md](../../product/PRODUCT_DECISIONS_TBD.md) | What must the product owner still decide? |

## Architecture

| Doc | Answers |
|---|---|
| [SYSTEM_ARCHITECTURE.md](../../architecture/SYSTEM_ARCHITECTURE.md) | What's the runtime shape, end to end? |
| [BACKEND_ARCHITECTURE.md](../../architecture/BACKEND_ARCHITECTURE.md) | Where does business logic live? |
| [FRONTEND_ARCHITECTURE.md](../../architecture/FRONTEND_ARCHITECTURE.md) | How is the React app structured? |
| [DOMAIN_MODEL.md](../../architecture/DOMAIN_MODEL.md) | What are the business entities and their relationships? |
| [DATA_MODEL.md](../../architecture/DATA_MODEL.md) | What's the exact database schema? (persistence authority) |
| [API_ARCHITECTURE.md](../../architecture/API_ARCHITECTURE.md) | How is the API boundary organized? |
| [SECURITY_AND_RBAC.md](../../architecture/SECURITY_AND_RBAC.md) | How does auth/permission work? (permission authority) |
| [PRODUCTION_EXECUTION_ARCHITECTURE.md](../../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md) | What can `ProductionExecutionService` actually do, and what's reachable? |
| [WAREHOUSE_ARCHITECTURE.md](../../architecture/WAREHOUSE_ARCHITECTURE.md) | How does supply tracking work, and how is it NOT inventory? |
| [REPORTING_ARCHITECTURE.md](../../architecture/REPORTING_ARCHITECTURE.md) | What reports actually work? |
| [DEPLOYMENT_ARCHITECTURE.md](../../architecture/DEPLOYMENT_ARCHITECTURE.md) | What's actually deployable, and where does it NOT run yet? |
| [IMPLEMENTATION_GAPS.md](../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) | What are the most important implementation gaps? |
| [TSM_CORE_MASTER_BLUEPRINT.md](../../architecture/TSM_CORE_MASTER_BLUEPRINT.md) | Deep original product/domain reference (pre-dates this portal, still authoritative) |
| [FRONTEND_STRUCTURE_MIGRATION.md](../../architecture/FRONTEND_STRUCTURE_MIGRATION.md) | Why is the frontend organized this way? (the executed plan) |
| **[SOURCE_OF_TRUTH.md](../../architecture/SOURCE_OF_TRUTH.md)** | **Who owns each concept** — TSM Core, Google Drive, or an external system. Includes the Drive folder-naming risk |
| [MES_DOMAIN_BOUNDARIES.md](../../architecture/MES_DOMAIN_BOUNDARIES.md) | The 13 logical modules, what each owns, and the events between them |
| [TARGET_PRODUCTION_ARCHITECTURE.md](../../architecture/TARGET_PRODUCTION_ARCHITECTURE.md) | What must be structurally correct now to support thousands of OTs, and what can wait |
| [CURRENT_TO_TARGET_GAPS.md](../../architecture/CURRENT_TO_TARGET_GAPS.md) | 18 gaps measured against the target MES, with BE/API/UI/DB per gap |
| [DOCUMENT_INTEGRATION_ARCHITECTURE.md](../../architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md) | Google Drive integration concept: who creates folders, what TSM stores, and the financial exclusion |

## API

| Doc | Answers |
|---|---|
| [API_OVERVIEW.md](../../api/API_OVERVIEW.md) | Every route, method, permission, one table |
| [AUTH_API.md](../../api/AUTH_API.md), [ORDERS_API.md](../../api/ORDERS_API.md), [PRODUCTION_API.md](../../api/PRODUCTION_API.md), [WAREHOUSE_API.md](../../api/WAREHOUSE_API.md), [REPORTS_API.md](../../api/REPORTS_API.md), [USERS_API.md](../../api/USERS_API.md) | Exact request/response shapes per module |
| [ERROR_CONTRACTS.md](../../api/ERROR_CONTRACTS.md) | What does an error actually look like? (including the inconsistency) |

## Diagrams

Index with CURRENT/INTENDED scope per diagram:
[`diagrams/README.md`](../../diagrams/README.md). Highlights: [system-context.md](../../diagrams/system-context.md),
[containers.md](../../diagrams/containers.md), [ot-lifecycle.md](../../diagrams/ot-lifecycle.md),
[production-execution.md](../../diagrams/production-execution.md), [use-cases.md](../../diagrams/use-cases.md).

## Operations

| Doc | Answers |
|---|---|
| [LOCAL_DEVELOPMENT.md](../../operations/LOCAL_DEVELOPMENT.md) | How do I run this locally? |
| [TESTING.md](../../operations/TESTING.md) | How do I test safely, without wiping a real database? |
| [DATABASE_MIGRATIONS.md](../../operations/DATABASE_MIGRATIONS.md) | How do migrations work here? |
| [DOCKER.md](../../operations/DOCKER.md) | How is the container built and run? |
| [DEPLOYMENT.md](../../operations/DEPLOYMENT.md) | What's actually deployed, and how would I deploy it? |
| [TROUBLESHOOTING.md](../../operations/TROUBLESHOOTING.md) | **Why is the page white after I built the frontend?** (and other real, recurring issues) |
| [RUNBOOK.md](../../operations/RUNBOOK.md) | Operational checklist, start to smoke test |
| [ENVIRONMENT_VARIABLES.md](../../operations/ENVIRONMENT_VARIABLES.md) | Every config variable: required, secret, dev default, prod requirement |
| [ENVIRONMENTS.md](../../operations/ENVIRONMENTS.md) | How do LOCAL, TEST, and PRODUCTION differ? |
| [AZURE_CONTAINER_APPS.md](../../operations/AZURE_CONTAINER_APPS.md) | The Azure deployment design (INTENDED — nothing provisioned yet) |
| [PRODUCTION_SECURITY_CHECKLIST.md](../../operations/PRODUCTION_SECURITY_CHECKLIST.md) | What's security-ready, what needs config, what's deferred? |
| [CLOUD_COST_GUARDS.md](../../operations/CLOUD_COST_GUARDS.md) | Which Azure resources are required vs. optional vs. avoid-for-now? |
| [PRODUCTION_READINESS_CHECKLIST.md](../../operations/PRODUCTION_READINESS_CHECKLIST.md) | One checklist across every readiness category, PASS/NOT VERIFIED/BLOCKED |
| [CLOUD_READINESS_GAPS.md](../../operations/CLOUD_READINESS_GAPS.md) | Prioritized (P0–P2) gaps before/around a first cloud deployment |
| [ATTENDANCE_HIKVISION_INTEGRATION.md](../../ATTENDANCE_HIKVISION_INTEGRATION.md) | How do I connect the Hikvision DS-K1T342 terminal to the attendance module? |

## Design

[`design/TSM_CORE_DESIGN_SYSTEM.md`](../../design/TSM_CORE_DESIGN_SYSTEM.md) — the
visual system authority (tokens, typography, component grammar, what NOT to
copy from the historical UI). Not duplicated by any architecture doc.

## ADRs

[`adr/README.md`](../../adr/README.md) — 8 recorded decisions, each with context/
decision/consequences and, where evidenced, alternatives considered.

## Known gaps and open decisions

- [`architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) —
  prioritized P0–P3 register, re-audited 2026-09-04.
- [`product/PRODUCT_DECISIONS_TBD.md`](../../product/PRODUCT_DECISIONS_TBD.md) —
  unresolved product-owner decisions, each naming exactly what it blocks.
- [`CURRENT_VS_INTENDED.md`](../../CURRENT_VS_INTENDED.md) — one table across
  every major capability.
- [`TRACEABILITY_MATRIX.md`](../../TRACEABILITY_MATRIX.md) — capability → use
  case → actor → API → service → model → frontend → tests → status.

## Historical / superseded documents (kept, not deleted)

These describe a real, earlier state of the product and are marked
SUPERSEDED at their own top, pointing to the current canonical doc — kept
for anyone reconstructing *why* a decision was made, not for current facts:

- [`API_V1_FOUNDATION.md`](../../API_V1_FOUNDATION.md) (root `docs/`) — pre-cutover, read-only-first `/api/v1` design.
- [`FRONTEND_ARCHITECTURE.md`](../../FRONTEND_ARCHITECTURE.md) (root `docs/`) — pre-restructure `pages/api/components/types` layout.
- [`FRONTEND_MIGRATION_MAP.md`](../../FRONTEND_MIGRATION_MAP.md) — mid-migration module status snapshot.
- [`PRODUCTION_OT_REACT_PARITY_AUDIT.md`](../../PRODUCTION_OT_REACT_PARITY_AUDIT.md) — written when a legacy Jinja OT editor still existed.
- [`diagrams/TSM_CORE_COMPONENT_ARCHITECTURE.md`](../../diagrams/TSM_CORE_COMPONENT_ARCHITECTURE.md) — corrected in place (its CURRENT/FUTURE labels were inverted relative to the actual cutover).

Also still authoritative and **not** superseded, consulted heavily while
building this portal:
[`TSM_CORE_OPERATING_MODEL.md`](../../TSM_CORE_OPERATING_MODEL.md) (the
deepest INTENDED-behavior source), [`PRODUCTION_LABOR_INTEGRATION.md`](../../PRODUCTION_LABOR_INTEGRATION.md),
and the full [`diagrams/`](../../diagrams) business/domain/sequence set indexed
in [`diagrams/README.md`](../../diagrams/README.md).

## What a future agent should never do

- Never convert an INTENDED behavior into CURRENT without new code evidence.
- Never invent a KPI, chart, or metric not traced in
  [`product/KPI_AND_PROGRESS_DEFINITIONS.md`](../../product/KPI_AND_PROGRESS_DEFINITIONS.md).
- Never assume a table's existence means a feature works — check
  [`CURRENT_VS_INTENDED.md`](../../CURRENT_VS_INTENDED.md) first.
- Never resolve an entry in
  [`product/PRODUCT_DECISIONS_TBD.md`](../../product/PRODUCT_DECISIONS_TBD.md)
  silently by picking a default in code.
