# TSM Core — Índice de diagramas

## Propósito

Punto de entrada a la documentación visual versionable de TSM Core. Los diagramas se basan en el Operating Model, Database V5 Design Freeze, propuesta final y la implementación V5.1–V5.6.

## Estados

- `CURRENT`: representa el contrato aprobado y/o estructura implementada hasta V5.6, con matices en reconciliación.
- `PLANNED`: diseño aprobado todavía no implementado.
- `FUTURE`: dirección conceptual sin compromiso de implementación V5.

## BUSINESS

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [Business Actors](TSM_CORE_BUSINESS_ACTORS.md) | Objetivos y límites de actores | Negocio, producto, seguridad | CURRENT |
| [General Use Cases](TSM_CORE_USE_CASES.md) | Capacidades por actor | Producto, negocio, QA | CURRENT + PLANNED |
| [Production Use Cases](TSM_CORE_USE_CASES_PRODUCTION.md) | Separar Supervisor y Operador | Producción, producto, QA | CURRENT |
| [Warehouse Use Cases](TSM_CORE_USE_CASES_WAREHOUSE.md) | Delimitar handoff de materiales | Warehouse, producto, arquitectura | PLANNED V5.7 |
| [RACI](TSM_CORE_RACI.md) | Responsabilidad y autoridad funcional | Dirección, producto, seguridad | CURRENT proposal |

## DOMAIN

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [Domain Model](TSM_CORE_DOMAIN_MODEL.md) | Conceptos y cardinalidades | Arquitectura, backend | CURRENT + PLANNED |
| [OT Lifecycle](TSM_CORE_OT_STATE_MACHINE.md) | Ciclo canónico y condiciones ortogonales | Negocio, backend, QA | CURRENT |
| [Process State](TSM_CORE_PROCESS_STATE_MACHINE.md) | Estado del agregado de avance | Producción, backend, QA | CURRENT |
| [Work Session State](TSM_CORE_WORK_SESSION_STATE_MACHINE.md) | Ciclo de tiempo trabajado | Producción, backend, QA | CURRENT |
| [Warehouse States](TSM_CORE_WAREHOUSE_STATE_MACHINE.md) | Estados de requerimiento, ítem y entrega | Warehouse, backend, QA | PLANNED V5.7 |

## DATABASE

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [ERD V5](TSM_CORE_ERD_V5.md) | Modelo físico objetivo con PK/FK principales | Datos, backend, arquitectura | CURRENT + PLANNED |
| [Operational ERD](TSM_CORE_ERD_OPERATIONAL.md) | Cadena operacional legible en 30 segundos | Toda el área técnica y negocio | CURRENT + PLANNED |
| [Diagram Reconciliation](TSM_CORE_DIAGRAM_RECONCILIATION.md) | Diferencias diseño/implementación/TBD | Arquitectura, datos, QA | CURRENT |

## BEHAVIOR

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [OT Activity Flow](TSM_CORE_OT_ACTIVITY_FLOW.md) | Ciclo integral de negocio | Negocio, producto, QA | CURRENT + PLANNED |
| [Traceability Map](TSM_CORE_TRACEABILITY_MAP.md) | Evidencia para responder quién/qué/cuándo | Auditoría, producción, arquitectura | CURRENT + PLANNED |

## SEQUENCE

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [Create OT](TSM_CORE_SEQUENCE_CREATE_OT.md) | Crear OT sin acoplarla al PL | Backend, frontend, QA | CURRENT contract |
| [Packing List](TSM_CORE_SEQUENCE_PACKING_LIST.md) | Candidato, validación y revisión inmutable | Producción, backend, QA | CURRENT target |
| [Prepare Production](TSM_CORE_SEQUENCE_PREPARE_PRODUCTION.md) | Materializar componentes, pasos y asignaciones | Producción, backend | CURRENT |
| [Operator Execution](TSM_CORE_SEQUENCE_OPERATOR_EXECUTION.md) | Comandos atómicos de ejecución | Operador, backend, QA | CURRENT |
| [Production Issue](TSM_CORE_SEQUENCE_PRODUCTION_ISSUE.md) | Separar incidencia de bloqueo | Producción, backend, QA | CURRENT |
| [Warehouse Handoff](TSM_CORE_SEQUENCE_WAREHOUSE_HANDOFF.md) | Entrega interna a Producción | Warehouse, backend, QA | PLANNED V5.7 |

