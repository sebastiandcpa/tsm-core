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

## Diagramas previos conservados

Los archivos `TSM_CORE_OT_LIFECYCLE.md`, `TSM_CORE_PRODUCTION_FLOW.md`, `TSM_CORE_RESPONSIBILITIES.md` y `TSM_CORE_WAREHOUSE_FLOW.md` ya existían y se conservan como antecedentes. Este índice prioriza los artefactos reconciliados del encargo actual.

## Regla de lectura

Ante cualquier diferencia entre un diagrama y el código, consultar primero [Diagram Reconciliation](TSM_CORE_DIAGRAM_RECONCILIATION.md) y después las migraciones Alembic. Ningún diagrama autoriza por sí solo V5.7, DDL/DML o limpieza destructiva.
