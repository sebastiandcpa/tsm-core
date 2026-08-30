# Database V5 — análisis de brechas

**Estado:** reconciliación documental; no autoriza SQL, migraciones ni cambios ORM.

**Fuente funcional principal:** `TSM_CORE_OPERATING_MODEL.md`.

## 1. Conclusión ejecutiva

La V5 anterior acierta al normalizar rutas, trabajo real, RBAC, archivos y
trazabilidad, pero no puede implementarse tal como está. Sus brechas decisivas
son:

1. usa el lifecycle V4 (`NO_INICIADA/EN_PROCESO/...`) en vez del lifecycle OT aprobado;
2. registra importaciones, pero no revisiones inmutables ni líneas históricas de Packing List;
3. sigue usando `componentes_ot` simultáneamente como línea importada y ejecución;
4. modela la asignación con estados de trabajo (`EN_TRABAJO/PAUSADA`);
5. no enlaza el evento productivo con una sesión;
6. propone artículos, ubicaciones, ledger y existencias: inventario/Kardex que ahora es FUTURE;
7. no modela entregas internas parciales como un concepto propio;
8. no modela bloqueo OT, incidencias productivas, instalación ni módulos habilitados;
9. llama “Packing List o lote” a un concepto que el Operating Model decidió no convertir todavía en lote;
10. crea una instalación nueva útil como referencia, pero no documenta suficientemente la transición aditiva desde V4.

La decisión final conserva 25 tablas CORE y propone 8 OPTIONAL. No propone
tablas FUTURE: inventario, Calidad, Planeamiento, Logística y Comercial quedan
como extensiones explícitas, no como estructuras vacías.

## 2. Evidencia actual contrastada

- Alembic head documentado: `20260828_0019`.
- `packing_lists.version` es control de concurrencia, no revisión histórica.
- `/api/produccion/importar` bloquea el PL, elimina avances/componentes y crea
  otros nuevos; `importaciones_packing_list` solo conserva metadatos.
- `componentes_ot` mezcla ficha importada, categoría, ruta, suministro,
  operario, periodo, progreso legacy y alerta.
- `avance_elemento_proceso` ya es el mejor agregado normalizado, aunque hoy
  apunta directamente a proceso y orden mutable.
- `asignaciones_personal_proceso` prueba asignación, no trabajo ejecutado.
- `movimientos_almacen` es auditoría de cambio de estado, no movimiento físico.
- Almacén consume solo `PERNERIA`; `SUMINISTRO` no entra al flujo.
- `bitacora_ot` mezcla mensajes manuales y auditoría.
- documentos/fotos usan IDs de Google Drive como identidad de dominio.
- RBAC normalizado convive con `usuarios.rol` y permisos legacy de Kardex.
- `vw_ot_avances` V4 sustituye kg faltantes con cantidad; el servicio canónico no lo hace.

## 3. Matriz obligatoria de reconciliación

