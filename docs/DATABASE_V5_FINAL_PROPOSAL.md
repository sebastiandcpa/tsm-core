# TSM Core Database V5 — propuesta final reconciliada

**STATUS: DESIGN FREEZE — READY FOR IMPLEMENTATION**

**DO NOT EXECUTE DIRECTLY.** La transición se implementará exclusivamente con
migraciones Alembic aprobadas y ensayadas sobre una copia V4.

> **Firma funcional propuesta:** este documento + `TSM_CORE_OPERATING_MODEL.md`.
> Sigue siendo diseño. No autoriza migraciones, ORM, ejecución SQL ni PostgreSQL.

## 1. Decisiones congelables

1. La OT es la raíz de trazabilidad y usa `BORRADOR`, `PREPARACION`,
   `EN_EJECUCION`, `EN_FINALIZACION`, `COMPLETADA`, `CERRADA`, `CANCELADA`.
2. Bloqueo y archivado son condiciones ortogonales. La cancelación es un estado
   terminal con motivo, actor y fecha.
3. Packing List es contenedor; revisión es snapshot técnico inmutable;
   importación es el candidato que puede confirmarse o rechazarse.
4. No existe entidad lote en V5. PL/site no se renombra ni simula como lote.
5. Una línea de revisión es definición técnica; `componentes_ot` es la ejecución
   productiva creada solo para una línea `FABRICACION`.
6. La clasificación es un CHECK práctico, no una tabla catálogo.
7. Ruta publicada es inmutable; el componente apunta a la versión ejecutada.
8. `avance_elemento_proceso` es el agregado canónico. Eventos explican sus cambios.
9. Asignación, sesión y evento son conceptos y tablas diferentes.
10. Almacén resuelve requerimiento → gestión → disponibilidad → entrega interna.
    No modela saldo, SKU, ubicación, reserva, Kardex ni inventario financiero.
11. Eventos productivos, auditoría, mensajes y notificaciones nunca comparten tabla.
12. Dashboard/Seguimiento/Reportes son read models; no almacenan porcentajes.
13. RBAC normalizado sustituye `usuarios.rol` tras compatibilidad y pruebas.
14. Una instalación tiene configuración y módulos habilitados; multi-tenant es futuro.

## 2. Convenciones

- PostgreSQL 15+, PK/FK `integer` coherentes con el esquema actual y fechas
  operativas `timestamptz` UTC. No se autoriza una conversión masiva a `bigint`.
- Estados críticos: `varchar + CHECK` durante V5; no enums PostgreSQL difíciles de migrar.
- JSONB solo para metadata, payload de candidato/evento y configuración; no para
  relaciones o estado principal.
- actores borrados usan `SET NULL` y conservan `actor_nombre` snapshot.
- datos históricos operativos usan `RESTRICT` o archivo lógico, no cascadas destructivas.
- tablas append-only: eventos productivos, eventos de requerimiento, entregas
  confirmadas y auditoría.

## 3. Catálogo final y clasificación

### CORE — 25 tablas

| # | Tabla | Acción | Dominio |
|---:|---|---|---|
| 1 | `system_installation` | ADD | configuración |
| 2 | `system_modules` | ADD | configuración |
| 3 | `usuarios` | CHANGE | identidad |
| 4 | `roles_sistema` | KEEP | identidad |
| 5 | `permisos_sistema` | KEEP/CHANGE seed | identidad |
| 6 | `usuario_roles` | KEEP | identidad |
| 7 | `rol_permisos` | KEEP | identidad |
| 8 | `catalogo_ot` | CHANGE | órdenes |
| 9 | `bloqueos_ot` | ADD | órdenes |
| 10 | `packing_lists` | CHANGE | definición técnica |
| 11 | `packing_list_revisions` | ADD | definición técnica |
| 12 | `importaciones_packing_list` | CHANGE | definición técnica |
| 13 | `packing_list_revision_items` | ADD | definición técnica |
| 14 | `componentes_ot` | CHANGE | producción |
| 15 | `procesos_produccion` | KEEP | producción |
| 16 | `rutas_produccion` | KEEP | producción |
| 17 | `ruta_versiones` | ADD | producción |
| 18 | `ruta_version_procesos` | ADD | producción |
| 19 | `avance_elemento_proceso` | CHANGE | producción |
| 20 | `personal_produccion` | KEEP | producción |
| 21 | `asignaciones_personal_proceso` | CHANGE | producción |
| 22 | `sesiones_personal_proceso` | ADD | producción |
| 23 | `eventos_produccion` | ADD | producción/trazabilidad |
| 24 | `incidencias_produccion` | ADD | producción |
| 25 | `eventos_auditoria` | ADD | trazabilidad |

