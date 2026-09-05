# TSM Core — Business Glossary

> Status: CURRENT (terminology) · Last verified against source: 2026-09-04
> Primary sources: `backend/models/*.py`, `docs/TSM_CORE_OPERATING_MODEL.md`,
> `docs/architecture/TSM_CORE_MASTER_BLUEPRINT.md`
>
> This is the **terminology authority**. Other documents link here rather than
> redefining terms. Every entry states what the concept **is** and — critically
> — what it is **not**, because most production incidents in this codebase's
> history came from conflating two of these.

## OT (Orden de Trabajo / Work Order)

**Is:** the operational and commercial root of the system. One row in
`catalogo_ot` per customer work order.
**Is not:** a container for lines (that's Packing List) or a lifecycle state
machine in practice — `catalogo_ot.estado` is free text restricted to three
values (`En Proceso`, `No Empezado`, `Terminado`) by the controller, not a
governed state machine. See [OT_LIFECYCLE.md](OT_LIFECYCLE.md).
**Evidence:** `backend/models/catalogo_ot.py:15`.

## Packing List (PL)

**Is:** a container of components under one OT, usually tied to a `site`. An
OT can have several PLs.
**Is not:** the OT itself, the source Excel file, or (necessarily) an
execution "lot" — the UI historically used "PL" and "lote" as synonyms, but no
`LoteProduccion` entity exists or is planned unless the business confirms a
real need to split a component's quantity across multiple execution batches
(Operating Model §8).
**Evidence:** `backend/models/produccion.py:23` (`PackingList`).

## Import / Importación

**Is:** a parsed, validated candidate file attached to a Packing List
(`importaciones_packing_list`), with states `CANDIDATA → VALIDADA/RECHAZADA →
CONFIRMADA/FALLIDA`.
**Is not:** a revision. Confirming an import creates a revision; the import
record itself is provenance/lineage.
**Evidence:** `backend/models/produccion.py:840` (`ImportacionPackingList`).

## PL Revision

**Is:** an immutable, confirmed snapshot of a Packing List's lines
(`packing_list_revisions` + `packing_list_revision_items`), with at most one
`ACTIVA` revision per PL enforced by a partial unique DB index. A newer
revision supersedes (`SUPERADA`) an older one without deleting it.
**Is not:** currently read by any view — the data model is fully built (V5.2/
V5.3) but no read model or screen consumes it yet (Gap P1-01/P1-07). The
production matrix today reads legacy `componentes_ot` rows directly, not
revision items.
**Evidence:** `backend/models/produccion.py:897, 965`.

## Component (Componente)

**Is:** one fabricable line item belonging to a Packing List
(`componentes_ot`), classified `FABRICACION`, `PERNERIA`, `SUMINISTRO` or
`OTRO`. `FABRICACION` components get a manufacturing route and progress rows;
`PERNERIA`/`SUMINISTRO` (when gestionable) become Warehouse-visible.
**Is not:** a PL line — a component is *derived from* a PL line
(historically 1:1 with the legacy import; going forward, from a
`PackingListRevisionItem` via the unique `revision_item_id` FK).
**Evidence:** `backend/models/produccion.py:155`.

## Site

**Is:** a free-text location tag on a Packing List (`packing_lists.site`),
used to group/scope work (e.g. a physical delivery site).
**Is not:** a modeled entity with its own table — it is a string column, not
a foreign key.

## Process (Proceso)

**Is:** a catalog entry for a type of manufacturing operation — Habilitado,
Armado, Soldadura, Limpieza, Liberación, Galvanizado, Arenado, Pintado,
Despacho (`procesos_produccion`), each with a default weight and an
"applies to physical progress" flag.
**Is not:** an execution — the process *definition* is separate from any
component's *progress* against it (`AvanceElementoProceso`).
**Evidence:** `backend/models/produccion.py:570`; canonical order and colors:
`backend/services/production_metrics.py:8` `PROCESS_DEFINITIONS`.

## Route (Ruta)

**Is:** a reusable named sequence of processes (`rutas_produccion` +
`ruta_procesos`), e.g. "galvanizada" = hab→arm→sol→lim→lib→gal.
**Is not:** versioned by itself — the mutable `ruta_procesos` rows are a
draft/legacy shape; the versioned, immutable shape is Route Version.

## Route Version (Versión de ruta)

**Is:** an immutable, publishable snapshot of a route's steps
(`ruta_versiones` + `ruta_version_procesos`), with at most one `es_actual`
version per route enforced by a partial unique DB index. Editing a published
version creates a new one; old versions stay referenced by the components
that used them.
**Is not:** currently reachable from any endpoint or screen —
`ProductionRouteService` implements create/version/publish, but nothing calls
it (Gap P1-02).
**Evidence:** `backend/models/produccion.py:733, 796`.

## Route Step (Paso de ruta)

**Is:** one process's participation in a route (or route version): order,
whether it's mandatory, and its weight in the progress formula.
**Is not:** an execution record.

## Physical progress / Avance físico

**Is:** the one authoritative, kg-weighted measure of fabrication progress.
See the exact formula in
[KPI_AND_PROGRESS_DEFINITIONS.md](KPI_AND_PROGRESS_DEFINITIONS.md). Source:
`backend/services/production_progress.py` (referenced as the single canonical
service across Operating Model, Master Blueprint and every current read
model — the file is imported as `utils.production_progress` from
`read_models/*` and `controllers/mes_controller.py`).
**Is not:** the same thing as Warehouse's "avance de abastecimiento" — see
next entry. Conflating the two was a real, documented bug (Gap P0-03,
now fixed) where the Warehouse UI showed one under the other's label.

## Warehouse / Supply progress (Avance de abastecimiento)

**Is:** a 0/25/50/75/100% *workflow-maturity* score per supply component,
based on its `estado_suministro` value (Pendiente→No comprado/En compra→
Comprado→En almacén→Despachado), computed by
`backend/services/warehouse_progress.py`.
**Is not:** inventory, and not the same number or formula as physical
progress. 100% here means "flowed through to dispatch within this simplified
model," not "in stock." See Operating Model §13.3 for the exact percentage
table.

## Requirement (Requerimiento) — INTENDED, not implemented

**Is (intended):** a formal header+items structure representing what
Warehouse must source for an OT/PL revision, with states `BORRADOR →
SOLICITADO → EN_GESTION → PARCIALMENTE_ATENDIDO/ATENDIDO/CANCELADO`.
**Is (current):** does not exist as a table. Today, "warehouse state" is just
a column (`estado_suministro`) on `componentes_ot` plus an audit trail
(`movimientos_almacen`) — there is no requirement header, no partial-delivery
entity. This whole concept is `PLANNED V5.7` per
`docs/diagrams/README.md`.

## Dispatch (Despacho) — ambiguous term, flagged not resolved

Three different things share this word today (Operating Model §26.10):
1. `des` — a production **process** in the route (last step, excluded from
   physical-progress weighting).
2. `Despachado` — a **Warehouse supply state** (100% on the maturity scale).
3. An eventual external-shipment concept (**FUTURE**, Logística).
None of these should be assumed equivalent. TBD — see
[PRODUCT_DECISIONS_TBD.md](PRODUCT_DECISIONS_TBD.md).

## Galvanizing (Galvanizado)

**Is:** one of the standard production processes (`gal`); Dashboard exposes
"kg pendiente de galvanizado" as `total_weight_released - total_weight_galvanized`
per active order (see KPI doc).
**Is not:** a distinct module — it's a process like any other in the route
catalog.

## Photo report (Reporte fotográfico)

**Is:** the one real, working report generator today. Groups an OT's Google
Drive photos by process (user-selected grouping, nothing inferred), builds a
print-ready HTML page server-side, respects a 20-image limit.
**Is not:** representative of the other four report types listed in the
Reports module — those are explicitly "Próximamente" (coming soon), never
presented as if they worked.
**Evidence:** `backend/services/photo_report_builder.py`,
`POST /api/v1/production/orders/<id>/photo-report`.

## Tareo — INTENDED, not implemented

**Is (intended):** the read model answering "how many official labor hours
were logged, by whom, on what OT/process, at what cost" — derived from real
`WorkSession`+`ProductionEvent` rows, never captured as a separate entity.
**Is (current):** does not exist. Building it now would mean inventing data,
because sessions/events are not populated by any current code path (see
[PRODUCT_OVERVIEW.md](PRODUCT_OVERVIEW.md) chain table and Gap P1-05).
**Evidence:** `docs/PRODUCTION_LABOR_INTEGRATION.md` (full design).

## Assignment (Asignación)

**Is:** a record that a person (`personal_produccion`) has responsibility
(`RESPONSABLE`, at most one active) or support (`APOYO`, many) for one
component/process progress row (`asignaciones_personal_proceso`).
**Is not:** proof that work happened. Replacing the responsible person closes
the old assignment as `CANCELADA` (not `COMPLETADA`) — a personnel change is
not a completion signal.

## Work Session (Sesión de trabajo)

**Is:** a real, time-bounded interval a person worked
(`sesiones_personal_proceso`: `ABIERTA/PAUSADA/CERRADA/ANULADA`), with a DB
constraint allowing at most one non-terminal session per assignment.
**Is not:** an assignment, and not created automatically by retrospective
capture — a retrospective entry updates progress and appends an event, but
never fabricates a session (see `docs/PRODUCTION_LABOR_INTEGRATION.md`).

## Production Event (Evento de producción)

**Is:** an append-only fact (`eventos_produccion`) — DB triggers block
`UPDATE`/`DELETE` on this table — with a unique `idempotency_key`, one of
eight `tipo_evento` values (`PROCESS_STARTED`, `PROCESS_PAUSED`,
`PROCESS_RESUMED`, `PRODUCTION_PROGRESS_RECORDED`, `PROCESS_COMPLETED`,
`PRODUCTION_ADJUSTED`, `ISSUE_REPORTED`, `MIGRATION_SNAPSHOT`).
**Is not:** an audit-of-configuration record (that's `EventoAuditoria`,
a separate table for admin/master-data changes).

## Production status (Estado de OT) vs. physical progress

**Rule:** these must never be conflated. `catalogo_ot.estado` is a manual
administrative label; physical progress is a computed percentage. A "Terminado"
OT with 40% weighted progress and a "En Proceso" OT with 95% are both
possible today, because nothing derives one from the other (Gap P0-02).

## User, Role, Permission

**User** (`usuarios`) — a login identity. **Role** (`roles_sistema`) — a
named bundle of permissions, assignable many-to-many to users via
`usuario_roles`. **Permission** (`permisos_sistema`) — an atomic capability
string (e.g. `ot.view`), assignable many-to-many to roles via `rol_permisos`.
A user's *effective* permission set is the union across all their roles.
**Legacy caveat:** `usuarios.rol` (a single string column: `admin`/`editor`/
`viewer`) still exists alongside the normalized roles/permissions for
backward compatibility (`Usuario.LEGACY_ROLE_ALIASES`). See
[SECURITY_AND_RBAC.md](../architecture/SECURITY_AND_RBAC.md).
