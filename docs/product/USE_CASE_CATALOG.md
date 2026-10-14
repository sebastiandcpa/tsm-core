> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Use Case Catalog

> Status: MIXED (each case tagged) · Last verified against source: 2026-09-04
> Primary sources: `frontend/src/features/*`, `backend/controllers/api_v1_controller.py`,
> `docs/diagrams/TSM_CORE_USE_CASES.md` (intended-capability diagram, UC1–UC19)
>
> Every case below is verified against a real route (frontend) and/or a real
> endpoint (backend) — not copied from the intended-capability diagram
> without checking. The most operationally important cases get full
> main-flow/alt-flow/postcondition detail inline (this folds in what a
> separate "detailed critical use cases" document would otherwise duplicate).

## V3 layering — read this first

The third pass (Drive evidence) split the model into **three layers**. This
file remains the per-case English reference for **layer A**.

| Layer | Document | Question it answers |
|---|---|---|
| **A · CURRENT** | [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) + this file | What can a user do today? |
| **B · TARGET MES** | [`USE_CASE_TARGET_MES.md`](USE_CASE_TARGET_MES.md) §1–8 | What must exist for this to be a coherent production MES? **The most important layer** |
| **C · CROSS-AREA** | [`USE_CASE_TARGET_MES.md`](USE_CASE_TARGET_MES.md) §9–14 | What expands collaboration without becoming an ERP? |

Scope authority: [`MES_SCOPE.md`](MES_SCOPE.md) ·
Capabilities: [`MES_CAPABILITY_MAP.md`](MES_CAPABILITY_MAP.md) ·
Sequence: [`TSM_CORE_PRODUCT_ROADMAP.md`](TSM_CORE_PRODUCT_ROADMAP.md) ·
Decisions: [`PRODUCT_OWNER_DECISIONS_V3.md`](PRODUCT_OWNER_DECISIONS_V3.md).

[`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md) is **partially superseded** by layer
B — it keeps the per-command service detail, which the target layer summarizes.

### What the Drive evidence changed for the cases in this file

1. **UC-RPT-01 (photo report) is not an accessory feature.** It produces
   «Registro Fotográfico de Avance», one of the **21 documents mandatory for the
   closing dossier**. It also carries the only *external-deadline* risk in the
   system: it resolves the OT's Drive folder **by name** (`OT_2026-096`), which
   is incompatible with the naming convention the business proposes
   (`OT-2026-109 - Cliente - Descripción`). See
   [`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md) §8.
2. **UC-WH-02 spans three organizational responsibilities.** Its 7 supply
   states cover Compras, Almacén and Despacho under a single permission held
   only by `almacen` (TBD-19).
3. **UC-PROD-02 is 40 % of the OT Digital Workspace** — the workspace does not
   need a new page. See
   [`OT_DIGITAL_WORKSPACE.md`](OT_DIGITAL_WORKSPACE.md).

## Where to read what — 2026-09-04 use-case modeling pass

This file remains the **per-case English reference**. The business-actor
modeling pass added four documents that supersede parts of it; where they
disagree, **they win**, because they were verified against the full route
catalog rather than the `/api/v1` surface alone.

| Document | Authority for |
|---|---|
| [`USE_CASE_ANALYSIS.md`](USE_CASE_ANALYSIS.md) | Business-vs-system criteria, actor misclassifications, discarded cases, discarded UML relationships, incoherences INC-01..08 |
| [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) | **CURRENT** cases and the **LEGACY-ONLY** surface (Spanish, verb+object naming) |
| [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md) | INTENDED / BLOCKED / FUTURE cases and their dependency order |
| [`ACTOR_USE_CASE_MATRIX.md`](ACTOR_USE_CASE_MATRIX.md) | Actor × case × module × status × permission × evidence |
| [`../diagrams/use-cases-current.md`](../diagrams/use-cases-current.md) and siblings | UML use-case diagrams with an explicit system boundary |

### Corrections that pass applied to this file