### OPTIONAL — 8 tablas

| # | Tabla | Acción | Módulo |
|---:|---|---|---|
| 1 | `requerimientos_almacen` | ADD | warehouse |
| 2 | `requerimiento_almacen_items` | ADD | warehouse |
| 3 | `eventos_requerimiento_almacen` | ADD | warehouse |
| 4 | `entregas_almacen` | ADD | warehouse |
| 5 | `entrega_almacen_items` | ADD | warehouse |
| 6 | `archivos_ot` | ADD | documents |
| 7 | `mensajes_ot` | ADD | messages |
| 8 | `notificaciones` | ADD | notifications |

### FUTURE — 0 tablas en el target V5

Inventario/Kardex, Calidad, Planeamiento avanzado, Logística externa, Comercial,
ERP, portal, IoT y multi-tenancy tienen puntos de extensión, pero ninguna tabla
ficticia en V5.

## 4. ERD final por dominios

### CORE e identidad

```mermaid
erDiagram
    SYSTEM_INSTALLATION ||--o{ SYSTEM_MODULES : habilita
    USUARIOS ||--o{ USUARIO_ROLES : posee
    ROLES_SISTEMA ||--o{ USUARIO_ROLES : asigna
    ROLES_SISTEMA ||--o{ ROL_PERMISOS : contiene
    PERMISOS_SISTEMA ||--o{ ROL_PERMISOS : habilita
    CATALOGO_OT ||--o{ BLOQUEOS_OT : puede_tener
    USUARIOS o|--o{ BLOQUEOS_OT : actua
```

### Packing List y Producción

```mermaid
erDiagram
    CATALOGO_OT ||--o{ PACKING_LISTS : contiene
    PACKING_LISTS ||--o{ PACKING_LIST_REVISIONS : versiona
    PACKING_LISTS ||--o{ IMPORTACIONES_PACKING_LIST : recibe
    IMPORTACIONES_PACKING_LIST o|--o| PACKING_LIST_REVISIONS : confirma
    PACKING_LIST_REVISIONS ||--|{ PACKING_LIST_REVISION_ITEMS : congela
    PACKING_LIST_REVISION_ITEMS o|--o| COMPONENTES_OT : fabrica
    RUTAS_PRODUCCION ||--o{ RUTA_VERSIONES : versiona
    RUTA_VERSIONES ||--|{ RUTA_VERSION_PROCESOS : define
    PROCESOS_PRODUCCION ||--o{ RUTA_VERSION_PROCESOS : participa
    RUTA_VERSIONES ||--o{ COMPONENTES_OT : aplicada
    COMPONENTES_OT ||--o{ AVANCE_ELEMENTO_PROCESO : ejecuta
    RUTA_VERSION_PROCESOS ||--o{ AVANCE_ELEMENTO_PROCESO : gobierna
    AVANCE_ELEMENTO_PROCESO ||--o{ ASIGNACIONES_PERSONAL_PROCESO : asigna
    PERSONAL_PRODUCCION ||--o{ ASIGNACIONES_PERSONAL_PROCESO : recibe
    ASIGNACIONES_PERSONAL_PROCESO ||--o{ SESIONES_PERSONAL_PROCESO : trabaja
    SESIONES_PERSONAL_PROCESO o|--o{ EVENTOS_PRODUCCION : contextualiza
    AVANCE_ELEMENTO_PROCESO ||--o{ EVENTOS_PRODUCCION : modifica
    CATALOGO_OT ||--o{ INCIDENCIAS_PRODUCCION : presenta
```

### Warehouse

