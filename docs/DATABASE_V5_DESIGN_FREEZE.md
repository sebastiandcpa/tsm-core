# Database V5 — Design Freeze

**STATUS: DESIGN FREEZE — READY FOR IMPLEMENTATION**

**DO NOT EXECUTE DIRECTLY.** Este documento autoriza usar el diseño como entrada
de implementación futura; no autoriza migraciones, cambios ORM ni ejecución del
SQL propuesto.

La firma funcional congelada es:

```text
TSM_CORE_OPERATING_MODEL
        +
DATABASE_V5_FINAL_PROPOSAL
        +
tsm_core_database_v5_final_proposed.sql
        =
DATABASE V5 DESIGN FREEZE
```

## 1. Decisiones que no se reinterpretan durante la implementación

### 1.1 Orden de Trabajo

- lifecycle: `BORRADOR`, `PREPARACION`, `EN_EJECUCION`,
  `EN_FINALIZACION`, `COMPLETADA`, `CERRADA`, `CANCELADA`;
- bloqueo y archivado son condiciones ortogonales;
- `fecha_termino` permite NULL y su check de periodo solo aplica cuando existe;
- no se añaden en V5 otras fechas planificadas/reales de OT;
- cancelar exige motivo, fecha, `cancelada_por_id` nullable y
  `cancelada_por_nombre` snapshot obligatorio.

### 1.2 Packing List y revisiones

- Packing List es contenedor técnico, no lote;
- `packing_lists.version` continúa como control de concurrencia;
- revisión confirmada es inmutable y conserva sus líneas;
- `origen_revision`: `IMPORTACION`, `MIGRACION` o `MANUAL`;
- `IMPORTACION` exige `importacion_id`; los otros orígenes permiten NULL;
- el backfill no crea importaciones ficticias;
- solo una revisión puede estar `ACTIVA` por Packing List.

### 1.3 Identidad de línea

- `linea_numero` identifica unívocamente la línea dentro de la revisión;
- nuevas importaciones lo asignan según el orden normalizado confirmado;
- `fila_origen` es nullable y solo conserva una fila realmente conocida;
- `clave_origen` es opcional para un identificador externo;
- snapshots V4 asignan `linea_numero` determinista por orden actual + PK y no
  inventan `fila_origen`.

### 1.4 Tipos de identificador

- las PK/FK actuales permanecen `integer`;
- las tablas nuevas usan `integer` para ser coherentes con el esquema;
- no existe migración masiva `integer → bigint` en V5;
- `bigint` se reserva para valores que lo necesitan, como tamaño de archivo.

### 1.5 Clasificación y ownership

Clasificaciones permitidas: `FABRICACION`, `PERNERIA`, `SUMINISTRO`, `OTRO`.

- solo PERNERIA y SUMINISTRO pueden tener `gestionable_almacen=true`;
- una línea gestionable puede originar un ítem de requerimiento;
- FABRICACION origina ejecución productiva y nunca requerimiento Warehouse;
- OTRO exige revisión;
- PERNERIA/SUMINISTRO no crean `componentes_ot` productivos.

### 1.6 Producción

- definición técnica vive en `packing_list_revision_items`;
- ejecución FABRICACION vive en `componentes_ot`;
- `avance_elemento_proceso` es el agregado canónico;
- asignación, sesión y evento son entidades distintas;
- eventos son trazabilidad, no event sourcing completo;
- `*_real`, `operario`, `tipo`, `alerta` y JSON de rutas continúan legacy hasta
  backfill, reconciliación y corte autorizado.

### 1.7 Rutas

- una ruta publicada es inmutable;
- publicar valida en service: orden válido, procesos no duplicados, pesos
  válidos y configuración compatible;
- pesos de pasos que cuentan avance físico deben sumar 100%;
- la regla cross-row no se implementa mediante CHECK SQL.

### 1.8 Warehouse