1. **`LEGACY-ONLY` is a distinct status**, not a flavor of CURRENT. Twelve
   real, registered, permission-gated surfaces have **zero** React callers —
   including OT creation, per-OT messaging, document/photo publishing,
   Packing List container CRUD, and a **real production-progress mutation**
   (`POST /api/produccion/actualizar_celda`). None was catalogued here before.
2. **"UC-PROD-03 Consultar avance de OT" was a duplicate** and is dropped as
   a standalone CURRENT case — progress renders inside UC-PROD-02 and the
   tracking case. The legacy endpoint `GET /api/produccion/ot/<id>/avance`
   survives as LEGACY-ONLY.
3. **"Gestionar accesos" is not CURRENT.** `roles.manage` and
   `permissions.manage` gate no endpoint anywhere. Role *assignment* inside
   the user form is CURRENT (UC-USR-01); role/permission *administration* is
   FUTURE.
4. **UC-WH-02 renamed** to *Cambiar el estado de suministro de un
   componente* — it acts on one component, not on the OT's supply state.
5. **`administrador_sistema` is not an actor of UC-DASH-01, UC-OT-01/02,
   UC-PROD-*, UC-WH-* or UC-RPT-*** — it holds no `ot.view` and receives 403.

## Legend

**Status** — CURRENT (real UI + real API today) · LEGACY-ONLY (real endpoint,
zero React callers — not reachable by any user through the interface) ·
INTENDED (designed, not built) · FUTURE (proposed, no commitment) · BLOCKED
(service/data model exists, no HTTP surface).

---

## Authentication

### UC-AUTH-01 — Login
**Status:** CURRENT. **Primary actor:** any user. **Trigger:** visits `/login`
with valid credentials.
**Main flow:** 1) React posts `{username, password}` to
`POST /api/v1/auth/login`. 2) Flask-Login authenticates, sets a permanent
session cookie. 3) React redirects to `/dashboard`.
**Alt flow:** invalid credentials → 401, form shows an inline error;
deactivated account → session rejected on next protected call (BR-RBAC-003).
**Postconditions:** session cookie set; `GET /api/v1/auth/me` now returns
`authenticated: true`.
**API:** `POST /api/v1/auth/login`.

### UC-AUTH-02 — Logout
**Status:** CURRENT. **Trigger:** user action in the topbar user menu.
**Main flow:** `POST /api/v1/auth/logout` → `logout_user()` → redirect to
`/login`.
**API:** `POST /api/v1/auth/logout`.