```mermaid
erDiagram
    CATALOGO_OT ||--o{ REQUERIMIENTOS_ALMACEN : solicita
    PACKING_LIST_REVISIONS ||--o{ REQUERIMIENTOS_ALMACEN : origina
    REQUERIMIENTOS_ALMACEN ||--|{ REQUERIMIENTO_ALMACEN_ITEMS : detalla
    PACKING_LIST_REVISION_ITEMS ||--o| REQUERIMIENTO_ALMACEN_ITEMS : origina
    REQUERIMIENTO_ALMACEN_ITEMS ||--o{ EVENTOS_REQUERIMIENTO_ALMACEN : registra
    REQUERIMIENTOS_ALMACEN ||--o{ ENTREGAS_ALMACEN : entrega
    ENTREGAS_ALMACEN ||--|{ ENTREGA_ALMACEN_ITEMS : contiene
    REQUERIMIENTO_ALMACEN_ITEMS ||--o{ ENTREGA_ALMACEN_ITEMS : atiende
```

### Trazabilidad, comunicación y documentos

```mermaid
erDiagram
    CATALOGO_OT ||--o{ EVENTOS_AUDITORIA : contextualiza
    CATALOGO_OT ||--o{ MENSAJES_OT : conversa
    CATALOGO_OT ||--o{ ARCHIVOS_OT : documenta
    USUARIOS ||--o{ NOTIFICACIONES : recibe
    USUARIOS o|--o{ EVENTOS_AUDITORIA : actua
    USUARIOS o|--o{ MENSAJES_OT : escribe
```

Estos diagramas son deliberadamente separados. No existe una tabla transversal
“bitácora” que mezcle semánticas.

## 5. Lifecycle y estructura por agregado

### 5.1 OT

`catalogo_ot.estado_operacional` usa el lifecycle aprobado. `fecha_termino`
permite `NULL`: una OT puede no conocer todavía su término en BORRADOR,
PREPARACION o EN_EJECUCION. El check de periodo solo se evalúa cuando existe.
No se añaden todavía otras fechas planificadas/reales.

`cancelada` no es
boolean: `CANCELADA` es terminal y exige motivo/actor/fecha. `archivado` sigue
separado. Se conserva `cancelada_por_id` y también
`cancelada_por_nombre` como snapshot obligatorio para que la atribución no se
pierda si la cuenta se elimina o desactiva. Los bloqueos activos viven en `bloqueos_ot`; se admiten varios
históricos y, por defecto, uno activo por alcance/motivo funcional.

Mapeo V4 provisional:

| V4 | V5 candidata | Revisión |
|---|---|---|
| No Empezado | BORRADOR o PREPARACION | obligatoria según PL activo |
| En Proceso | EN_EJECUCION o EN_FINALIZACION | obligatoria según fabricación/puertas |
| Terminado | COMPLETADA | confirmar si existe cierre formal; nunca inferir CERRADA |

### 5.2 Packing List, importación y revisión

```text
packing_lists (contenedor y concurrencia)
  ├─ importaciones_packing_list (candidato/resultado)
  └─ packing_list_revisions (snapshots confirmados)
       └─ packing_list_revision_items (líneas inmutables)
```

- `packing_lists.version` permanece como optimistic lock.
- la revisión usa `numero_revision` único por PL;
- solo una revisión `ACTIVA` por PL (índice parcial);
- `origen_revision` es `IMPORTACION`, `MIGRACION` o `MANUAL`;
- `IMPORTACION` exige `importacion_id`; `MIGRACION` y `MANUAL` permiten NULL;
- no se crean importaciones ficticias durante el backfill;
- una importación `CONFIRMADA` referencia exactamente una revisión;
- el payload candidato puede almacenarse temporalmente en JSONB para confirmar
  atómicamente sin una segunda carga;
- reimportar crea revisión N+1 y marca N como `SUPERADA`; nunca borra N;
- filas históricas no se actualizan. Corrección = nueva revisión.

Cada línea usa `linea_numero`, una secuencia técnica única dentro de la
revisión. `fila_origen` es nullable y conserva la fila Excel solo cuando se
conoce; `clave_origen` es opcional para identificadores externos. Un snapshot
de migración asigna `linea_numero` de forma determinista (orden actual + PK),
pero nunca inventa `fila_origen`.

