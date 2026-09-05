# TSM Core — Business Rules

> Status: MIXED (each rule tagged) · Last verified against source: 2026-09-04
> Primary sources: `backend/models/*.py` (DB constraints), `backend/services/*.py`,
> `backend/services/production_progress.py`, `backend/services/warehouse_progress.py`,
> `docs/TSM_CORE_OPERATING_MODEL.md`
>
> Only rules with real evidence are listed. Each has an ID, its source, and a
> CURRENT / INTENDED / TBD tag. "CURRENT" here specifically means
> **enforced somewhere in code or a DB constraint**, not merely documented.

## OT rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-OT-001 | `catalogo_ot.ot` (OT number) is unique | `UniqueConstraint` implicit via `unique=True` on the column, `catalogo_ot.py:19` | CURRENT |
| BR-OT-002 | `fecha_termino >= fecha_iniciado` when both set | `CheckConstraint`, `catalogo_ot.py` | CURRENT |
| BR-OT-003 | `version` is a positive optimistic-concurrency counter (`version >= 1`) | `CheckConstraint`, `catalogo_ot.py` | CURRENT |
| BR-OT-004 | `estado` is restricted to `{'En Proceso','No Empezado','Terminado'}` by the controller (not the DB column type) | `gestion_ot_controller.ALLOWED_OT_STATES` | CURRENT |
| BR-OT-005 | Cancelling an OT (intended lifecycle) requires a mandatory reason, and the DB enforces that `CANCELADA` state and the reason/actor/date fields are set together (all-or-nothing) | `CheckConstraint` on `catalogo_ot.py` tying `estado_operacional='CANCELADA'` to `motivo_cancelacion`/`cancelada_por_nombre`/`fecha_cancelacion` | CURRENT (constraint) / INTENDED (nothing writes to these columns yet) |
| BR-OT-006 | `estado_operacional`, when set, must be one of the 7 intended lifecycle states | `CheckConstraint ck_catalogo_ot_estado_operacional_v5` | CURRENT (constraint, unused) |
| BR-OT-007 | Full lifecycle transition rules (BORRADOR→…→CERRADA, precondition per transition) | Operating Model §4.3 | INTENDED — see [`OT_LIFECYCLE.md`](OT_LIFECYCLE.md) |
| BR-OT-008 | Archiving is orthogonal to lifecycle state — an OT can be archived from any terminal-ish state without changing `estado` | `catalogo_ot.archivado`/`fecha_archivado` are independent columns | CURRENT |
| BR-OT-009 | A blocked OT (`bloqueos_ot`) can coexist with any lifecycle state; blocking is not itself a state | `BloqueoOT` model has no FK/dependency on `estado`/`estado_operacional` | INTENDED (table exists, never populated by app code) |

## Packing List / component rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-PL-001 | `(ot_id, orden)` is unique per Packing List | `UniqueConstraint uq_packing_lists_ot_orden` | CURRENT |
| BR-PL-002 | At most one `ACTIVA` revision per Packing List | Partial unique index `uq_pl_revision_activa` (`postgresql_where=estado='ACTIVA'`) | CURRENT (constraint) / INTENDED (no UI creates revisions yet) |
| BR-PL-003 | A revision's line numbers are unique within the revision; a line's `clave_origen` is unique within the revision | `UniqueConstraint` pairs on `packing_list_revision_items` | CURRENT |
| BR-PL-004 | A line is `gestionable_almacen` only if its category is `PERNERIA` or `SUMINISTRO` | `CheckConstraint`, `produccion.py` | CURRENT |
| BR-PL-005 | Reimporting a Packing List replaces its components (destructive at the legacy layer) rather than creating a new immutable revision by default | Operating Model §5.2 ("una reimportación confirmada elimina los componentes existentes... y los reemplaza") | CURRENT (legacy behavior) — conflicts with the immutable-revision INTENDED model (BR-PL-002); unresolved, see [`PRODUCT_DECISIONS_TBD.md`](PRODUCT_DECISIONS_TBD.md) |
| BR-PL-006 | A component links to at most one revision item (`revision_item_id` unique) | `UniqueConstraint`/unique FK, `componentes_ot.py` | CURRENT (constraint, mostly unpopulated for legacy rows) |

