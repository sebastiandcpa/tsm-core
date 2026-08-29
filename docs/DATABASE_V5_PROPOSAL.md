# TSM Core Database V5 — propuesta de arquitectura

> **Estado:** propuesta para revisión. No es una migración ni autoriza cambios
> sobre PostgreSQL. El SQL complementario representa una instalación nueva y
> tampoco debe ejecutarse todavía.

## Principios de diseño

- La OT es la raíz de trazabilidad de producción, almacén, documentos y
  comunicaciones.
- `avance_elemento_proceso` es la fuente funcional de avance; las columnas
  `*_real` quedan como compatibilidad temporal.
- La configuración productiva se versiona. Una OT histórica nunca cambia al
  editar una ruta futura.
- Asignar personal y registrar trabajo ejecutado son hechos diferentes.
- Almacén separa requerimientos, artículos y movimientos. Un cambio de estado
  no se presenta como stock.
- RBAC normalizado reemplaza gradualmente a `usuarios.rol`.
- Mensajería, auditoría y notificaciones son dominios distintos.
- Los archivos usan identificadores neutrales de almacenamiento; Google Drive
  y Azure Blob son proveedores intercambiables.

## 1. Problemas de la base actual

1. **Avance duplicado.** `componentes_ot.hab_real` … `des_real` convive con
   `avance_elemento_proceso`. Agregar un proceso nuevo todavía puede exigir
   código y columnas legacy.
2. **Configuración de ruta duplicada.** `rutas_produccion/ruta_procesos` convive
   con `catalogo_ot.process_weights/active_processes` JSON. No existe una
   versión inmutable asociada al trabajo histórico.
3. **Cálculos incompatibles.** La vista `vw_ot_avances` usa cantidad como
   sustituto de peso cuando faltan kg. El contrato funcional aprobado no
   inventa peso: esos componentes se excluyen y se reportan.
4. **Asignación no equivale a ejecución.** La relación actual identifica a la
   persona asignada, pero no sus inicios, pausas, turnos, cantidades ni rol de
   trabajo.
5. **Almacén es un flujo de estados.** `estado_suministro` y
   `movimientos_almacen` registran cambios, pero no forman todavía un Kardex ni
   prueban existencias por artículo y ubicación.
6. **Estados libres.** OT, suministro y mensajes usan `varchar`; las variantes
   de mayúsculas, acentos o nombres pueden romper filtros y transiciones.
7. **RBAC mixto.** `usuarios.rol` y su fallback conviven con roles y permisos
   normalizados.
8. **`bitacora_ot` mezcla propósitos.** Guarda conversación manual y auditoría
   técnica; ambos tienen retención, acceso y estructura diferentes.
9. **Documentos ligados al proveedor.** `drive_file_id/drive_folder_id` impide
   migrar de Google Drive sin cambiar el modelo de dominio.
10. **Notificaciones inexistentes.** No hay destinatario, lectura, contador ni
    destino; `bitacora_ot` no debe reutilizarse para simularlos.
11. **Deriva entre ORM y migraciones.** Las reparaciones de esquema en runtime y
    los scripts de instalación paralelos pueden dejar entornos distintos.
12. **Fechas sin zona horaria.** Eventos operativos guardados como `timestamp`
    ingenuo dificultan auditoría y despliegues multizona.

## 2. Tablas que permanecen

| Tabla | Decisión V5 | Motivo |
|---|---|---|
| `catalogo_ot` | Permanece | Raíz de negocio de la OT. |
| `packing_lists` | Permanece | Agrupa sites/lotes e importaciones por OT. |
| `componentes_ot` | Permanece | Item técnico importado y unidad de trazabilidad. |
| `procesos_produccion` | Permanece | Catálogo extensible de procesos. |
| `rutas_produccion` | Permanece | Identidad estable de una familia de rutas. |
| `avance_elemento_proceso` | Permanece | Estado agregado actual por componente y paso. |
| `personal_produccion` | Permanece | Directorio operativo independiente de usuarios. |
| `importaciones_packing_list` | Permanece | Linaje de cada carga Excel. |
| `usuarios`, `roles_sistema`, `permisos_sistema` | Permanecen | Identidad y autorización. |
| `usuario_roles`, `rol_permisos` | Permanecen | Relaciones RBAC. |

