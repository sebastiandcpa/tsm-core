> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Actors vs. Roles

## Decisión y aplicación actual — 2026-09-05

Responsable MES es una responsabilidad de negocio; `administrador_sistema` es
su rol técnico de administración. `administracion` (área administrativa) NO es
el administrador del sistema. Sólo `users.manage` administra cuentas; no se ha
concedido a Oficina, Almacén, PCP, Calidad, Logística ni Gerencia.

El propietario autoriza carga/actualización de PL a Responsable MES/sysadmin y
Oficina. `scope_edit_required` aplica esa excepción acotada en las operaciones
legacy de crear/renombrar/reordenar/importar PL sin conceder `production.edit`
al administrador. No permite borrar un PL por ese solo rol ni registrar fabricación.
Almacén sigue sin permiso de cargar alcance. Ingeniería conserva la propiedad
documental en Drive; no se inventa una cuenta/rol de Ingeniería.

Oficina usa sus permisos existentes para registrar por el equipo; Planta sigue
siendo lector. El fallback editor se alinea con el permiso existente
`production.incident.create` de `produccion_oficina`. No se vinculó Usuario con
PersonalProduccion por nombres, ni se decidió por defecto autoservicio/mixto.

> Status: CURRENT (roles/permissions) + INTENDED (business actors) · Last verified: 2026-09-04
> Primary sources: `backend/utils/rbac_catalog.py` (verified exact contents),
> `docs/TSM_CORE_OPERATING_MODEL.md` §19, `docs/architecture/TSM_CORE_MASTER_BLUEPRINT.md` §3
>
> Permission authority: [`../architecture/SECURITY_AND_RBAC.md`](../../../architecture/SECURITY_AND_RBAC.md).
> This document is about the *mapping* between business actors and system
> roles — they are explicitly not the same thing.

> **Third pass (2026-09-04, Drive evidence).** The folder/permission matrix
> confirmed the actor model and added **two roles of governance that the
> organization has not assigned to anyone**:
>
> - **PM / Jefe de Proyecto** — Editor across all nine Drive folders, owner of
>   `08. CIERRE DE PROYECTO`, validates workspace creation and signs the closing
>   act. **Does not exist in the org chart** (TBD-V3-01).
> - **Administrador de Drive / TI** — maintains the Apps Script and the Google
>   Groups. **No Sistemas/TI area exists** (TBD-21).
>
> Together with the TSM Core administrator, that is **three governance roles
> the documentation assumes and nobody owns**. Full delta:
> [`ORG_CHART_DELTA_REVIEW.md`](../../../product/ORG_CHART_DELTA_REVIEW.md) and
> [`../diagrams/actor-map-v3.md`](../../../diagrams/actor-map-v3.md).
>
> One ownership conflict also surfaced: the Drive matrix makes **Ingeniería**
> the owner of the Packing List, and **no Ingeniería role exists** in this
> catalog (TBD-V3-03).

## Why actor ≠ role ≠ permission