## Production progress rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-PROD-001 | Exactly one progress row per (component, process) pair | `UniqueConstraint uq_avance_elemento_proceso` | CURRENT |
| BR-PROD-002 | Physical progress is kg-weighted, single formula, `Despacho` excluded | `services/production_progress.py`; see [`KPI_AND_PROGRESS_DEFINITIONS.md`](KPI_AND_PROGRESS_DEFINITIONS.md) §1 | CURRENT |
| BR-PROD-003 | Components without valid weight are excluded from the progress denominator and surfaced as a visible exception, never given an invented weight | `production_progress.py` (`unweighted_components`) | CURRENT |
| BR-PROD-004 | A published Route Version is immutable; editing creates a new version | Partial unique index `uq_ruta_version_actual` (at most one `es_actual` per route) + `RutaVersion.estado` transitions | CURRENT (constraint) / INTENDED (nothing currently publishes a version — Gap P1-02) |
| BR-PROD-005 | At most one `RESPONSABLE` assignment is active per progress row at a time | Application-level rule (Operating Model §12); not directly a DB constraint on role, but `uq_asignacion_personal_activa_v5` limits one active/pending assignment per (avance, personal) pair | INTENDED (role exclusivity) / CURRENT (per-person uniqueness) |
| BR-PROD-006 | Replacing the responsible person closes the old assignment as `CANCELADA`, never `COMPLETADA` — a personnel change is not proof of completion | `docs/PRODUCTION_LABOR_INTEGRATION.md` §A | INTENDED — no current code path reassigns a responsible person |
| BR-PROD-007 | At most one non-terminal (`ABIERTA`/`PAUSADA`) work session per assignment | Partial unique index `uq_sesion_personal_no_terminal` | CURRENT (constraint, unreachable — nothing opens a session, Gap P0-01) |
| BR-PROD-008 | Production events are append-only and idempotent | DB trigger blocking UPDATE/DELETE on `eventos_produccion` (`before_update`/`before_delete` listener raising `ValueError`) + unique `idempotency_key` | CURRENT |
| BR-PROD-009 | Retrospective execution capture never fabricates a work session or backdates a `PROCESS_STARTED` event — it writes a `PRODUCTION_ADJUSTED` event with `entry_mode=RETROSPECTIVE_MANUAL` | `docs/PRODUCTION_LABOR_INTEGRATION.md`, `produccion_controller.py` retrospective endpoint | CURRENT |
| BR-PROD-010 | A quantity-based process step's `cantidad_completada` cannot exceed the component's required quantity | `test_security.py::test_progress_cannot_exceed_component_quantity` (existing, passing per collect-only structural check) | CURRENT |

## Warehouse rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-WH-001 | Supply progress is a quantity-weighted workflow-maturity score, distinct from physical progress | `services/warehouse_progress.py`; see KPI doc §4 | CURRENT |
| BR-WH-002 | Only `PERNERIA` category components are Warehouse-visible today; `SUMINISTRO` is recognized on import but excluded from the Warehouse flow | Operating Model §6.1, §13.1 | CURRENT (known gap, not a bug) |
| BR-WH-003 | Every supply-state change is optimistic-concurrency protected against the Packing List's `version`, and is written as an auditable `MovimientoAlmacen` row (previous state, new state, actor, timestamp) | `mes_controller.py` `update_supply_state`; `MovimientoAlmacen` model | CURRENT |
| BR-WH-004 | A formal Requirement (header + items + partial delivery) governs Warehouse | Operating Model §13.2 | INTENDED (`PLANNED V5.7`) — no table exists |

## RBAC rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-RBAC-001 | A user's effective permissions are the union of all permissions across all roles they hold | `usuario_roles`/`rol_permisos` many-to-many schema; `Usuario.has_permission` | CURRENT |
| BR-RBAC-002 | An admin cannot deactivate or de-role their own account | `test_security.py::test_admin_cannot_deactivate_own_account`; enforced in `api_v1_controller.py` user-update handler | CURRENT |
| BR-RBAC-003 | A deactivated user's session is rejected on the next request, not just at next login | `test_security.py::test_deactivated_user_session_is_rejected` | CURRENT |
| BR-RBAC-004 | Every `/api/v1` route decides access with `@api_permission_required`, never with navigation/UI hiding alone | Verified: all 20 `/api/v1` routes except the 5 explicitly-public ones carry the decorator (see [`../api/API_OVERVIEW.md`](../api/API_OVERVIEW.md)) | CURRENT |
| BR-RBAC-005 | Module-enabled AND user-permission AND OT-context-access must all hold for a route to be available | Operating Model §20.2 | INTENDED — module-enablement gating (`system_modules.enabled`) is not currently checked by any route handler |

## Reports rules

| ID | Rule | Evidence | Status |
|---|---|---|---|
| BR-RPT-001 | A photo report request is capped at 20 images | `docs/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md` P1-06; enforced in `api_v1_controller.py` photo-report handler | CURRENT |
| BR-RPT-002 | An unimplemented report type must never appear as if it were functional — it must be visibly disabled with a reason | `frontend/src/features/reports/ReportsPage.tsx` `PLANNED_REPORTS` list, always rendered as `is-planned`/"Próximamente" | CURRENT (a UI convention, not a backend rule, but enforced consistently) |

## Cross-cutting invariant (not a numbered rule, load-bearing)

**Assignment ≠ WorkSession ≠ ProductionEvent ≠ Tareo.** No service may
collapse these into each other — e.g. no code path should count an
assignment as proof of work, or synthesize a WorkSession from a
ProductionEvent's timestamp. This is asserted in the Operating Model,
Master Blueprint, `CLAUDE.md`, and `docs/PRODUCTION_LABOR_INTEGRATION.md`
independently — treat it as non-negotiable.