## 3. Tablas que evolucionan

### `catalogo_ot`

- Conserva fechas programadas y estado.
- Deja de almacenar `process_weights` y `active_processes` al terminar la
  transición.
- Puede asociarse a una ruta por los componentes o por una asignación de ruta
  de OT si el negocio decide una sola ruta para toda la orden.
- El avance de producción y almacén continúa **derivado**, no almacenado.

### `componentes_ot`

- Sustituye `ruta_id` por `ruta_version_id` para congelar la definición usada.
- Mantiene ficha técnica, cantidad y peso real importado.
- Deja de mezclar producción con estados de abastecimiento cuando la migración
  de Almacén esté completa.

### `avance_elemento_proceso`

- Apunta al paso versionado `ruta_version_procesos`, del cual se obtiene el
  proceso, orden, obligatoriedad y peso.
- Conserva la cantidad completada como snapshot rápido.
- Los eventos explican cómo se llegó a ese snapshot.

### `asignaciones_personal_proceso`

- Mantiene solo `avance_id` y `personal_id` como vínculo de negocio; no duplica
  OT, componente ni proceso.
- Añade rol de trabajo, estado y periodo de asignación.
- Admite múltiples periodos de trabajo mediante sesiones/eventos sin reescribir
  el hecho de quién fue asignado.

### `movimientos_almacen`

- Evoluciona a cabecera transaccional. Los renglones y cantidades pasan a
  `movimiento_almacen_items`.
- Un movimiento confirmado es inmutable; una corrección se registra con otro
  movimiento compensatorio.

## 4. Tablas y campos legacy

| Elemento | Sustituto | Retiro propuesto |
|---|---|---|
| `componentes_ot.*_real` | `avance_elemento_proceso` | Solo tras backfill, reconciliación y un ciclo de versión sin lecturas legacy. |
| `componentes_ot.operario` | asignaciones + eventos | Después de migrar nombres y resolver ambigüedades. |
| `componentes_ot.estado_suministro` | requerimientos/items de Almacén | Después del corte de Almacén V5. |
| `catalogo_ot.process_weights` | pasos de ruta versionada | Después de congelar una versión para cada OT/componente. |
| `catalogo_ot.active_processes` | pasos de ruta versionada | Mismo corte anterior. |
| `usuarios.rol` | `usuario_roles` | Tras cobertura RBAC 100% y eliminación del fallback en código. |
| `ruta_procesos` mutable | `ruta_version_procesos` | Se conserva como adaptador hasta versionar todas las rutas. |
| `bitacora_ot` | `mensajes_ot` + `eventos_auditoria` | Dual write y posterior archivo en modo lectura. |
| `fotos_seguimiento` / `documentos_seguimiento` | `archivos_ot` | Tras copiar metadatos y validar objetos en el proveedor actual. |
| `vw_ot_avances` V4 | vista V5 basada en kg válidos | Reemplazo coordinado con el servicio central. |

No se elimina ninguno de estos elementos en esta fase.

## 5. Tablas nuevas propuestas

### Rutas versionadas

- `ruta_versiones`: número de versión, estado (`borrador`, `publicada`,
  `retirada`) y vigencia.
- `ruta_version_procesos`: proceso, orden, peso y obligatoriedad inmutables
  dentro de una versión publicada.

### Trabajo real de personal

- `asignaciones_personal_proceso` ampliada: asignación y responsabilidad.
- `sesiones_personal_proceso`: intervalos reales por persona, avance y turno.
- `eventos_produccion`: inicio, pausa, reanudación, avance, finalización o
  ajuste. Enlaza `avance_id`; `asignacion_id` es opcional para ajustes de
  sistema. No duplica `personal_id`, porque se obtiene de la asignación.