## ARCHITECTURE

| Documento | Propósito | Audiencia | Status |
|---|---|---|---|
| [Component Architecture](TSM_CORE_COMPONENT_ARCHITECTURE.md) | Separar arquitectura actual y futura | Arquitectura, plataforma, frontend/backend | CURRENT + FUTURE |
| [Module Map](TSM_CORE_MODULE_MAP.md) | Dependencias CORE/OPTIONAL/FUTURE | Producto, arquitectura, ventas técnicas | CURRENT + PLANNED + FUTURE |

## C4 / SEQUENCE / STATE (added 2026-09-04, English, code-verified)

New Mermaid-native diagrams added during the documentation pass, verified
directly against current source rather than the design-freeze proposals.
CURRENT/INTENDED are always split into separate diagrams, never merged.

| Document | Purpose | Status |
|---|---|---|
| [System Context](system-context.md) | Users, TSM Core, PostgreSQL, Google Drive | CURRENT |
| [Containers](containers.md) | SPA, Flask, WhiteNoise, `/api/v1` vs. legacy | CURRENT |
| [Backend Components](components-backend.md) | controllers/services/read_models/models, wired vs. blocked | CURRENT + gaps shown inline |
| [Frontend Components](components-frontend.md) | app/features/shared dependency graph | CURRENT |
| [Domain Model](domain-model.md) | Business-meaning entity graph | CURRENT + INTENDED shown inline |
| [Data Model (ERD)](data-model.md) | PK/FK/cardinality | CURRENT |
| [OT Lifecycle](ot-lifecycle.md) | 3-state current vs. 7-state intended | CURRENT + INTENDED, separate diagrams |
| [Production Execution](production-execution.md) | Retrospective-only current vs. full intended execution | CURRENT + INTENDED, separate diagrams |
| [Warehouse Flow](warehouse-flow.md) | Supply-state flow | CURRENT |
| [Photo Report Flow](photo-report-flow.md) | The one real report generator | CURRENT |
| [Authentication Flow](authentication-flow.md) | Login/logout/session check | CURRENT |
| [Use Cases](use-cases.md) | Actor→capability, current vs. intended | CURRENT + INTENDED, separate diagrams |

### V3 pack — business model, MES boundary and target architecture (2026-09-04)

Third pass, built on the Drive folder/permission evidence. **All 15 files are
diagram-first.** Scope authority: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md).

| Diagram | Scope | Status |
|---|---|---|
| [Business value stream V3](business-value-stream-v3.md) | The operational value stream of one OT, business vs. MES responsibility | BUSINESS |
| [MES scope boundary](mes-scope-boundary.md) | Four rings, area classification, hard financial boundary | SCOPE |
| [Actor map V3](actor-map-v3.md) | 25 positions classified; two justified generalizations | ACTORS |
| [Use cases CURRENT V3](use-cases-current-v3.md) | Same CURRENT cases, re-read for MES value | CURRENT |
| [Use cases — production target](use-cases-production-target.md) | **Layer B — the most important layer** | TARGET |
| [Use cases — cross-area future](use-cases-cross-area-future.md) | Layer C, with the anti-ERP guardrails | FUTURE |
| [OT digital workspace](ot-digital-workspace.md) | Information architecture of the OT page | PROPOSAL |
| [OT operational lifecycle — target](ot-operational-lifecycle-target.md) | 7-state machine (**the DB `CHECK` already exists**) | CURRENT + TARGET |
| [Production execution — target](production-execution-target.md) | Sessions, events, and the 18-of-19 unexposed commands | CURRENT + TARGET |
| [Drive integration concept](drive-integration-concept.md) | Three ownership options; the folder-naming risk | CONCEPT |
| [Source of truth map](source-of-truth-map.md) | Who owns each concept | TARGET |
| [Module evolution roadmap](module-evolution-roadmap.md) | Six phases, no dates | ROADMAP |
| [RBAC business concept](rbac-business-concept.md) | Drive E/L/X vs. TSM permissions — principles, not a copy | CONCEPT |
| [Quality flow — target](quality-flow-target.md) | Anchored on `lib` (route step 4 of 8) | TARGET |
| [Operational information flow](operational-information-flow.md) | What enters, what the MES generates, what leaves | TARGET |