### 5.3 Línea técnica vs ejecución

`packing_list_revision_items` contiene fila, marca, cantidades, unidad, medidas,
pesos, material y clasificación. `componentes_ot` contiene únicamente la
identidad de ejecución de una línea `FABRICACION`, su ruta publicada y estado
administrativo de ejecución. Tiene `revision_item_id UNIQUE`.

Solo `PERNERIA` y `SUMINISTRO` pueden declarar
`gestionable_almacen=true`; cuando lo hacen, pueden originar un ítem de
requerimiento que referencia la misma línea técnica. `FABRICACION` crea
ejecución productiva y nunca requerimiento Warehouse. `OTRO` exige revisión.
PERNERIA/SUMINISTRO no crean componentes productivos. Esta separación elimina
`estado_suministro`, `operario`, `tipo` y la ficha duplicada del componente
después del corte legacy.

### 5.4 Lote

**No hay tabla lote.** La agregación actual sigue siendo PL/site. Una fase
futura solo podrá introducir lote si necesita dividir `cantidad` entre batches;
entonces deberá usar asignaciones cuantitativas, no copiar componentes.

### 5.5 Rutas y avance

- `ruta_versiones`: `BORRADOR/PUBLICADA/RETIRADA`; publicada inmutable.
- `ruta_version_procesos`: orden, obligatoriedad y peso congelados.
- `componentes_ot.ruta_version_id` solo acepta una versión publicada al liberar.
- `avance_elemento_proceso` tiene una fila por componente/paso, cantidad
  completada, estado (`PENDIENTE/LISTO/EN_EJECUCION/PAUSADO/BLOQUEADO/
  COMPLETADO/OMITIDO`) y fechas agregadas.
- el servicio canónico calcula avance por pesos de paso y kg válidos; Despacho
  externo no entra al avance físico.

La publicación de una ruta es una operación de service transaccional. Antes de
publicar valida orden continuo/válido, ausencia de procesos duplicados, pesos
no negativos y configuración compatible. Los pasos que
`cuenta_avance_fisico=true` deben sumar exactamente 100%; esta regla cross-row
no se implementa como CHECK SQL.

### 5.6 Asignación, sesión y evento

| Entidad | Responde | Estados |
|---|---|---|
| Asignación | ¿quién tiene responsabilidad? | `PENDIENTE/ACTIVA/COMPLETADA/CANCELADA` |
| Sesión | ¿cuándo trabajó realmente? | `ABIERTA/PAUSADA/CERRADA/ANULADA` |
| Evento | ¿qué hecho ocurrió? | inmutable; tipos controlados |

Tipos iniciales: `PROCESS_STARTED`, `PROCESS_PAUSED`, `PROCESS_RESUMED`,
`PRODUCTION_PROGRESS_RECORDED`, `PROCESS_COMPLETED`, `PRODUCTION_ADJUSTED`,
`ISSUE_REPORTED`, `MIGRATION_SNAPSHOT`. El evento enlaza el avance; sesión y
asignación son opcionales solo para ajustes de supervisor/sistema. Un ajuste
exige motivo y before/after en payload. No se adopta event sourcing: el avance
es snapshot transaccional reconciliable con eventos.

### 5.7 Incidencias

`incidencias_produccion` representa una excepción resoluble con alcance OT,
componente o paso, tipo, severidad, estado, descripción, reportante, resolución
y fechas. `componentes_ot.alerta` se depreca; un bloqueo OT puede referenciar
una incidencia causal sin convertir toda incidencia en bloqueo.

## 6. Warehouse final

### 6.1 Límite

Warehouse V5 no conoce existencias. Conoce lo requerido para una OT, su gestión
y lo entregado a Producción.

### 6.2 Modelo

- `requerimientos_almacen`: OT + revisión PL, solicitante, prioridad, estado.
- `requerimiento_almacen_items`: línea origen, cantidades requerida,
  preparada y entregada, unidad, estado y excepción. `cantidad_preparada`
  significa cantidad confirmada y separada para esa OT; no es existencia,
  Kardex ni saldo general de Almacén.