Estados de asignación propuestos: `ASIGNADA`, `EN_TRABAJO`, `PAUSADA`,
`FINALIZADA`, `CANCELADA`. Antes de migrar deben validarse con planta.

### Almacén

- `articulos_almacen`: identidad estable del artículo/SKU y unidad base.
- `ubicaciones_almacen`: ubicaciones físicas jerárquicas o simples.
- `requerimientos_almacen`: cabecera por OT y, opcionalmente, Packing List.
- `requerimiento_almacen_items`: componente origen, artículo, cantidad
  requerida y estado explícito.
- `movimientos_almacen`: cabecera confirmada de entrada, salida, reserva,
  liberación, devolución o ajuste.
- `movimiento_almacen_items`: artículo, cantidad y ubicaciones origen/destino.
- `vw_existencias_almacen`: saldo derivado del ledger; nunca editable.

El avance V5 recomendado es:

`Σ(cantidad_requerida × factor_estado) / Σ(cantidad_requerida) × 100`

con factores versionados por regla funcional: `SOLICITADO=0`, `EN_COMPRA=25`,
`RECIBIDO=50`, `PREPARADO=75`, `ENTREGADO=100`, `NO_DISPONIBLE=0`.
`CANCELADO` se excluye. Estos factores miden **flujo de atención**, no stock.

### Comunicación, auditoría y archivos

- `mensajes_ot`: conversación visible de una OT.
- `eventos_auditoria`: actor, acción, entidad, identificador y cambios JSON.
- `notificaciones`: destinatario, mensaje, URL, lectura y fechas.
- `archivos_ot`: metadatos neutrales (`storage_provider`, `container_name`,
  `storage_key`, `metadata_json`) para fotos, planos y otros documentos.

## 6. Relaciones

```mermaid
erDiagram
    CATALOGO_OT ||--o{ PACKING_LISTS : contiene
    PACKING_LISTS ||--o{ COMPONENTES_OT : agrupa
    PACKING_LISTS ||--o{ IMPORTACIONES_PACKING_LIST : recibe

    RUTAS_PRODUCCION ||--o{ RUTA_VERSIONES : versiona
    RUTA_VERSIONES ||--|{ RUTA_VERSION_PROCESOS : define
    PROCESOS_PRODUCCION ||--o{ RUTA_VERSION_PROCESOS : participa
    RUTA_VERSIONES ||--o{ COMPONENTES_OT : aplicada_a
    COMPONENTES_OT ||--o{ AVANCE_ELEMENTO_PROCESO : progresa
    RUTA_VERSION_PROCESOS ||--o{ AVANCE_ELEMENTO_PROCESO : gobierna

    AVANCE_ELEMENTO_PROCESO ||--o{ ASIGNACIONES_PERSONAL_PROCESO : asigna
    PERSONAL_PRODUCCION ||--o{ ASIGNACIONES_PERSONAL_PROCESO : trabaja
    ASIGNACIONES_PERSONAL_PROCESO ||--o{ SESIONES_PERSONAL_PROCESO : registra
    AVANCE_ELEMENTO_PROCESO ||--o{ EVENTOS_PRODUCCION : genera
    ASIGNACIONES_PERSONAL_PROCESO o|--o{ EVENTOS_PRODUCCION : ejecuta

    CATALOGO_OT ||--o{ REQUERIMIENTOS_ALMACEN : solicita
    PACKING_LISTS o|--o{ REQUERIMIENTOS_ALMACEN : origina
    REQUERIMIENTOS_ALMACEN ||--|{ REQUERIMIENTO_ALMACEN_ITEMS : detalla
    COMPONENTES_OT o|--o{ REQUERIMIENTO_ALMACEN_ITEMS : referencia
    ARTICULOS_ALMACEN ||--o{ REQUERIMIENTO_ALMACEN_ITEMS : identifica
    MOVIMIENTOS_ALMACEN ||--|{ MOVIMIENTO_ALMACEN_ITEMS : contiene
    ARTICULOS_ALMACEN ||--o{ MOVIMIENTO_ALMACEN_ITEMS : mueve
    UBICACIONES_ALMACEN o|--o{ MOVIMIENTO_ALMACEN_ITEMS : origen_destino

    USUARIOS ||--o{ USUARIO_ROLES : posee
    ROLES_SISTEMA ||--o{ USUARIO_ROLES : asigna
    ROLES_SISTEMA ||--o{ ROL_PERMISOS : contiene
    PERMISOS_SISTEMA ||--o{ ROL_PERMISOS : habilita

    CATALOGO_OT ||--o{ ARCHIVOS_OT : documenta
    CATALOGO_OT ||--o{ MENSAJES_OT : conversa
    USUARIOS ||--o{ NOTIFICACIONES : recibe
    USUARIOS o|--o{ EVENTOS_AUDITORIA : actua
```