### UC-AUTH-03 — Consult current session
**Status:** CURRENT. Called on every SPA load to decide anonymous vs.
authenticated rendering, and to populate the permission set `useCan()` reads.
**API:** `GET /api/v1/auth/me` (always 200, `{authenticated: false, user:
null}` when anonymous — deliberately, so the shell can distinguish "not
logged in" from "request failed").

---

## Orders (Órdenes)

### UC-OT-01 — Consult OT catalog
**Status:** CURRENT. **Primary actor:** anyone with `ot.view`.
**Main flow:** open `/orders` → search/filter by status/paginate →
`GET /api/v1/orders`.
**Postconditions:** none (read-only).

### UC-OT-02 — View OT detail
**Status:** CURRENT. **Trigger:** click an OT number anywhere in the app.
**Main flow:** `/orders/:id` → `GET /api/v1/orders/<id>` → identity, site,
compact totals, permission-gated legacy links.
**Known limitation:** not the full production/PL/warehouse contract — a
read-only summary only.

### UC-OT-03 — Create / edit / archive OT
**Status:** BLOCKED (from React). The endpoints exist
(`POST /catalogo-ot/guardar`, `POST /catalogo-ot/eliminar/<id>`, both
requiring `ot.edit`/`ot.archive` and login) but no current frontend calls
them. **INTENDED** (Operating Model): creation goes to `BORRADOR`; edit uses
optimistic locking (`expected_version`).

### UC-OT-04 — Transition OT lifecycle state
**Status:** INTENDED, not implemented at all (no service, no endpoint, no
UI). See [`OT_LIFECYCLE.md`](OT_LIFECYCLE.md) and Gap P0-02.

---

## Production

### UC-PROD-01 — Consult execution queue
**Status:** CURRENT. `/production` → `GET /api/v1/production/orders`
(`production.view`). Search, status filter, pagination all real.

### UC-PROD-02 — Consult OT production workspace
**Status:** CURRENT (read only). `/production/orders/:id` →
`GET /api/v1/production/orders/<id>` (`production.view`). Full identity, KPI
strip, route, Packing List selector, component/process matrix — all real
data, zero mutation.

### UC-PROD-03 — Consult production tracking (cross-OT supervision)
**Status:** CURRENT. `/production/tracking` →
`GET /api/v1/production/tracking` (`production.summary.view`). Attention
filter (`all/attention/delayed/unprepared`), aggregate process progress,
real alerts.

### UC-PROD-04 — Assign personnel to a process
**Status:** BLOCKED. `ProductionExecutionService.assign` exists; legacy
`GET/POST /api/produccion/personal` exist and require login (POST needs
`production.personnel.assign`); **no `/api/v1` contract, no React UI.**
**INTENDED main flow:** Supervisor selects a component/process, picks
personnel from the directory, sets role (`RESPONSABLE`/`APOYO`) →
`AsignacionPersonalProceso` row created, replacing any prior `RESPONSABLE`
(which closes as `CANCELADA`, not `COMPLETADA` — BR-PROD-006).

### UC-PROD-05 — Start / pause / resume a work session
**Status:** BLOCKED. `production_execution_service.py` implements all four
commands (`open_session`, `pause_session`, `resume_session`,
`close/annul_session`); **zero HTTP exposure of any kind**, legacy or
`/api/v1`. This is the core of Gap P0-01. **INTENDED main flow:** operator
opens their assigned work → `open_session` creates a `SesionPersonalProceso`
row + a `PROCESS_STARTED` event in one transaction, idempotent via
`idempotency_key`.

### UC-PROD-06 — Record production progress / complete a process
**Status:** BLOCKED. `record_progress(delta)` and `complete_process` exist
in the service, unreachable via HTTP. **INTENDED:** each call mutates
`avance_elemento_proceso.cantidad_completada` and appends a
`PRODUCTION_PROGRESS_RECORDED`/`PROCESS_COMPLETED` event atomically. Cannot
exceed the component's required quantity (BR-PROD-010).

### UC-PROD-07 — Retrospective execution capture
**Status:** CURRENT, but only via the legacy route. **Primary actor:**
Supervisor (`production.edit`). **Trigger:**
`PUT /api/produccion/avances/<id>/ejecucion-retrospectiva`.
**Main flow:** supervisor enters real start/end dates, completed quantity,
and responsible/support personnel for a component/process that was worked
before the system could track it live. **Postconditions:** updates
`ProcessProgress`, reconciles assignments, appends one
`PRODUCTION_ADJUSTED` event with `entry_mode=RETROSPECTIVE_MANUAL` — **does
not** create a `WorkSession` and does not backdate a `PROCESS_STARTED`
event (BR-PROD-009). **Gap:** no `/api/v1` contract, no React mutation UI —
callable today only by a direct HTTP client with a valid session.

### UC-PROD-08 — Define / version / publish a route
**Status:** BLOCKED. `ProductionRouteService` implements
`create_draft/create_next_version/add_step/update_step/publish` with
immutability guards; **no endpoint, no UI** (Gap P1-02).

### UC-PROD-09 — Report / resolve a production incident
**Status:** BLOCKED. `ProductionIncidentService.create/review/resolve`
exists, `incidencias_produccion` table is migrated; **no endpoint, no UI**
(Gap P1-03). Incidents are explicitly **not** the same as blocking an OT
(BR/Operating Model §6.5) — reporting one never blocks the OT automatically.

### UC-PROD-10 — Import and confirm a Packing List revision
**Status:** BLOCKED (from `/api/v1`), CURRENT (legacy only). `POST
/api/produccion/importar` (`production.edit`) writes components directly
today (destructive reimport, BR-PL-005) rather than through the immutable
revision pipeline the data model supports. No React UI calls it.

---

## Warehouse

### UC-WH-01 — Consult warehouse catalog and per-OT supplies
**Status:** CURRENT. `/warehouse` →
`GET /api/v1/warehouse/orders` + `GET /api/v1/warehouse/orders/<id>/supplies`
(`ot.view`).

### UC-WH-02 — Change a supply item's state
**Status:** CURRENT — **the only fully-wired production mutation reachable
from React outside Users/Profile.**
**Primary actor:** Responsable de Almacén (`warehouse.movements.create`).
**Trigger:** select a new state in the per-row `<select>`.
**Main flow:** 1) React sends `PUT
/api/mes/almacen/componentes/<id>/estado` with the new state and the
component's known `pl_version` as `expected_version`. 2) Backend compares
`expected_version` against the live `packing_lists.version`; mismatch → 409.
3) On match: updates `estado_suministro`, writes a `MovimientoAlmacen` row
(previous/new state, actor, timestamp) and a bitácora entry, all in one
transaction.
**Alt flow:** concurrent edit → 409, React surfaces "otra persona actualizó
esta OT."
**Postconditions:** component's `estado_suministro` changed; audit trail
row exists; Dashboard/Warehouse read models reflect it on next fetch.
**Permission:** control is hidden entirely (not just disabled) for users
without `warehouse.movements.create`.

