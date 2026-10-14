> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Product Overview

> Status: MIXED (CURRENT + INTENDED, clearly separated below) · Last verified against source: 2026-09-04
> Primary sources: `CLAUDE.md`, `docs/TSM_CORE_OPERATING_MODEL.md`, `docs/architecture/TSM_CORE_MASTER_BLUEPRINT.md`,
> `docs/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`, `backend/models/*.py`, `frontend/src/features/*`
>
> This is the entry point for **what TSM Core is**. For terminology see
> [`BUSINESS_GLOSSARY.md`](../../../product/BUSINESS_GLOSSARY.md); for who uses it see
> [`ACTORS_AND_ROLES.md`](../../../product/ACTORS_AND_ROLES.md); for the module list see
> [`MODULE_CATALOG.md`](../../../product/MODULE_CATALOG.md); for what's actually finished see
> [`../CURRENT_VS_INTENDED.md`](../../../CURRENT_VS_INTENDED.md).

## What TSM Core is

**TSM Core — Technology for Smart Manufacturing** is a **Manufacturing
Execution System (MES)** for metalworking/structural-steel fabrication
operations. It is **CURRENT**: a working Flask + PostgreSQL backend with a
React SPA frontend, running today, with real production data.

TSM Core is explicitly **not**:

- a generic ERP (no accounting, no procurement-to-pay, no general ledger);
- an inventory/warehouse management system (Warehouse tracks *supply-flow
  maturity* per component, not stock quantities — see
  [`KPI_AND_PROGRESS_DEFINITIONS.md`](../../../product/KPI_AND_PROGRESS_DEFINITIONS.md));
  a Kardex/inventory ledger is explicitly **FUTURE** (Master Blueprint §2);
- a CRM (Comercial is out of core scope — Operating Model §15);
- a generic project-management tool — every fact in the system is anchored to
  a Work Order (OT), not a generic task/ticket.

## Industry context

TSM Core targets shop-floor operations for a metalworking/structural-steel
fabricator: galvanized/painted steel structures (towers, cercos, structural
components) fabricated against a customer Work Order, tracked component by
component through a manufacturing route (Habilitado → Armado → Soldadura →
Limpieza → Liberación → Galvanizado/Pintado → Despacho), with an optional
warehouse/supply leg for purchased hardware (pernería).

## Why the OT is the operational nucleus

The **Orden de Trabajo (OT)** — Work Order — is the aggregate root. Every
productive fact, material requirement, document and traceability record in
the system is reachable from an OT. This is **CURRENT**: `catalogo_ot` is the
only table every other production/warehouse/document table foreign-keys into
(directly or via `packing_lists`/`componentes_ot`) — see
[`../architecture/DATA_MODEL.md`](../../../architecture/DATA_MODEL.md).

TSM Core answers three operational questions, all rooted in the OT
(Master Blueprint §1):

1. **What must be fabricated?** → OT → Packing List → confirmed revision →
   line → component.
2. **How is it going?** → published route → route steps → progress per
   component/process → kg-weighted physical progress.
3. **Who did what, and when?** → assignment → work session → production
   event → traceability.

## The chain, and what's actually wired up today

```
OT → Packing List → component → process route → route step
   → production assignment → work session → production event
   → operational progress → tareo
```

| Link | Status |
|---|---|
| OT → Packing List → component | **CURRENT** — `packing_lists`, `componentes_ot` are populated and read by every module. |
| component → process route → route step | **CURRENT** (data model) — `rutas_produccion`, `ruta_versiones`, `ruta_version_procesos` exist, versioned/immutable-on-publish. **INTENDED, not reachable**: no `/api/v1` endpoint or UI creates/publishes a route (`ProductionRouteService` exists, unwired — Gaps P1-02). |
| route step → operational progress | **CURRENT** — `avance_elemento_proceso` is the single normalized progress source; `services/production_progress.py` is the one formula every read model uses. |
| progress → production assignment | **CURRENT** (data model) — `asignaciones_personal_proceso` exists and is populated by legacy import flows. **GAP**: no current UI creates an assignment. |
| assignment → work session | **CURRENT** (data model) — `sesiones_personal_proceso` exists, with DB-level "at most one open session per assignment" enforcement. **GAP**: nothing in the current backend/frontend ever opens one (Gaps P0-01). |
| work session → production event | **CURRENT** (data model) — `eventos_produccion` is append-only (DB trigger blocks UPDATE/DELETE), idempotent (`idempotency_key` unique). **GAP**: the only code path that ever writes one today is the retrospective-capture endpoint, reachable only via a legacy route. |
| production event → tareo | **INTENDED, not implemented.** Tareo (official worked-hours accounting) has no table and no read model. Per `docs/PRODUCTION_LABOR_INTEGRATION.md`, it must be *derived* from real sessions/events, never captured as its own entity — and since sessions/events are effectively unpopulated today (see above), building Tareo now would mean inventing data. **Do not build it before P0-01.** |