La consulta “todo el personal que trabajó en una OT” conserva una ruta clara:

`OT → Packing List → Componente → Avance → Asignación → Personal`

y el trabajo real se obtiene como:

`Asignación → Sesiones/Eventos`.

## 7. Claves foráneas

- Datos dependientes de OT (`packing_lists`, mensajes, archivos,
  requerimientos) usan `ON DELETE CASCADE` solo cuando carecen de valor fuera
  de la OT.
- Catálogos (`procesos`, artículos, ubicaciones, roles, permisos) usan
  `RESTRICT` para impedir pérdida histórica.
- Usuarios actores usan `SET NULL`; auditoría conserva el nombre/snapshot en
  `metadata_json` cuando sea necesario.
- `avance_elemento_proceso.ruta_version_proceso_id` usa `RESTRICT`; una ruta
  publicada es inmutable.
- `asignaciones_personal_proceso` no repite claves derivables de `avance_id`.
- Items de requerimiento permiten `component_id NULL` para compras manuales,
  pero exigen `articulo_id`.
- Movimientos confirmados no se eliminan en operación normal.

## 8. Índices

Mínimos para V5:

- `catalogo_ot (archivado, estado, fecha_termino)` y `UNIQUE (ot)`.
- `packing_lists (ot_id, archivado, orden)`.
- `componentes_ot (pl_id)`, `(ruta_version_id)`, `(categoria)` y búsqueda por
  `marca`.
- `avance_elemento_proceso (componente_id, ruta_version_proceso_id)` único.
- `asignaciones_personal_proceso (personal_id, estado)` y `(avance_id)`.
- `sesiones_personal_proceso (asignacion_id, inicio)`.
- `eventos_produccion (avance_id, fecha_hora)` y `(asignacion_id, fecha_hora)`.
- `requerimientos_almacen (ot_id, estado)`.
- `requerimiento_almacen_items (requerimiento_id, estado)` y
  `(articulo_id, estado)`.
- `movimientos_almacen (fecha_hora, tipo)`; detalles por `(articulo_id,
  ubicacion_origen_id)` y `(articulo_id, ubicacion_destino_id)`.
- `mensajes_ot (ot_id, fecha_creacion)`.
- `notificaciones (usuario_destino_id, leido, fecha_creacion DESC)` con índice
  parcial `WHERE leido = false`.
- `archivos_ot (ot_id, categoria, visible)` y clave de proveedor única.
- `eventos_auditoria (entidad_tipo, entidad_id, fecha_creacion)`.

## 9. Constraints y reglas

- Cantidades, pesos y áreas no negativos; cantidades de avance no superan la
  cantidad del componente.
- Fechas fin no anteriores a inicio.
- La suma de pesos aplicables de una ruta publicada debe ser mayor que cero;
  el service normaliza por la suma real y no exige que sea exactamente 100.
- Una sola versión publicada activa por ruta y número de versión único.
- Una asignación activa única por `(avance_id, personal_id)`; el histórico se
  conserva mediante estado y sesiones.
