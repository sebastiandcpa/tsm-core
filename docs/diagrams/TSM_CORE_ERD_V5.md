# TSM Core — ERD Database V5

## Propósito

Representar el modelo físico objetivo congelado de Database V5 y distinguir lo implementado hasta V5.6 de lo planificado. Está dirigido a arquitectura, backend y responsables de datos.

## Alcance y leyenda

- `CORE`: obligatorio según el Design Freeze.
- `OPTIONAL`: instalable sin convertirlo en dependencia del Core.
- `PLANNED V5.7`: diseño aprobado, todavía sin tablas ni migración.
- `FUTURE`: límite conceptual; no contiene entidades V5.
- El diagrama muestra PK, FK y campos que explican identidad, estado o trazabilidad; no sustituye las migraciones.

```mermaid
erDiagram
    system_installation {
        smallint id PK
        varchar organization_name
        varchar timezone_name
        varchar locale
        jsonb settings_json
    }
    system_modules {
        smallint installation_id PK,FK
        varchar module_key PK
        varchar classification
        boolean enabled
    }
    usuarios {
        integer id PK
        varchar username
        varchar nombre
        boolean activo
        varchar rol
    }
    roles_sistema {
        integer id PK
        varchar clave UK
        varchar nombre
        boolean activo
    }
    permisos_sistema {
        integer id PK
        varchar clave UK
        varchar nombre
    }
    usuario_roles {
        integer usuario_id PK,FK
        integer rol_id PK,FK
    }
    rol_permisos {
        integer rol_id PK,FK
        integer permiso_id PK,FK
    }
    catalogo_ot {
        integer item PK
        varchar ot UK
        varchar estado
        varchar estado_operacional
        date fecha_iniciado
        date fecha_termino
        boolean archivado
        integer cancelada_por_id FK
    }
    bloqueos_ot {
        integer id PK
        integer ot_id FK
        varchar alcance
        varchar severidad
        boolean resuelto
        integer bloqueado_por_id FK
        integer resuelto_por_id FK
    }
    packing_lists {
        integer id PK
        integer ot_id FK
        varchar nombre
        varchar site
        varchar estado
        integer orden
    }
    importaciones_packing_list {
        integer id PK
        integer pl_id FK
        varchar estado
        varchar checksum
        jsonb payload_normalizado
        integer creado_por_id FK
    }
    packing_list_revisions {
        integer id PK
        integer pl_id FK
        integer importacion_id FK
        integer numero_revision
        varchar origen_revision
        varchar estado
        integer confirmada_por_id FK
        integer superada_por_revision_id FK
    }
    packing_list_revision_items {
        integer id PK
        integer revision_id FK
        integer linea_numero
        varchar marca
        numeric cantidad
        varchar categoria
        boolean gestionable_almacen
    }
    componentes_ot {
        integer id PK
        integer pl_id FK
        integer revision_item_id FK
        integer ruta_id FK
        integer ruta_version_id FK
        varchar marca
        integer cantidad
        varchar estado_suministro
    }
    procesos_produccion {
        integer id PK
        varchar codigo UK
        varchar nombre
        boolean cuenta_avance_fisico
        boolean activo
    }
    rutas_produccion {
        integer id PK
        varchar codigo UK
        varchar nombre
        boolean activo
    }
    ruta_versiones {
        integer id PK
        integer ruta_id FK
        integer numero_version
        varchar estado
        boolean es_actual
        integer publicada_por_id FK
    }
    ruta_version_procesos {
        integer id PK
        integer ruta_version_id FK
        integer proceso_id FK
        integer orden
        boolean obligatorio
        numeric peso
    }
    avance_elemento_proceso {
        integer id PK
        integer componente_id FK
        integer proceso_id FK
        integer ruta_version_proceso_id FK
        varchar estado
        integer cantidad_completada
        boolean aplica
        integer actualizado_por_id FK
    }
    personal_produccion {
        integer id PK
        varchar nombre
        varchar nombre_clave
        boolean activo
    }
    asignaciones_personal_proceso {
        integer id PK
        integer avance_id FK
        integer personal_id FK
        integer asignado_por_id FK
        varchar rol_trabajo
        varchar estado
    }
    sesiones_personal_proceso {
        integer id PK
        integer asignacion_id FK
        varchar estado
        timestamptz inicio
        timestamptz fin
        integer registrado_por_id FK
    }
    eventos_produccion {
        integer id PK
        integer ot_id FK
        integer avance_id FK
        integer asignacion_id FK
        integer sesion_id FK
        varchar tipo_evento
        numeric cantidad_delta
        integer usuario_id FK
        varchar idempotency_key UK
    }
    incidencias_produccion {
        integer id PK
        integer ot_id FK
        integer componente_id FK
        integer avance_id FK
        varchar severidad
        varchar estado
        integer reportada_por_id FK
        integer resuelta_por_id FK
    }
    eventos_auditoria {
        integer id PK
        integer ot_id FK
        integer usuario_id FK
        varchar accion
        varchar entidad_tipo
        varchar entidad_id
        jsonb antes_json
        jsonb despues_json
    }

    requerimientos_almacen {
        integer id PK
        integer ot_id FK
        integer revision_id FK
        varchar estado
    }
    requerimiento_almacen_items {
        integer id PK
        integer requerimiento_id FK
        integer revision_item_id FK
        varchar estado
        numeric cantidad_requerida
        numeric cantidad_entregada
    }
    eventos_requerimiento_almacen {
        integer id PK
        integer requerimiento_id FK
        integer item_id FK
        varchar tipo_evento
        integer usuario_id FK
    }
    entregas_almacen {
        integer id PK
        integer requerimiento_id FK
        varchar estado
        integer confirmada_por_id FK
    }
    entrega_almacen_items {
        integer id PK
        integer entrega_id FK
        integer requerimiento_item_id FK
        numeric cantidad
    }
    archivos_ot {
        integer id PK
        integer ot_id FK
        integer creado_por_id FK
        varchar storage_provider
        varchar storage_key
    }
    mensajes_ot {
        integer id PK
        integer ot_id FK
        integer autor_id FK
        text contenido
    }
    notificaciones {
        integer id PK
        integer usuario_id FK
        varchar tipo
        boolean leida
    }

    system_installation ||--o{ system_modules : configura
    usuarios ||--o{ usuario_roles : posee
    roles_sistema ||--o{ usuario_roles : asigna
    roles_sistema ||--o{ rol_permisos : agrupa
    permisos_sistema ||--o{ rol_permisos : concede
    catalogo_ot ||--o{ bloqueos_ot : puede_tener
    catalogo_ot ||--o{ packing_lists : contiene
    packing_lists ||--o{ importaciones_packing_list : recibe
    packing_lists ||--o{ packing_list_revisions : versiona
    importaciones_packing_list o|--o| packing_list_revisions : origina
    packing_list_revisions ||--|{ packing_list_revision_items : congela
    packing_list_revision_items ||--o| componentes_ot : genera
    packing_lists ||--o{ componentes_ot : conserva_legacy
    rutas_produccion ||--o{ ruta_versiones : versiona
    ruta_versiones ||--|{ ruta_version_procesos : define
    procesos_produccion ||--o{ ruta_version_procesos : referencia
    componentes_ot }o--o| ruta_versiones : ejecuta_con
    componentes_ot ||--o{ avance_elemento_proceso : progresa
    ruta_version_procesos ||--o{ avance_elemento_proceso : instancia
    procesos_produccion ||--o{ avance_elemento_proceso : tipifica
    avance_elemento_proceso ||--o{ asignaciones_personal_proceso : recibe
    personal_produccion ||--o{ asignaciones_personal_proceso : participa
    asignaciones_personal_proceso ||--o{ sesiones_personal_proceso : abre
    avance_elemento_proceso ||--o{ eventos_produccion : explica
    sesiones_personal_proceso o|--o{ eventos_produccion : contextualiza
    catalogo_ot ||--o{ incidencias_produccion : reporta
    componentes_ot o|--o{ incidencias_produccion : localiza
    catalogo_ot o|--o{ eventos_auditoria : audita
    usuarios o|--o{ eventos_auditoria : ejecuta

    catalogo_ot ||--o{ requerimientos_almacen : "PLANNED V5.7"
    packing_list_revisions ||--o{ requerimientos_almacen : "PLANNED V5.7"
    requerimientos_almacen ||--|{ requerimiento_almacen_items : "PLANNED V5.7"
    packing_list_revision_items ||--o{ requerimiento_almacen_items : "PLANNED V5.7"
    requerimientos_almacen ||--o{ eventos_requerimiento_almacen : "PLANNED V5.7"
    requerimientos_almacen ||--o{ entregas_almacen : "PLANNED V5.7"
    entregas_almacen ||--|{ entrega_almacen_items : "PLANNED V5.7"
    requerimiento_almacen_items ||--o{ entrega_almacen_items : "PLANNED V5.7"
    catalogo_ot ||--o{ archivos_ot : OPTIONAL
    catalogo_ot ||--o{ mensajes_ot : OPTIONAL
    usuarios ||--o{ notificaciones : OPTIONAL
```

> **Boundary FUTURE:** inventario global/Kardex, ERP, compras contables, IoT, portal externo y multi-tenancy no forman parte del modelo V5 y deliberadamente no tienen entidades en este ERD.

## Estado de implementación

Las entidades CORE hasta `eventos_auditoria`, `eventos_produccion` e `incidencias_produccion` tienen soporte de migración hasta V5.6. Warehouse está **PLANNED V5.7**. Las entidades de colaboración representan el objetivo OPTIONAL congelado; su reconciliación con las tablas legacy actuales se documenta por separado.