### UML use-case diagrams (2026-09-04, system boundary + actors outside)

These six supersede [`use-cases.md`](use-cases.md) and
[`TSM_CORE_USE_CASES*.md`](TSM_CORE_USE_CASES.md) as the use-case authority.
They follow strict UML discipline: actors outside a `TSM CORE` boundary,
association lines **without arrowheads** (no line implies temporal sequence),
and `<<include>>`/`<<extend>>` only where justified — **zero** `<<include>>`
in the whole model and exactly **one** `<<extend>>`. Notation convention is
documented in the first file.

| Diagram | Scope | Status |
|---|---|---|
| [Use Cases — CURRENT](use-cases-current.md) | Everything reachable today, all modules | CURRENT |
| [Use Cases — Producción](use-cases-production.md) | Órdenes + Producción + Seguimiento, plus the legacy surface with no UI | CURRENT + LEGACY-ONLY |
| [Use Cases — Almacén](use-cases-warehouse.md) | Warehouse consult + the one real mutation | CURRENT + FUTURE |
| [Use Cases — Administración](use-cases-admin.md) | Users/access, and the admin-role reachability finding | CURRENT + FUTURE |
| [Use Cases — Ejecución de producción FUTURE](use-cases-production-future.md) | Operario, Assignment, WorkSession, ProductionEvent | BLOCKED / INTENDED |
| [Use Cases — Calidad FUTURE](use-cases-quality-future.md) | Proposed Quality module, blocked on TBD-11 | FUTURE |

Companion prose: [`../product/USE_CASE_ANALYSIS.md`](../product/USE_CASE_ANALYSIS.md),
[`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md),
[`../product/USE_CASE_FUTURE.md`](../product/USE_CASE_FUTURE.md),
[`../product/ACTOR_USE_CASE_MATRIX.md`](../product/ACTOR_USE_CASE_MATRIX.md).

These sit alongside, and do not replace, the BUSINESS/DOMAIN/DATABASE/
BEHAVIOR/SEQUENCE/ARCHITECTURE sets below — those remain the deeper prose
sources; the table above is the lean, diagram-first companion index
requested by the documentation mission. [`TSM_CORE_COMPONENT_ARCHITECTURE.md`](TSM_CORE_COMPONENT_ARCHITECTURE.md)
was corrected in place (2026-09-04) — its CURRENT/FUTURE labels were
inverted relative to the actual code (it described the pre-cutover Jinja
stack as current); re-read its header note before citing it.

## Diagramas previos conservados

Los archivos `TSM_CORE_OT_LIFECYCLE.md`, `TSM_CORE_PRODUCTION_FLOW.md`, `TSM_CORE_RESPONSIBILITIES.md` y `TSM_CORE_WAREHOUSE_FLOW.md` ya existían y se conservan como antecedentes. Este índice prioriza los artefactos reconciliados del encargo actual.

## Regla de lectura

Ante cualquier diferencia entre un diagrama y el código, consultar primero [Diagram Reconciliation](TSM_CORE_DIAGRAM_RECONCILIATION.md) y después las migraciones Alembic. Ningún diagrama autoriza por sí solo V5.7, DDL/DML o limpieza destructiva.