- Sesiones no se solapan para una misma asignación. Esta regla requiere
  `EXCLUDE USING gist` o validación transaccional.
- Estados y tipos críticos usan `CHECK` inicialmente; catálogos solo cuando el
  usuario de negocio deba administrarlos.
- El ledger rechaza cantidad cero y movimientos no balanceados según su tipo.
- `storage_provider + container_name + storage_key` es único.
- `notificaciones.fecha_lectura` es nula si `leido=false` y obligatoria si
  `leido=true`.
- Eventos y movimientos confirmados son append-only; correcciones generan un
  nuevo registro.

## 10. Estrategia de migración

1. Crear estructuras V5 de forma aditiva, sin borrar ni renombrar campos V4.
2. Versionar cada ruta actual como versión 1 publicada; copiar orden, peso y
   obligatoriedad.
3. Asociar cada componente a la versión correspondiente. Para componentes sin
   ruta, construir una versión de compatibilidad a partir del JSON legacy y
   marcarla como tal.
4. Completar `avance_elemento_proceso` desde `*_real` únicamente donde no exista
   fila normalizada. Registrar discrepancias, no sobrescribirlas.
5. Recalcular un informe de reconciliación por OT con kg válidos. Componentes
   sin kg se reportan y permanecen fuera del denominador.
6. Ampliar asignaciones; migrar `operario` por nombre normalizado solo cuando la
   coincidencia sea inequívoca.
7. Crear eventos iniciales de tipo `MIGRACION_SNAPSHOT`; no inventar horas de
   inicio o fin históricas.
8. Generar requerimientos desde componentes de pernería y mapear cada estado
   legacy; conservar `movimientos_almacen` original hasta reconciliar.
9. Copiar metadatos Drive a `archivos_ot` sin mover archivos físicos.
10. Separar `bitacora_ot.tipo='manual'` a mensajes y el resto a auditoría,
    conservando IDs de origen en metadata.
11. Completar `usuario_roles` desde `usuarios.rol`; comparar permisos efectivos
    antes y después.
12. Activar dual read/dual write por una versión de aplicación, medir usos
    legacy y bloquear nueva escritura legacy.
13. Cambiar servicios y vistas a V5. Validar FK/constraints inicialmente
    `NOT VALID` y luego `VALIDATE CONSTRAINT`.
14. Retirar vistas/adaptadores y columnas legacy solo tras backup, ensayo de
    rollback y aprobación explícita.

## 11. Compatibilidad con el código actual

- El service `utils/production_progress.py` ya encapsula la fórmula física y
  aísla el fallback legacy. Puede adaptarse a pasos versionados sin cambiar sus
  consumidores.
- Dashboard, Catálogo, Producción, Seguimiento y Almacén consumen la misma
  definición de avance de OT.
- Durante la transición, una vista de compatibilidad puede exponer los nombres
  V4, pero no debe volver a usar cantidad como peso ficticio.
- `componentes_ot.*_real`, `operario`, `estado_suministro`, `usuarios.rol` y
  `bitacora_ot` siguen disponibles hasta que telemetría de código pruebe cero
  lecturas/escrituras.
- La abstracción de almacenamiento conserva Google Drive como proveedor inicial
  y permite Azure Blob sin cambiar las entidades de dominio.
- No se modifica autenticación ni autorización de rutas en esta propuesta.

## 12. Riesgos y controles