### UC-WH-03 — Create a formal warehouse requirement
**Status:** FUTURE (`PLANNED V5.7`). No table, no service, no endpoint.

---

## Reports

### UC-RPT-01 — Generate a photographic report
**Status:** CURRENT. **Primary actor:** `reports.generate`.
**Trigger:** "Fotográfico" row action in `/reports`, or the context bar in
the Production OT workspace.
**Main flow:** 1) Dialog opens, lists the OT's Drive photos
(`GET /reporte/api/fotos/<id>`). 2) User groups photos by process (never
inferred). 3) `POST /api/v1/production/orders/<id>/photo-report` (rate
limited) builds a print-ready HTML page server-side (max 20 images). 4) HTML
opens in a new tab.
**Alt flow:** Google Drive not configured → 503, dialog shows the error.
**Postconditions:** none persisted — the report is generated on demand, not
stored as an artifact.

### UC-RPT-02 — Consult other report types
**Status:** UI PLACEHOLDER (honestly labeled "Próximamente"), not
FUTURE-hidden and not fake-functional. Four types listed:
avance de la OT, elementos faltantes, pendiente de galvanizado,
abastecimiento.

---

## Users / Access management

### UC-USR-01 — List users
**Status:** CURRENT. `/settings` → `GET /api/v1/users` (`users.manage`).

### UC-USR-02 — Create user
**Status:** CURRENT. `POST /api/v1/users` (`users.manage`).
**Main flow:** modal form → name, username, password, role checkboxes →
create.

### UC-USR-03 — Edit user (roles, active flag, password reset)
**Status:** CURRENT. `PUT /api/v1/users/<id>` (`users.manage`).
**Alt flow:** admin attempts to deactivate or de-role their own account →
blocked server-side (BR-RBAC-002).

### UC-USR-04 — Manage own profile / change own password
**Status:** CURRENT. `/profile` → `GET/PUT /api/v1/profile`,
`PUT /api/v1/profile/password`. Requires the current password to change it;
new/confirm mismatch is rejected client-side before the request is sent.

---

## Summary table

| Module | Total cases | CURRENT | BLOCKED | INTENDED/FUTURE |
|---|---|---|---|---|
| Auth | 3 | 3 | 0 | 0 |
| Orders | 4 | 2 | 1 | 1 |
| Production | 10 | 4 (3 read-only + 1 legacy-only mutation) | 6 | 0 |
| Warehouse | 3 | 2 | 0 | 1 |
| Reports | 2 | 1 | 0 | 1 (honest placeholder) |
| Users/Profile | 4 | 4 | 0 | 0 |

Production is the module with the largest CURRENT/BLOCKED gap — exactly
matching Gap P0-01's severity rating in
[`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md).
