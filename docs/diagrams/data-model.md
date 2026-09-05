# Data Model (ERD) — TSM Core

> Status: CURRENT · Verified: 2026-09-04 against `backend/models/*.py`.
> Column/constraint detail: [`../architecture/DATA_MODEL.md`](../architecture/DATA_MODEL.md).

PK/FK and cardinality only — no full column lists (see the linked doc for
those). Split into two diagrams for readability.

## Core production chain

```mermaid
erDiagram
    CATALOGO_OT ||--o{ PACKING_LISTS : "ot_id"
    PACKING_LISTS ||--o{ COMPONENTES_OT : "pl_id"
    PACKING_LISTS ||--o{ IMPORTACIONES_PACKING_LIST : "pl_id"
    PACKING_LISTS ||--o{ PACKING_LIST_REVISIONS : "pl_id"
    PACKING_LIST_REVISIONS ||--o{ PACKING_LIST_REVISION_ITEMS : "revision_id"
    PACKING_LIST_REVISION_ITEMS ||--o| COMPONENTES_OT : "revision_item_id (unique)"
    COMPONENTES_OT }o--o| RUTAS_PRODUCCION : "ruta_id"
    COMPONENTES_OT ||--o{ AVANCE_ELEMENTO_PROCESO : "componente_id"
    RUTAS_PRODUCCION ||--o{ RUTA_PROCESOS : "ruta_id"
    RUTAS_PRODUCCION ||--o{ RUTA_VERSIONES : "ruta_id"
    RUTA_VERSIONES ||--o{ RUTA_VERSION_PROCESOS : "ruta_version_id"
    PROCESOS_PRODUCCION ||--o{ RUTA_PROCESOS : "proceso_id"
    PROCESOS_PRODUCCION ||--o{ AVANCE_ELEMENTO_PROCESO : "proceso_id"
    AVANCE_ELEMENTO_PROCESO ||--o{ ASIGNACIONES_PERSONAL_PROCESO : "avance_id"
    AVANCE_ELEMENTO_PROCESO ||--o{ EVENTOS_PRODUCCION : "avance_id"
    PERSONAL_PRODUCCION ||--o{ ASIGNACIONES_PERSONAL_PROCESO : "personal_id"
    ASIGNACIONES_PERSONAL_PROCESO ||--o{ SESIONES_PERSONAL_PROCESO : "asignacion_id"
    CATALOGO_OT ||--o{ EVENTOS_PRODUCCION : "ot_id"
    CATALOGO_OT ||--o{ INCIDENCIAS_PRODUCCION : "ot_id"
```

## OT context, warehouse, RBAC

```mermaid
erDiagram
    CATALOGO_OT ||--o{ BLOQUEOS_OT : "ot_id"
    CATALOGO_OT ||--o{ EVENTOS_AUDITORIA : "ot_id (nullable)"
    CATALOGO_OT ||--o{ BITACORA_OT : "ot_id"
    CATALOGO_OT ||--o{ FOTOS_SEGUIMIENTO : "ot_id"
    CATALOGO_OT ||--o{ DOCUMENTOS_SEGUIMIENTO : "ot_id"
    COMPONENTES_OT ||--o{ MOVIMIENTOS_ALMACEN : "componente_id"
    CATALOGO_OT ||--o{ MOVIMIENTOS_ALMACEN : "ot_id"
    SYSTEM_INSTALLATION ||--o{ SYSTEM_MODULES : "installation_id"
    USUARIOS }o--o{ ROLES_SISTEMA : "usuario_roles"
    ROLES_SISTEMA }o--o{ PERMISOS_SISTEMA : "rol_permisos"
```

`COMPONENTES_OT.estado_suministro` (a column, not a table) is what
`MOVIMIENTOS_ALMACEN` tracks the history of — there is no `WAREHOUSE_ITEM`
or `WAREHOUSE_REQUIREMENT` table (V5.7, not built).