| Riesgo | Control |
|---|---|
| Backfill contradice filas normalizadas | La fila normalizada gana; discrepancia a tabla/informe de reconciliación. |
| Componentes sin kg alteran porcentajes | Excluir, contar y mostrar; nunca sustituir por cantidad. |
| Rutas JSON no equivalen a rutas normalizadas | Versión de compatibilidad identificada y revisión por OT. |
| Nombres de operario ambiguos | No enlazar automáticamente; cola de resolución manual. |
| Estados de almacén no representan stock | Mantener etiqueta “avance del flujo” hasta ledger confirmado. |
| Doble escritura diverge | Idempotency key, transacción única y métricas de comparación. |
| Bloqueo al validar constraints | Crear `NOT VALID`, backfill por lotes, validar fuera de hora punta. |
| Eliminación prematura de legacy | Dos releases: lectura V5 primero, retiro posterior con aprobación. |
| Eventos históricos sin horas reales | Snapshot de migración explícito; no fabricar timestamps. |
| Proveedor de archivos no disponible | Metadatos primero, copia física con checksum y reintentos. |
| Permisos efectivos cambian | Matriz usuario/permiso antes y después, pruebas de denegación. |

## 13. Orden exacto de migraciones Alembic propuesto

El head actual es `20260828_0019`. Los nombres siguientes son reservados para
revisión; **no se crean en esta fase**.

1. `202609xx_0020_v5_route_versioning_base`
   - crea `ruta_versiones`, `ruta_version_procesos` y claves/índices aditivos.
2. `202609xx_0021_v5_route_and_progress_backfill`
   - versiona rutas, vincula componentes, completa ausencias normalizadas y
     genera informe de reconciliación.
3. `202609xx_0022_v5_personnel_work_tracking`
   - amplía asignaciones y crea sesiones/eventos de producción.
4. `202609xx_0023_v5_warehouse_requirements_and_ledger`
   - crea artículos, ubicaciones, requerimientos y ledger de movimientos;
     backfill de pernería sin inventar stock inicial.
5. `202609xx_0024_v5_storage_neutral_files`
   - crea `archivos_ot` y copia metadatos Drive.
6. `202609xx_0025_v5_messages_audit_notifications`
   - crea mensajes, auditoría y notificaciones; dual write controlado.
7. `202609xx_0026_v5_rbac_cutover`
   - completa roles normalizados y desactiva el fallback para usuarios
     reconciliados.
8. `202609xx_0027_v5_compatibility_views`
   - publica vistas V5 de avance, personal por OT y existencias; mantiene
     adaptadores V4 temporales.
9. `202609xx_0028_v5_validate_constraints`
   - valida FK/checks, índices concurrentes y reportes de consistencia.
10. `202609xx_0029_v5_remove_legacy_fields`
    - **migración destructiva diferida**: retira `*_real`, JSON de rutas,
      `usuarios.rol`, estados mezclados y tablas/vistas sustituidas. Requiere
      autorización separada, backup probado y al menos una versión estable sin
      accesos legacy.

## Contrato de avance vigente en Fase A

Para cada componente de fabricación:

1. Por proceso aplicable:
   `ratio = clamp(cantidad_completada / cantidad, 0, 1)`.
2. Peso: `ruta_procesos.peso`; si es nulo,
   `procesos_produccion.peso_default`.
3. Despacho (`des`) no participa del avance físico de fabricación.
4. `avance_componente = Σ(ratio × peso) / Σ(pesos aplicables) × 100`.
5. Kg del componente: `peso_total_kg > 0`; en su defecto
   `peso_unitario_kg × cantidad > 0`; de otro modo se excluye y se contabiliza.
6. `avance_OT = Σ(kg × avance_componente) / Σ(kg)` sobre componentes de
   fabricación de todos los Packing Lists no archivados.
7. Sin kg válidos, el resultado es 0; no hay división por cero.
8. `*_real` y JSON legacy se usan solo si el componente no tiene ninguna fila
   normalizada aplicable.

## Decisiones pendientes de negocio antes de implementar

- Estados y transiciones definitivos de asignaciones y sesiones.
- Si una OT admite una sola ruta versionada o rutas distintas por componente.
- Qué evento de Almacén significa “entregado” para cada tipo de suministro.
- Tratamiento de stock inicial y unidades convertibles.
- Retención de mensajes, auditoría, eventos y archivos.
- Canales y reglas que crean notificaciones; la tabla no implica envío de
  correo, push ni SMS.