| Concepto | Operating Model | BD actual | V5 anterior | Decisión final |
|---|---|---|---|---|
| OT | Raíz; lifecycle controlado | `catalogo_ot`, 3 estados libres | Conserva lifecycle V4 | **CHANGE:** 7 estados aprobados; cancelación en estado + motivo; bloqueo y archivo ortogonales |
| Packing List | Contenedor técnico de OT | `packing_lists` | Permanece | **KEEP/CHANGE:** estado `BORRADOR/ACTIVO/ARCHIVADO` y revisión activa; `version` sigue siendo concurrencia |
| Packing List revision | Histórico confirmado e inmutable | No existe | No existe | **ADD:** `packing_list_revisions` |
| Importación PL | Candidata, validada, confirmada/rechazada | Metadatos posteriores al reemplazo | Linaje simple | **CHANGE:** candidato persistido, estado y vínculo a revisión confirmada |
| Componentes | Definición técnica separada de ejecución | `componentes_ot` mezcla dominios | Mantiene la mezcla | **CHANGE:** línea inmutable en `packing_list_revision_items`; ejecución FABRICACION en `componentes_ot` |
| Clasificación | `FABRICACION/PERNERIA/SUMINISTRO/OTRO` | string + `tipo` legacy | CHECK de string | **KEEP:** CHECK explícito en línea; no catálogo adicional |
| Lotes | No crear sin división real de cantidades | PL etiquetado como lote | PL descrito como lote/site | **REMOVE FROM V5:** no hay tabla lote; decisión futura condicionada |
| Procesos | Catálogo extensible | `procesos_produccion` | Permanece | **KEEP/CHANGE:** sin significado fijo de Despacho en core físico |
| Rutas | Familia estable | `rutas_produccion` mutable | Identidad estable | **KEEP** |
| Versiones de rutas | Publicadas e inmutables | No existen | `ruta_versiones` + pasos | **KEEP/ADD**, con publicación/retirada y paso versionado |
| Avance | Fuente `avance_elemento_proceso`, kg canónico | Normalizado + `*_real` | Apunta a paso versionado | **CHANGE:** paso versionado, estado de ejecución y cantidades; legacy temporal |
| Personal | Directorio operativo | `personal_produccion` | Permanece | **KEEP** |
| Asignaciones | Responsabilidad, no trabajo | vínculo simple | Mezcla `EN_TRABAJO/PAUSADA` | **CHANGE:** `PENDIENTE/ACTIVA/COMPLETADA/CANCELADA`, rol y vigencia |
| Sesiones | Intervalo real de trabajo | No existen | tabla propuesta | **ADD/CHANGE:** sesión enlazada a asignación; `ABIERTA/PAUSADA/CERRADA/ANULADA` |
| Eventos producción | Hechos inmutables | No existen | eventos sin sesión | **ADD/CHANGE:** evento enlazable a sesión, asignación y avance; delta/snapshot/motivo |
| Incidencias | Bloqueo/excepción resoluble | boolean `alerta` | No tabla | **ADD:** `incidencias_produccion` |
| Almacén | Handoff de fabricación | estado en componente | WMS/ledger completo | **CHANGE:** requerimiento, gestión y entrega; sin stock |
| Requerimientos | Cabecera por OT + revisión | Implícito | cabecera por OT + PL | **ADD/CHANGE:** origen obligatorio en revisión PL y lifecycle aprobado |
| Items requerimiento | Cantidades y saldos por línea | componente PERNERIA | artículo/SKU obligatorio | **ADD/CHANGE:** FK a línea de revisión; sin maestro SKU obligatorio |
| Movimientos | No confundir estado, entrega e inventario | historial de estado | ledger de stock | **REMOVE FROM TARGET:** `movimientos_almacen` V4 queda LEGACY; eventos de gestión + entregas reemplazan el flujo |
| Entregas | Hecho interno parcial/total | estado `Despachado` | salida de ledger | **ADD:** `entregas_almacen` + `entrega_almacen_items` |
| Calidad | OPTIONAL, sin workflow | placeholder/permisos | sin tablas | **DEFER:** punto de extensión; cero tablas V5 |
| Planeamiento | OPTIONAL, sin workflow | fechas OT/placeholder | sin tablas | **DEFER:** fechas OT; cero tablas V5 |
| Logística | OPTIONAL, despacho externo distinto | placeholder + `des` ambiguo | sin tabla propia | **DEFER:** resolver semántica antes de tablas |
| Documentos | Dominio neutral al proveedor | Drive | `archivos_ot` | **ADD:** `archivos_ot`, contexto opcional y proveedor neutral |
| Fotos | Archivo + publicación | tabla Drive separada | unificadas en archivos | **CHANGE:** categoría/visibilidad en `archivos_ot` |
| Mensajes | Conversación humana | `bitacora_ot.manual` | `mensajes_ot` | **ADD**, editable/borrable según política, separado de auditoría |
| Auditoría | Cambio técnico inmutable | `bitacora_ot.audit` | `eventos_auditoria` | **ADD**, before/after, request y actor snapshot |
| Notificaciones | Aviso derivado | No existen | tabla propuesta | **ADD OPTIONAL**, con referencia al hecho origen |
| Usuarios | Identidad | `usuarios` + rol legacy | normalizado | **KEEP/CHANGE:** sin `rol` tras corte RBAC |
| Roles | Agrupación práctica | normalizados | normalizados | **KEEP** |
| Permisos | Capacidades backend | normalizados, catálogo sobredimensionado | normalizados | **KEEP/CHANGE:** claves del Operating Model; retirar Kardex/portal no implementado |
| Módulos habilitados | enabled + permiso + contexto | hardcode/navigation | No existe | **ADD:** `system_modules`, configuración por instalación |