- A **business actor** is a real-world job function (e.g. "Operador de
  Producción").
- A **system role** is a named, storable RBAC bundle (`produccion_planta`).
- A **permission** is one atomic capability string (`production.view`).

One actor can map to zero, one, or several roles; a role can (in principle)
be held by more than one kind of actor. The current system has a
**mostly 1:1** actor↔role mapping today, but it is not enforced or guaranteed
by the schema — a user can hold any combination of the 10 roles.

## Current role catalog (verified exact, `backend/utils/rbac_catalog.py`)

10 roles, 44 permissions total in the seed. Each role's permission list below
is the literal `ROLE_SEED` tuple content — not summarized.

| Role key | Display name | Permission count | Permissions |
|---|---|---|---|
| `administrador_sistema` | Administrador del sistema | 5 | `users.manage`, `roles.manage`, `permissions.manage`, `settings.manage`, `audit.view` |
| `produccion_oficina` | Producción Oficina | 23 | `ot.view/create/edit/archive`, `production.view/summary.view/edit/process.edit/personnel.assign/incident.create/progress.view`, `messages.view/write`, `warehouse.view`, `documents.view/upload/publish`, `photos.view/upload/publish`, `reports.view/generate/export` |
| `produccion_planta` | Producción Planta | 8 | `ot.view`, `production.view/summary.view/progress.view`, `messages.view`, `documents.view`, `photos.view`, `reports.view` |
| `planeamiento` | Planeamiento | 10 | `ot.view`, `production.view/summary.view/progress.view`, `messages.view`, `planning.view/edit/schedule.edit`, `reports.view/export` |
| `almacen` | Almacén | 10 | `ot.view`, `production.summary.view`, `warehouse.view`, `messages.view/write`, `warehouse.movements.create/kardex.view/adjust`, `reports.view/export` |
| `logistica` | Logística | 11 | `ot.view`, `production.summary.view`, `warehouse.view`, `messages.view`, `logistics.view/dispatch.create/dispatch.edit`, `documents.view/upload`, `reports.view/export` |
| `calidad` | Calidad | 15 | `ot.view`, `production.view/summary.view/progress.view`, `messages.view`, `quality.view/inspect/release/documents.upload`, `documents.view/upload`, `photos.view/upload`, `reports.view/export` |
| `comercial` | Comercial | 7 | `ot.view`, `production.summary.view`, `documents.view`, `photos.view`, `messages.view`, `reports.view/export` |
| `gerencia` | Gerencia | 12 | `ot.view`, `production.summary.view/progress.view`, `planning.view`, `messages.view`, `warehouse.view`, `logistics.view`, `quality.view`, `documents.view`, `photos.view`, `reports.view/export` |
| `administracion` | Administración | 9 | `ot.view`, `production.summary.view`, `planning.view`, `messages.view`, `warehouse.view`, `logistics.view`, `documents.view`, `reports.view/export` |

> **Count correction (2026-09-04):** the permission counts above were
> previously wrong for six roles (`produccion_oficina` 20→23, `calidad` 12→15,
> `logistica` 9→11, `planeamiento` 9→10, `almacen` 9→10, `administracion`
> 8→9). They are now computed programmatically from `ROLE_SEED`, not counted
> by hand. Recorded as INC-02 in
> [`USE_CASE_ANALYSIS.md`](../../../product/USE_CASE_ANALYSIS.md).

### Three orphan permissions

`client_portal.create`, `client_portal.publish` and `client_portal.revoke`
are in `PERMISSION_SEED` and belong to **no role at all**. Verified by set
difference over `ROLE_SEED`. The Cliente of the business flow has no system
surface whatsoever; these are a dangling trace of an unbuilt client portal
(INC-03, TBD-15).

## Business actor vs. system actor vs. future actor

The macro business flow (`TSM_Flujo_Macro_Negocio_v1.docx`) names 22 job
functions. Only some of them touch TSM Core. The governing rule:

> Only the person who interacts **directly** with TSM Core to achieve a goal
> is a system actor. Participating in the business process by email,
> conversation or physical work does **not** make anyone a system actor.

| Business actor | System actor CURRENT? | Future MES actor? | Evidence |
|---|---|---|---|
| Gerente Comercial | Yes, read-only | Yes | Role `comercial` seeded |
| Coordinadora Comercial | **No** | **Yes** (TBD-10) | Per-OT message thread exists (`messages.*`) but `comercial` lacks `messages.write` |
| Analista / Jefe de Presupuestos | No | No | Zero footprint — BUSINESS only |
| Jefe / Asistente de Ingeniería | No | No | Zero footprint — BUSINESS only |
| Jefe de Logística · Analista de Servicios · Auxiliar Logístico | Yes, read-only | Yes (dispatch, external services) | Role `logistica`; `logistics.dispatch.*` seeded, no surface. Org chart: Logística **owns** Almacén, Despacho and Transporte — yet `logistica` lacks `warehouse.movements.create` (TBD-19) |
| **PCP** (org chart has no Planeamiento *area* — PCP sits inside Producción) | Yes, read-only | Yes (scheduling) | Role `planeamiento`; `planning.*` seeded, no surface. **Org/code contradiction** — TBD-16 |
| Jefe de Producción · **Coordinador de Taller** · Residente de Obra · Asistente de Producción | Yes | Yes | The Word's "Coordinador de Producción" and "Supervisor de Planta" **do not exist in the org chart**; the real position is Coordinador de Taller (TBD-17). Four positions, **two** roles |
| Personal Operativo / Operario *(org chart: Soldadores · Operarios · Ayudantes, drawn as unnamed groups)* | **No** | **Yes, critical** | `produccion_planta` is entirely read-only (TBD-14). Modeled as **one actor**: `personal_produccion` has no cargo/specialty column, so the system cannot tell the three apart |
| Inspector / Responsable de Calidad *(+ Asistente de Calidad)* | **Yes — but only to consult production** | **Yes, critical** | `calidad` holds `production.view`; no Quality module exists. Org chart confirms a **three-person staffed area**; the Asistente has no use case of its own. Anchor already exists: `lib` = Liberación, route step 4 of 8 |
| **Encargado de Almacén · Almacenero · Despacho · Transportista** | Yes, with a real mutation | Yes | **One** role `almacen` for four positions — the system does not distinguish them, and Despacho/Transportista cannot mark `Despachado` without it (TBD-19) |
| Jefa / Asistente de Contabilidad | No | TBD-12 | Zero footprint |
| **Jefatura / Asistente de Tesorería** | No | No | Zero footprint. Area the macro flow never mentioned |
| **Analista de Compras** (under Costos y Presupuestos) | No | TBD-19 | Zero footprint as a domain — yet 3 of the 7 supply states are purchasing states, gated by Almacén's permission |
| **Modelador · Costos** (under Ingeniería) | No | No | Zero footprint. The Word's "Analista de Presupuestos" and "Asistente de Ingeniería" **do not exist** in the org chart |
| Administración / RR.HH. | Role `administracion` exists (read-only) | No, for HR | **`administracion` ≠ `administrador_sistema`** — they share zero permissions |
| Gerencia | Yes, read-only | Yes | Role `gerencia` |
| Administrador de TSM Core | Yes | Yes | **Reaches only Users and Profile** — no `ot.view`, so 403 everywhere else. **The org chart has no Sistemas/TI area at all: this actor has no organizational owner** (TBD-21) |
| Cliente | **No** | Distant FUTURE | `client_portal.*` orphaned |

**Adoption caveat:** these rows state what the *seeded role catalog* allows.
Whether a real person currently holds a given role is a question about the
`usuarios` table, not about the code, and is **not verified here**.

Full per-case mapping:
[`ACTOR_USE_CASE_MATRIX.md`](../../../product/ACTOR_USE_CASE_MATRIX.md).

## Actor → role matrix

| Business actor (Master Blueprint §3) | Closest current role(s) | Notes |
|---|---|---|
| Administrador del sistema | `administrador_sistema` | Real mutation surface (Settings module) exists. |
| Supervisor de Producción | `produccion_oficina` | The **only** role with real production-related mutation permissions today — but most of them (`production.edit`, `production.process.edit`, `production.personnel.assign`, `production.incident.create`) gate legacy `/api/produccion/*` endpoints with **no current React UI**, not `/api/v1`. See [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md). |
| Operador de Producción | `produccion_planta` | **Structural gap, not a permission gap:** this role's permission set (`production.progress.view` etc.) is entirely `*.view`. Even if execution endpoints existed, this role has no permission to call them — `production.edit` belongs to `produccion_oficina` only. Whether the operator *should* get a scoped execution permission is a [TBD](../../../product/PRODUCT_DECISIONS_TBD.md). |
| Responsable de Almacén | `almacen` | Holds `warehouse.movements.create`, the permission actually enforced on the one real Warehouse mutation route. Also holds `warehouse.kardex.view` and `warehouse.adjust` — both **FUTURE**-domain permissions with no corresponding UI or Kardex table; see [`../architecture/SECURITY_AND_RBAC.md`](../../../architecture/SECURITY_AND_RBAC.md). |
| Planeamiento | `planeamiento` | Permission set exists; module UI is a conceptual placeholder only (OPTIONAL, not implemented). |
| Calidad | `calidad` | Same: permissions exist (`quality.*`), no Calidad module UI exists. |
| Logística | `logistica` | Same: permissions exist (`logistics.*`), no Logística module UI exists. |
| Comercial | `comercial` | Out of core MES scope per Operating Model §15 — role exists mainly for read-only reporting access. |
| Consulta / Gerencia | `gerencia`, `administracion` | Both are broad read-only roles across nearly every domain; no mutation permissions. |

## Where the mapping is not 1:1

- **`produccion_oficina` is overloaded.** It bundles OT lifecycle editing,
  production configuration, personnel assignment, incident reporting *and*
  document/photo publishing — six distinct business responsibilities held by
  one role. The Operating Model's target RACI (§19.3) treats several of these
  as separately accountable; the current catalog does not split them.
- **A user can hold multiple roles simultaneously** (`usuario_roles` is
  many-to-many) — e.g., someone could be both `produccion_oficina` and
  `almacen`. There is no UI or backend rule preventing an unusual combination.
- **`gerencia` and `administracion` overlap almost completely** (both are
  broad read-only bundles with export rights) with no documented business
  reason for the split beyond naming.
- **FUTURE-domain roles carry real permissions today** (`calidad`,
  `logistica`, `planeamiento` all have functioning permission bundles) even
  though their modules don't exist as working UI — a user assigned one of
  these roles gets permissions that currently unlock nothing.
- **`administrador_sistema` has the *smallest* reachable surface of all ten
  roles.** It holds no `ot.view`, so `GET /api/v1/dashboard`, `/orders`,
  `/production/*`, `/warehouse/*` and `/reports/orders` all return **403**. A
  pure administrator reaches four use cases (login, logout, own profile,
  manage users) against `produccion_oficina`'s twelve. This is correct
  backend behavior, but **the navigation does not reflect it**:
  `frontend/src/app/layouts/AppShell.tsx:80` gates only on `users.manage`, so
  the administrator sees five sections in the menu that will all 403
  (INC-01).
- **19 of the 44 seeded permissions (43%) govern no reachable surface at
  all** — every `quality.*`, `logistics.*`, `planning.*`, `client_portal.*`,
  plus `roles.manage`, `permissions.manage`, `settings.manage`,
  `audit.view`, `warehouse.kardex.view`, `warehouse.adjust`. Not a bug, but
  it means assigning one of those roles today grants expectations the product
  cannot meet (TBD-15).

## What the roles cannot do yet (regardless of assigned permissions)

No role — including `administrador_sistema` — can currently, through the
application UI:

- Transition an OT through a lifecycle (`orders.prepare`, `production.release`,
  `orders.complete/close/cancel/block` do not exist as permission keys at all
  — see Gap P0-02).
- Start/pause/resume/complete a production work session (Gap P0-01).
- Publish a Packing List revision or a Route Version from the UI (Gaps P1-01,
  P1-02).

These are **capability gaps**, not RBAC gaps — the permission catalog is not
what's blocking them.