- `eventos_requerimiento_almacen`: cambio inmutable de gestión
  (`REQUESTED`, `PURCHASE_STARTED`, `PURCHASED`, `MARKED_UNAVAILABLE`,
  `PREPARED`, `CANCELLED_BALANCE`, `MIGRATION_SNAPSHOT`).
- `entregas_almacen`: cabecera confirmable, entregador, receptor y fecha.
- `entrega_almacen_items`: cantidad entregada contra un ítem.

Estados de cabecera: `BORRADOR`, `SOLICITADO`, `EN_GESTION`,
`PARCIALMENTE_ATENDIDO`, `ATENDIDO`, `CANCELADO`.

Estados de ítem: `PENDIENTE`, `EN_COMPRA`, `COMPRADO`, `DISPONIBLE`,
`PARCIALMENTE_ENTREGADO`, `ENTREGADO`, `NO_COMPRADO`, `CANCELADO`.

El estado de cabecera y `cantidad_entregada` son agregados transaccionales. Una
entrega confirmada es inmutable; corrección = anulación controlada + nueva
entrega. `NO_COMPRADO` exige motivo y no cuenta como atendido. La reimportación
reconcilia saldo: nunca borra una entrega confirmada.

Una entrega `CONFIRMADA` exige `fecha_entrega` y `recibido_por_nombre`.
`recibido_por_personal_id` se completa solo con coincidencia inequívoca.
Observación y archivo/foto son opcionales; una fotografía nunca bloquea la
entrega.

### 6.3 Avance Warehouse

El cumplimiento final se deriva de cantidad entregada / cantidad requerida
gestionable. Los factores 0/25/50/75/100 pueden seguir como métrica de madurez
de interfaz durante transición, pero no son stock ni una columna persistida.

## 7. Identidad, instalación y módulos

`system_installation` es singleton y almacena nombre de organización,
timezone, locale y branding/configuración. No se propaga `organization_id`:
V5 es single-installation. `system_modules.installation_id` referencia
explícitamente ese singleton, alineando SQL y ERD. `system_modules` cataloga `core`, `warehouse`,
`documents`, `messages`, `notifications`, `reports`, `planning`, `quality` y
`logistics`; CORE siempre habilitado. Comercial no se siembra.

Permisos iniciales se agrupan por capacidad práctica:

```text
orders.view/create/edit/prepare/block/complete/close/cancel/archive
packing_lists.view/edit/import/review/confirm/archive
production.view/release/assign/execute/adjust/complete
production.routes.manage/publish
production.incidents.create/resolve
warehouse.view/request/manage/deliver/cancel
messages.view/write/moderate
documents.view/upload/publish
reports.view/generate/export
users.manage roles.manage modules.manage audit.view
```

Calidad, Planeamiento y Logística reciben permisos solo al implementar su
workflow. Se retiran seeds de Kardex, ajustes de stock y portal cliente. La
protección real es backend; el sidebar solo proyecta.

## 8. Trazabilidad y archivos

- `eventos_produccion`: hechos de fabricación.
- `eventos_requerimiento_almacen` y entregas: hechos de Warehouse.
- `eventos_auditoria`: quién cambió qué, before/after, request y motivo.
- `mensajes_ot`: conversación humana.
- `notificaciones`: bandeja por destinatario y referencia al hecho origen.
- `archivos_ot`: metadatos neutrales con contexto OT y referencias opcionales.

No existe `eventos_operativos` genérico ni `bitacora` monstruosa: cada dominio
posee sus hechos estructurados. La auditoría puede observarlos sin reemplazarlos.
Google Drive comienza como `storage_provider='google_drive'`; migrar metadata
no mueve ni valida automáticamente el objeto físico.

### Retención inicial V5

- eventos de Producción, eventos de requerimiento y auditoría: indefinida;
- mensajes: soft delete, conservando el registro;
- archivos: conservar metadata mientras exista la OT;
- notificaciones: sin purga automática.

V5 no implementa jobs de purga. Cualquier política posterior requiere una
decisión de producto y migración separada.