## 4. Lo válido de la V5 anterior

- identidad estable de rutas y versiones publicadas;
- `avance_elemento_proceso` como agregado de lectura;
- separación persona/asignación/sesión/evento como dirección general;
- RBAC normalizado;
- archivos neutrales al proveedor;
- mensajes, auditoría y notificaciones separados;
- uso de `timestamptz`, FKs restrictivas y migración aditiva;
- regla de no inventar kg y de no inventar timestamps históricos.

## 5. Lo que se elimina de la propuesta anterior

| Elemento anterior | Motivo |
|---|---|
| `articulos_almacen` | Maestro SKU/inventario no necesario para el handoff MES actual |
| `ubicaciones_almacen` | Ubicaciones físicas pertenecen al futuro inventario |
| `movimientos_almacen` V5 transaccional | Ledger de entradas/salidas/reservas excede V5 |
| `movimiento_almacen_items` | Detalle de ledger excede V5 |
| `vw_existencias_almacen` | No se afirmará stock sin inventario completo |
| estado OT `PAUSADA` | Pausa no es lifecycle OT; bloqueo es condición ortogonal |
| estados de asignación `EN_TRABAJO/PAUSADA` | Pertenecen a la sesión, no a la asignación |
| “Packing List/lote” como equivalencia | No existe batch ejecutable validado |

## 6. Conceptos nuevos o corregidos

- `system_installation` y `system_modules` para configuración no hardcodeada;
- `bloqueos_ot` para condición paralela y resoluble;
- `packing_list_revisions` y `packing_list_revision_items` inmutables;
- `componentes_ot.revision_item_id` como puente entre definición y ejecución;
- `incidencias_produccion` separada del boolean `alerta`;
- `eventos_requerimiento_almacen` para hechos de gestión sin llamarlos stock;
- `entregas_almacen` y sus ítems para entrega interna cuantitativa;
- vínculo explícito evento productivo ↔ sesión.

## 7. Decisiones de alcance

### Organización

**NEEDED NOW:** una fila `system_installation` con nombre, zona horaria, locale y
branding/configuración. **FUTURE MULTI-TENANT:** no se añade `organization_id`
a cada tabla ni aislamiento por tenant.

### Módulos

`system_modules` basta para una instalación. CORE no se apaga; OPTIONAL sí.
La autorización efectiva sigue siendo módulo habilitado + permiso + contexto.

### Read models

Dashboard, Seguimiento, resumen OT, personal por OT y porcentajes son consultas,
servicios o vistas recreables. No se almacenan porcentajes agregados.

### Lote

No existe en V5 final. Si el negocio confirma división de cantidades, la fase
futura deberá añadir lote y asignaciones cuantitativas sin copiar líneas.

## 8. Riesgos de migración

| Riesgo | Tratamiento |
|---|---|
| Estado V4 ambiguo | regla provisional + cola de revisión; nunca inferencia silenciosa |
| Reimportaciones previas destruyeron historia | preservar lo existente desde el corte; no inventar revisiones perdidas |
| Componente actual es definición y ejecución | revisión inicial snapshot + vínculo 1:1 conservando IDs |
| Progreso normalizado contradice `*_real` | normalizado gana; registrar discrepancia |
| Operario por texto ambiguo | enlazar solo coincidencia inequívoca |
| Almacén legacy no prueba cantidades entregadas | snapshot de estado, no entrega histórica inventada |
| `bitacora_ot` ambiguo | migrar `manual` a mensaje y `audit` a auditoría; otros tipos a revisión |
| Archivos Drive inaccesibles | migrar metadatos, no afirmar copia física |
| Permisos efectivos cambian | comparar matriz usuario/capacidad antes del corte |

## 9. Dictamen

La V5 anterior queda **SUPERADA como objetivo**, pero se conserva como evidencia
de diseño. La propuesta final es documental, aditiva y deliberadamente menor:
modela un MES de fabricación trazable, no un ERP/WMS.