**The headline finding of this whole chain:** the *data model* for full
shop-floor execution (assignment → session → event) was built in V5.5/V5.6
and is schema-complete, but the *application surface* to drive it (an
operator screen, `/api/v1` mutation endpoints) was never built. Today,
`produccion_planta` (the operator role) is **read-only** in practice — see
Gap P0-01 in [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md).
This is the single most consequential gap in the product today.

## Core users

See [`ACTORS_AND_ROLES.md`](../../../product/ACTORS_AND_ROLES.md) for the full actor/role
matrix. In one line each:

- **Administrador del sistema** — users, roles, permissions, module config.
- **Supervisor de Producción** (`produccion_oficina`) — prepares OTs, imports
  Packing Lists, classifies lines, and is the only role with real production
  mutation permissions today.
- **Operador de Producción** (`produccion_planta`) — **INTENDED** to execute
  assigned work on the shop floor; **CURRENT** reality is read-only access.
- **Responsable de Almacén** (`almacen`) — the *only* role with a fully wired,
  real mutation surface in the current SPA: changing a supply-item's state.
- **Consulta / Gerencia** — dashboard, catalog, reports, no mutation.

## Core modules (current, real UI)

Dashboard, Órdenes (Orders), Producción — Ejecución (queue) and Seguimiento
(tracking), Almacén (Warehouse), Reportes (Reports — photographic report
only), Perfil (Profile), Gestión de accesos (Users/Settings). See
[`MODULE_CATALOG.md`](../../../product/MODULE_CATALOG.md) for the per-module breakdown.

## CORE / OPTIONAL / FUTURE classification

Per Master Blueprint §2 and Operating Model §20 (both agree):

| Classification | Modules |
|---|---|
| **CORE** | RBAC/identity/audit, Orders, Packing List, Production (progress), Dashboard, Traceability |
| **OPTIONAL** (design intent) | Warehouse, Documents, Messages/Notifications, Reports, Planeamiento, Calidad, Logística |
| **FUTURE** | Quality, Planning, External Logistics, Comercial, ERP integration, client portal, IoT, multi-tenancy, full inventory/Kardex |

**Registered contradiction (not resolved by this document):** the V5.1 DB
seed (`system_modules` table content, `catalogo_ot.py`) marks
Warehouse/Documents/Messages as `CORE`, while the Design Freeze/Operating
Model calls them `OPTIONAL`. Neither source silently wins — see
[`../CURRENT_VS_INTENDED.md`](../../../CURRENT_VS_INTENDED.md) and Gap P2-04.

## Current scope (what's real today)

- OT catalog: browse, search, filter by status (read-only in the SPA; create/
  edit/archive only via the legacy-but-still-registered `/api/produccion`
  surface, not exposed in React — see Gaps).
- Packing List import and line classification: only via legacy endpoints,
  no `/api/v1` contract, no React UI (Gap P1-01).
- Production progress: real, kg-weighted, one formula
  (`services/production_progress.py`), consumed by Dashboard, Orders, Production
  queue/tracking/OT workspace consistently.
- Warehouse: real per-OT supply listing + a real, permission-gated state
  mutation (`PUT /api/mes/almacen/componentes/<id>/estado`).
- Reports: one real generator (photographic report); four other report types
  are visible as disabled "coming soon" cards, never as if they worked.
- Users/Profile: real CRUD for user accounts and self-service profile/
  password change.
- RBAC: real, enforced backend-side on every `/api/v1` route via
  `@api_permission_required`.

## What the system is NOT (today)

- Not a system where the operator can start/pause/log/complete their own
  work (Gap P0-01).
- Not a system with an enforced OT lifecycle state machine — `catalogo_ot.estado`
  is free text restricted to three values by the controller, not derived from
  any gate (Gap P0-02). See [`OT_LIFECYCLE.md`](../../../product/OT_LIFECYCLE.md).
- Not a system where Packing List revisions are visible or publishable from
  the UI, despite the immutable-revision data model existing.
- Not an inventory system — Warehouse's "avance de abastecimiento" is a
  *workflow-maturity* percentage, not a stock count (Operating Model §13.3).
- Not multi-tenant, not deployed to Azure yet (see
  [`../architecture/DEPLOYMENT_ARCHITECTURE.md`](../../../architecture/DEPLOYMENT_ARCHITECTURE.md)).