## 9. Especificación de tablas nuevas

| Tabla | Por qué/owner | Cardinalidad y FK | Constraints/índices | Lifecycle/problema |
|---|---|---|---|---|
| `system_installation` | configuración CORE | singleton | `id=1` | elimina branding hardcodeado sin multi-tenant |
| `system_modules` | enablement CORE | N por instalación; FK al singleton | PK instalación+clave, categoría/enablement | módulo + permiso |
| `bloqueos_ot` | órdenes | N por OT; actor/resolvedor | índice activo por OT | bloqueo ortogonal y resoluble |
| `packing_list_revisions` | PL | N por PL; importación opcional según origen | unique PL+número; una activa; origen/importación coherentes | historia de reimportación y snapshot V4 |
| `packing_list_revision_items` | PL | N por revisión | unique revisión+línea técnica; fila origen nullable | snapshot técnico sin datos inventados |
| `ruta_versiones` | Producción | N por ruta | unique ruta+número; una actual | configuración histórica |
| `ruta_version_procesos` | Producción | N por versión | unique proceso y orden | paso inmutable |
| `sesiones_personal_proceso` | Producción | N por asignación | periodo válido; índice inicio | acredita trabajo real |
| `eventos_produccion` | Producción | N por avance/sesión | idempotency key; fecha/tipo | explica cambios sin event sourcing |
| `incidencias_produccion` | Producción | N por OT | alcance y resolución válidos | reemplaza alerta booleana |
| `requerimientos_almacen` | Warehouse | N por OT/revisión | código único; estado | handoff explícito |
| `requerimiento_almacen_items` | Warehouse | N por requerimiento | línea origen única; cantidades | saldo y excepción por línea |
| `eventos_requerimiento_almacen` | Warehouse | N por ítem | tipo/fecha/idempotencia | trazabilidad de gestión, no stock |
| `entregas_almacen` | Warehouse | N por requerimiento | código; confirmación | hecho de entrega interna |
| `entrega_almacen_items` | Warehouse | N por entrega | cantidad > 0; unique entrega+ítem | entrega parcial trazable |
| `archivos_ot` | Documents | N por OT | storage key única | neutraliza Drive |
| `mensajes_ot` | Messages | N por OT | texto no vacío; fecha | separa conversación |
| `eventos_auditoria` | CORE trace | N por entidad/OT | entidad+fecha, request | cambio técnico inmutable |
| `notificaciones` | Notifications | N por usuario | unread parcial | aviso separado del hecho |

## 10. Legacy y sustitución

| Legacy | Clasificación | Sustituto/corte |
|---|---|---|
| `componentes_ot.hab_real...des_real` | LEGACY/DEPRECATE | avance + eventos; retirar tras dos lecturas reconciliadas |
| `componentes_ot.operario` | LEGACY/DEPRECATE | asignación/sesión/evento |
| `componentes_ot.tipo` | LEGACY/DEPRECATE | clasificación de línea de revisión |
| `componentes_ot.estado_suministro` | LEGACY/DEPRECATE | ítem/eventos/entregas Warehouse |
| ficha técnica dentro de `componentes_ot` | LEGACY/CHANGE | `packing_list_revision_items`; compatibilidad temporal |
| `componentes_ot.alerta` | LEGACY/DEPRECATE | incidencias/bloqueos |
| `catalogo_ot.process_weights/active_processes` | LEGACY/DEPRECATE | versión de ruta |
| `ruta_procesos` | LEGACY/DEPRECATE | pasos versionados |
| `usuarios.rol` | LEGACY/DEPRECATE | RBAC normalizado |
| `bitacora_ot` | LEGACY/DEPRECATE | mensajes + auditoría; tipos ambiguos a revisión |
| `movimientos_almacen` V4 | LEGACY/DEPRECATE | eventos de gestión; no inferir entregas |
| `fotos_seguimiento/documentos_seguimiento` | LEGACY/DEPRECATE | archivos neutrales |
| `vw_ot_avances` | LEGACY/REPLACE | read model canónico sin peso ficticio |

Nada se borra durante la fase de backfill/compatibilidad.