- V5 modela requerimiento, gestión, preparación y entrega para fabricación;
- `cantidad_preparada` es cantidad confirmada y separada para esa OT;
- no representa existencia, Kardex ni saldo general;
- no existen artículos, ubicaciones, reservas ni ledger de inventario V5;
- `NO_COMPRADO` exige motivo y no equivale a requerimiento atendido.

### 1.9 Entregas

Una entrega `CONFIRMADA` exige:

- `fecha_entrega`;
- `recibido_por_nombre`;
- `recibido_por_personal_id` solo con coincidencia inequívoca.

Observación y evidencia documental/fotográfica son opcionales. Una entrega
confirmada es inmutable; se corrige mediante anulación controlada y nueva
entrega.

### 1.10 Retención

- `eventos_produccion`: indefinida;
- `eventos_requerimiento_almacen`: indefinida;
- `eventos_auditoria`: indefinida;
- `mensajes_ot`: soft delete conservando el registro;
- `archivos_ot`: conservar metadata mientras exista la OT;
- `notificaciones`: sin purga automática;
- V5 no implementa jobs de purga.

### 1.11 Instalación y módulos

- arquitectura single-installation;
- `system_installation` es singleton;
- `system_modules.installation_id` referencia explícitamente al singleton;
- no existe `organization_id` transversal ni multi-tenancy;
- visibilidad/uso = módulo habilitado + permiso + acceso al contexto.

### 1.12 Trazabilidad

- eventos productivos: `eventos_produccion`;
- hechos Warehouse: eventos de requerimiento + entregas;
- cambios técnicos: `eventos_auditoria`;
- conversación: `mensajes_ot`;
- avisos: `notificaciones`;
- no se crea una tabla bitácora genérica que mezcle estas semánticas.

## 2. Alcance excluido y congelado

V5 no incluye lote, inventario/Kardex, Calidad implementada, Planeamiento
avanzado, Logística externa, Comercial, multi-tenant, microservicios, CQRS ni
event sourcing completo.

## 3. Ensayo obligatorio V4 → V5

```text
copia aislada de BD V4
        ↓
backup + restauración verificada
        ↓
V5.1 ... V5.n
        ↓
backfills idempotentes
        ↓
reconciliación
        ↓
tests de invariantes/permisos
        ↓
reporte sin datos sensibles
```

### 3.1 Comparaciones mínimas

| Dominio | Verificación |
|---|---|
| OTs | PK/código, lifecycle mapeado, cancelación/archivo |
| Packing Lists | contenedores, revisión snapshot, revisión activa |
| Componentes | línea técnica y ejecución vinculadas sin pérdida |
| Avance | normalizado vs legacy y diferencias por OT |
| Usuarios | cuentas, estado activo y atribución |
| Roles/permisos | capacidades efectivas antes/después |
| Personal | directorio y asignaciones; cero sesiones inventadas |
| Warehouse legacy | estados snapshot; cero entregas/stock inventados |
| Documentos/fotos | metadata, proveedor y referencias |
| Bitácora | mensajes/auditoría migrados y tipos ambiguos reportados |

### 3.2 Salida obligatoria

Para cada dominio, el reporte muestra:

- conteos antes y después;
- huérfanos;
- filas omitidas y motivo;
- ambigüedades pendientes;
- discrepancias de datos o agregados;
- resultado PASS/BLOCKED.

No incluye nombres, mensajes, credenciales, URLs privadas ni contenido de
archivos. Una discrepancia no explicada, pérdida de FK o diferencia de permisos
efectivos marca `BLOCKED` e impide ejecutar sobre la BD real.

## 4. Regla de implementación

Alembic implementará el cambio de forma aditiva y por fases. Cada migración
debe seguir este freeze; cualquier desviación funcional requiere actualizar y
aprobar primero los documentos de diseño. La limpieza destructiva legacy queda
fuera de la primera implementación V5 y exige autorización separada.