## 11. Read models derivados

- avance físico de componente/PL/OT;
- progreso Warehouse por OT;
- personal asignado vs personal que realmente trabajó;
- resumen integral OT;
- dashboard por experiencia;
- actividad operativa (UNION controlada de eventos de dominio, no tabla propia).

Las vistas son recreables y no cuentan como tablas. React y `/api/v1` consumen
servicios; no reconstruyen fórmulas.

## 12. Secuencia Alembic futura

Partiendo de `20260828_0019`, y solo tras autorización:

1. **V5.1 foundations:** instalación, módulos, lifecycle OT, bloqueos y auditoría.
2. **V5.2 packing list revisions:** revisiones, líneas e importaciones candidatas.
3. **V5.3 revision backfill:** revisión `MIGRACION` por PL actual, líneas con
   secuencia técnica y `fila_origen` solo si existe; informe.
4. **V5.4 production route versions:** versiones/pasos y asociación de componentes.
5. **V5.5 production execution:** avance por paso, asignación, sesión, evento e incidencia.
6. **V5.6 production backfill:** `*_real`, rutas, operarios y discrepancias sin inventar horas.
7. **V5.7 warehouse handoff:** requerimientos, ítems, eventos y entregas.
8. **V5.8 warehouse backfill:** estados legacy como snapshots; cero entregas inventadas.
9. **V5.9 traceability/documents:** mensajes, auditoría, notificaciones y archivos neutrales.
10. **V5.10 RBAC/modules:** capacidades nuevas, matriz comparativa y corte gradual.
11. **V5.11 compatibility/read models:** dual read/write, vistas y métricas de divergencia.
12. **V5.12 validate:** FKs/checks `NOT VALID` → backfill → `VALIDATE`, índices.
13. **V5.13 cleanup FUTURO:** retiro destructivo separado, backup/rollback y autorización expresa.

## 13. Reconciliación sin pérdida

- OTs: conservar PK/código; mapear estado con reporte de ambigüedad.
- PLs: conservar PK; crear revisión inicial desde el snapshot actual.
- componentes: conservar PK de ejecución y crear línea de revisión vinculada.
- importaciones: conservar todas; asociar la última inequívoca a revisión inicial.
- avances: fila normalizada gana; legacy solo completa ausencias y genera diferencias.
- usuarios/roles: poblar relaciones y comparar permisos efectivos antes de retirar fallback.
- personal: asignaciones actuales permanecen; no se convierten en sesiones.
- movimientos Warehouse: conservar como LEGACY; crear snapshot de gestión, no entrega/stock.
- mensajes/auditoría: migrar tipos conocidos conservando `legacy_source_id` en metadata.
- archivos: copiar metadatos y proveedor; validar objetos por proceso aparte.

Cada backfill será idempotente, medible, reiniciable y acompañado por conteos,
huérfanos, hashes/IDs origen y diferencias antes/después.

### Ensayo obligatorio V4 → V5

Antes de tocar la BD real se restaurará una copia V4 aislada, se generará y
verificará un backup, se ejecutará la secuencia V5 completa, luego backfills,
reconciliación y tests. El resultado será un reporte sin datos sensibles que
compare OTs, Packing Lists, componentes, avance, usuarios, roles, personal,
Warehouse legacy, documentos y bitácora. Por cada grupo mostrará conteos
antes/después, huérfanos, filas omitidas, ambigüedades y discrepancias. Un
ensayo con discrepancias no explicadas bloquea la migración real.

## 14. Criterios de aceptación antes de implementar

1. lifecycle y mapeo V4 aprobados;
2. semántica de revisión PL aprobada;
3. confirmación explícita de que V5 no tendrá lote ni inventario;
4. tratamiento de SUMINISTRO gestionable definido;
5. receptor/evidencia mínima de entrega definida;
6. permisos efectivos esperados por rol aprobados;
7. ensayo de migración ejecutado sin discrepancias no explicadas;
8. backup y restauración verificados.

Hasta entonces, `docs/tsm_core_database_v5_final_proposed.sql` es referencia de
estructura para revisión humana y **NO DEBE EJECUTARSE**.
