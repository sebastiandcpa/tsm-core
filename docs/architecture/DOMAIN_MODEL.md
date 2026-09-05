# TSM Core — Domain Model

## Latest override: Production V1 confirmed — 2026-09-05

The second owner mission resolves V1 completion/closure and defers Quality,
Dispatch and advanced supply/planning. Current contract is now
[OT Lifecycle](../product/OT_LIFECYCLE.md) and [V1 Scope](../product/MES_SCOPE.md),
superseding closure TBD/gates below. `COMPLETADA` means explicit production
completion while OT remains open; `CERRADA` is explicit Admin closure. Both
actions are Admin-only, roles accumulate, and no Quality/Dispatch gate applies.
Existing state column/version and BitacoraOT are reused; no new tables/columns.
Data-only permission revision `20260905_0026` is prepared, not applied to Neon.
The production execution service is retained, with shared OT-first locking.

## Reconstrucción contrastada con negocio — 2026-09-05

Esta sección actualiza las afirmaciones de implementación fechadas el 04-09 que
siguen debajo. Evidencia primaria leída localmente, sin modificarla:
`Downloads/TSM_Flujo_Macro_Negocio_v1.docx`,
`Downloads/ORGANIGRAMA - TSM SAC.xlsx`,
`Downloads/Matriz de Carpetas y Permisos por OT.xlsx`. El Word dice expresamente
que el uso directo por operarios y el momento de inspección están por validar.
El Excel diferencia PL de Ingeniería y PL final por embarque; no autoriza
convertir el MES en ERP. La misión del propietario confirma los cargadores del
alcance: Responsable MES / administrador del sistema y Producción Oficina.

### Modelo de producto y límites de agregados

La OT es el contexto operativo común, no un objeto que deba cargarse entero.
Su identidad enlaza alcance → planificación → abastecimiento → ejecución →
control de calidad → despacho, con referencias Drive y trazabilidad transversal.
Las consultas y transacciones se acotan al lote/componente/proceso afectado.

| Dominio | Hecho de negocio y persistencia actual | Objetivo / límite explícito |
|---|---|---|
| OT | `CatalogoOT`, identificador interno y código; `estado` legacy y `estado_operacional` distintos | Máquina de lifecycle, sin inferir equivalencia de históricos ni cerrar por un porcentaje |
| Alcance | `PackingList`, componentes, importaciones; estructuras de revisión existentes | Publicar revisiones preservando identidad. Ocultar menú PL NO elimina el dominio |
| Ruta | Catálogo y versiones con pasos; avance único componente/proceso | No duplicar una fila por trabajador, ni alterar ruta publicada con historial |
| Planificación | Fechas objetivo OT y fechas reales capturadas | Prioridad, fechas por proceso, bloqueos y plan vs. real; sin APS ni capacidad inventada |
| Abastecimiento | Estado declarado + `MovimientoAlmacen` | Requerimiento ≠ disponibilidad ≠ reserva ≠ entrega ≠ consumo. Hoy no hay stock, reservas ni consumo real |
| Producción | Asignación ≠ sesión ≠ evento ≠ avance | Asignar no demuestra trabajo; sesión registra un intervalo; evento explica un hecho; cantidad es proyección |
| Calidad | `lib` tiene avance, no inspecciones | Inspección → aprobado/observado/rechazado → NC/retrabajo/reinspección → liberación, pendiente granularidad/reglas |
| Despacho | `des` en ruta, peso físico cero; `Despachado` de suministro | Preparación, embarque, evidencia y cierre son hechos distintos, todavía sin agregado de embarque |
| Documentos | Fotos/documentos referenciados a Drive | `drive_folder_id` estable por OT propuesto; nombre es metadato mutable, no identidad |
| Trazabilidad | `EventoProduccion`, `BitacoraOT`, `MovimientoAlmacen`, incidentes y revisiones | Reutilizar estos registros; no nueva tabla genérica paralela de auditoría |

### Contratos operativos implementados en esta reconstrucción

Reglas comunes: usuario autenticado, permiso de la operación, avance vinculado a
OT y PL disponibles, fabricación aplicable, schema V5.5 declarado; no ejecutar
una OT operacional COMPLETADA/CERRADA/CANCELADA. Bloqueo del PL y del avance,
`expected_version`, transacción atómica y rollback ante error. HTTP no migra la BD.
Error de permiso 403, ausencia 404, versión/transición/relación inválida 409.
El estado legacy `Terminado` no se convierte automáticamente en lifecycle V5.

| Capacidad / actor actual | Comando y precondición | Transición, validación | Evento / persistencia / auditoría | Permiso y efecto aguas abajo |
|---|---|---|---|---|
| Consultar ejecución / lector Producción | GET execution por avance | OT/PL disponibles, resultados acotados | Sin escritura; asignaciones/sesiones/eventos/incidencias reales | `production.view`; contexto para fabricación |
| Asignar / Oficina | `assign`, personal activo y rol RESPONSABLE/APOYO | No duplicar persona ni responsable actual | Asignación ACTIVA + BitacoraOT; no evento de fabricación ficticio | `production.personnel.assign`; habilita sesión |
| Finalizar asignación / Oficina | `end-assignment`, sin sesiones no terminales | ACTIVA/PENDIENTE → COMPLETADA | Conserva historial + BitacoraOT | mismo permiso; no completa el proceso |
| Iniciar / registrador Oficina | `start`, asignación ACTIVA | Proceso no bloqueado/omitido/completo; una sesión por asignación | Sesión ABIERTA + PROCESS_STARTED | `production.edit`; permite registrar unidades |
| Pausar / Oficina | `pause`, sesión ABIERTA | → PAUSADA; proceso sigue EN_EJECUCION si otro trabajador está abierto | PROCESS_PAUSED, motivo opcional | `production.edit`; no descuenta cantidad |
| Reanudar / Oficina | `resume`, sesión PAUSADA | → ABIERTA; no resucitar bloqueado/omitido/completo | PROCESS_RESUMED | `production.edit`; vuelve a permitir registro |
| Registrar / Oficina | `record`, sesión ABIERTA del mismo avance/asignación | Entero finito positivo; acumulado ≤ requerido | PRODUCTION_PROGRESS_RECORDED + cantidad normalizada; espejo legacy sincronizado | `production.edit`; recalcula lectura de avance, invalida caché dashboard |
| Finalizar proceso / Oficina | `complete`, cantidad completa | No terminal/bloqueado/omitido; cerrar sesión vinculada, exigir las demás cerradas | PROCESS_COMPLETED; estado COMPLETADO | `production.edit`; NO libera calidad ni cierra la OT |
| Ajustar / Oficina | `adjust`, motivo, sin sesiones abiertas/pausadas | Total entero 0..requerido, no bloqueado/omitido | PRODUCTION_ADJUSTED con before/after; conserva eventos anteriores | `production.edit`; corrige proyección, no crea NC ni retrabajo |
| Cerrar/anular sesión / Oficina | `close-session` / `annul-session` | Sesión no terminal, anulación exige motivo | Fin de sesión + BitacoraOT; no borrar ni inventar PROCESS_COMPLETED | `production.edit`; permite relevo/ajuste, no implica producción terminada |
| Reportar incidencia / Oficina | `report-incident`, tipo/severidad/descripción | OT/componente/proceso coherentes | Incidencia ABIERTA + BitacoraOT | `production.incident.create`; información operativa, sin bloqueo automático |
| Revisar/resolver / Oficina | `review-incident` / `resolve-incident` | ABIERTA → EN_REVISION → RESUELTA; resolución obligatoria; terminal no reabre | Incidencia y responsable/fecha de resolución + BitacoraOT | `production.edit`; no equivale a liberación QA |
| Actualizar alcance / Oficina y Responsable MES | importación legacy de lote sin historial | Rechazar reemplazo si hay asignaciones, avance/fechas, eventos, incidencias o movimientos | Importación existente + bitácora; guard evita borrado histórico | política acotada `scope_edit_required`; Almacén no carga PL |

Idempotencia de start/pause/resume/record/complete/adjust y retrospectiva: clave
obligatoria, unida al comando, argumentos y actor por huella en el evento existente.
Un reintento exacto devuelve el registro sin repetir cantidad ni incrementar versión.
Reutilizar clave con otro payload/actor se rechaza. Asignación, cierre de sesión e
incidencias usan versión de PL: repetir una versión consumida retorna conflicto,
no duplica el hecho. No se promete reejecución transparente para esos comandos.

### Fases F–I: contratos objetivo, no tablas ni pantallas ficticias

| Flujo | Actor de negocio | Precondición y comando objetivo | Validación / evento / persistencia necesarios | Permiso / errores / impacto |
|---|---|---|---|---|
| Requerimiento/entrega/consumo | Almacén, Logística según tramo | Alcance publicado; declarar necesidad, reservar/entregar/consumir | Cantidad/unidad, saldo y compensación; hechos distintos; nuevas entidades bloqueadas por TBD-05/07/08/19 | No reutilizar `Despachado` como consumo; no bloquear producción hasta decidir dependencia |
| Inspección/liberación | Inspector y Responsable de Calidad | Fabricación identificada; inspeccionar, observar/rechazar, abrir NC, reinspeccionar, liberar | Sujeto de inspección y regla de retrabajo TBD-11; resultado/evidencia/actor/fecha; conservar producción previa | `quality.inspect/release` reservados; no afirmar liberación por `lib=100%`; gates sin política fallan como no evaluables |
| Programación | PCP en Producción | OT/alcance identificado; priorizar/programar | Orden de fechas, alcance de prioridad y dueño de cambio TBD-16; historial de versiones de plan, no horas inventadas | `planning.schedule.edit` reservado; comparar fechas reales sin confundirlas con hora de registro |
| Preparar/confirmar despacho | Almacén/Despacho y Logística | Alcance de embarque, fabricación, calidad y documentos aplicables | Parciales y granularidad TBD-V3-07; evidencia de salida/acta y responsable; cierre independiente | `logistics.dispatch.*` reservado; faltantes deben impedir “listo” solo cuando política esté aceptada |
| Cierre operativo | Responsable a confirmar | Fabricación y gates aplicables concluidos; completar/cerrar OT | TBD-01/06/V3-09; motivo, actor, estado anterior/nuevo; no depender de finanzas | Claves lifecycle no concedidas; NO implementar transiciones por inferencia |

Estos bloqueos son de negocio, no excusas para fabricar datos. Las fases F–I no
quedan implementadas con esta entrega. Sigue faltando el flujo seguro de revisión
publicada, consulta global de trazabilidad por OT, paginación completa de sesiones
y definición de autoservicio/identidad usuario–personal. No hay equivalencia segura
entre `Usuario` y `PersonalProduccion`; no vincular por nombre.

### Cierre técnico y riesgos verificables

Se reutilizaron servicios de ejecución/incidencias, modelos V5, eventos,
BitacoraOT, movimientos de almacén, cálculos de avance, versionado de PL y RBAC.
Nuevo: adaptador de comandos, lectura acotada, panel funcional, protecciones de
historia, reintentos vinculados a payload/actor y pruebas de integración.
No hay tablas/migraciones nuevas ni backfills aplicados. API y frontend se
describen en [API Overview](../api/API_OVERVIEW.md); pruebas y límites reales en
[Testing](../operations/TESTING.md).

Se corrigieron adicionalmente dos incoherencias RBAC confirmadas por tests:
permisos efectivos omitidos en sesión (Almacén/reportes entre otros) y privilegios
retirados que reaparecían por `rol` legacy o al resembrar usuarios ya mapeados.
El catálogo controla ambos contratos auth; roles normalizados mandan sobre
compatibilidad. No se modificó ninguna cuenta real.

Suite local completa: 188 pasan, 1 omitida. Quedan sin probar PostgreSQL
concurrente, migración V4 aislada y frontend automatizado exhaustivo. El alcance
con historial se protege rechazando reemplazo, no con publicación de revisiones
terminada. Los flujos F–I siguen abiertos por decisiones explícitas, no por
fallos de pruebas. Siguiente valor: revisión de alcance segura + definir modo de
captura e identidad; después QA/retrabajo y reglas de entregas/despacho.

> Status: CURRENT (schema) + INTENDED noted per entity · Last verified: 2026-09-04
> Primary source: `backend/models/*.py` (full inventory verified this session)
>
> Business-meaning view of the schema. For exact columns/types/constraints see
> [`DATA_MODEL.md`](DATA_MODEL.md). For what each concept *means* see
> [`../product/BUSINESS_GLOSSARY.md`](../product/BUSINESS_GLOSSARY.md) (the
> terminology authority — this document does not redefine terms).
> Diagram: [`../diagrams/domain-model.md`](../diagrams/domain-model.md).

## Aggregate: Work Order (OT)

**`CatalogoOT`** (`catalogo_ot`) — identity: `item` (PK). The root every
other production/warehouse/document fact reaches through directly or
transitively. Owns, by cascade delete-orphan: `packing_lists`, `bitacoras`
(log entries), `fotos_seguimiento` (tracking photos).

Invariant: an OT number (`ot`) is globally unique. A free-text `estado`
(3 allowed values, controller-enforced) coexists with an unused, fully
constrained `estado_operacional` (7-value intended lifecycle) — see
[`../product/OT_LIFECYCLE.md`](../product/OT_LIFECYCLE.md).

Related, not owned by cascade: **`BloqueoOT`** (block/unblock with reason,
INTENDED, unpopulated), **`EventoAuditoria`** (generic audit trail,
entity-agnostic, CURRENT), **`SystemInstallation`**/**`SystemModule`**
(single-row org config + per-module CORE/OPTIONAL toggle, CURRENT schema,
`enabled` never checked by route handlers — see BR-RBAC-005).

## Aggregate: Packing List

**`PackingList`** (`packing_lists`) — identity: `id`, unique per
`(ot_id, orden)`. Owns `componentes` (cascade) and `revisiones` (non-cascade,
by design — a revision must survive independently of container mutation
intent, though in practice nothing deletes a `PackingList` today).

**`ImportacionPackingList`** — a candidate file's parse/validation lineage,
states `CANDIDATA → VALIDADA/RECHAZADA → CONFIRMADA/FALLIDA`. CURRENT and
populated by the legacy import endpoint.

**`PackingListRevision`** + **`PackingListRevisionItem`** — the immutable,
confirmed-snapshot model (V5.2/V5.3). Schema-complete, DB-constrained (at
most one `ACTIVA` revision per PL), but **no current read path or write path
uses this pair** — the legacy import still writes directly to
`ComponenteOT`. This is the clearest example in the whole schema of
"data model ahead of application code."

## Aggregate: Component (fabrication line item)

**`ComponenteOT`** (`componentes_ot`) — identity: `id`, belongs to one
`PackingList`. Carries both the legacy dimensional/weight fields (`peso_total_kg`,
`longitud_mm`, etc.) and nine legacy `*_real` quantity columns
(`hab_real`…`des_real`) that are compatibility fallbacks, not the source of
truth (`AvanceElementoProceso` is). Optionally links to one `RutaProduccion`
(mutable, legacy route) or, going forward, one `RutaVersion` via
`ruta_version_id` (immutable). Optionally links to exactly one
`PackingListRevisionItem` (the bridge to the immutable-revision model, mostly
unpopulated for historical rows).

Owns `avances_proceso` (cascade) — one `AvanceElementoProceso` per applicable
process.

## Aggregate: Route (manufacturing sequence)

**`ProcesoProduccion`** (`procesos_produccion`) — the process catalog
(hab/arm/sol/lim/lib/gal/are/pin/des), unique `codigo`, a default weight, and
a `cuenta_avance_fisico` flag (whether it counts toward physical progress —
`des` does not).

**`RutaProduccion`** (`rutas_produccion`) + **`RutaProceso`** — a named,
mutable sequence of process steps. This is the legacy shape still assigned
to `ComponenteOT.ruta_id` today.

**`RutaVersion`** (`ruta_versiones`) + **`RutaVersionProceso`** — the
immutable, publishable shape (V5.4). At most one `es_actual=True` version per
route (partial unique index). Schema-complete; `ProductionRouteService` can
create/version/publish these, but **no endpoint calls it** (Gap P1-02).

## Aggregate: Production progress and execution

**`AvanceElementoProceso`** (`avance_elemento_proceso`) — the canonical
progress row: exactly one per `(componente_id, proceso_id)` pair (unique
constraint — this is the DB-level embodiment of "one component/process
combination = one progress row," a non-negotiable invariant per
`CLAUDE.md`). Carries `cantidad_completada`, real `fecha_inicio`/`fecha_fin`,
and (V5.6) an `estado` column plus an optional link to the specific
`RutaVersionProceso` it's executing against.

**`AsignacionPersonalProceso`** (`asignaciones_personal_proceso`) — links
`PersonalProduccion` to one progress row, `rol_trabajo` (`RESPONSABLE`/
`APOYO`), `estado` (`PENDIENTE/ACTIVA/FINALIZADA/CANCELADA` domain — table
constraint allows at most one active/pending assignment per person per
progress row). **Assignment is not proof of work** (BR-PROD-006).

**`SesionPersonalProceso`** (`sesiones_personal_proceso`) — a real
time-bounded work interval tied to one assignment, at most one non-terminal
session per assignment (partial unique index). **Currently never created by
any code path** — this is the concrete DB-level evidence behind Gap P0-01.

**`EventoProduccion`** (`eventos_produccion`) — append-only (DB triggers
block UPDATE/DELETE), idempotent (unique `idempotency_key`), one of 8
`tipo_evento` values. The only append path exercised today is
`PRODUCTION_ADJUSTED` via retrospective capture.

**`IncidenciaProduccion`** (`incidencias_produccion`) — a reportable,
resolvable exception, independent of `BloqueoOT` (an incidence never
auto-blocks an OT). Schema-complete, no endpoint.

**`PersonalProduccion`** (`personal_produccion`) — the shop-floor personnel
directory, unique `nombre_clave`. No employee code/DNI field exists yet —
flagged in `docs/PRODUCTION_LABOR_INTEGRATION.md` as a prerequisite before
any future Tareo import, since `nombre_clave` alone is not a safe
integration key (homonyms, typos, display-name changes).

## Aggregate: Warehouse (supply state)

No dedicated aggregate exists yet. What's there today is a **field on
`ComponenteOT`** (`estado_suministro`) plus an append-only audit trail,
**`MovimientoAlmacen`** (`movimientos_almacen`) — previous state, new state,
actor, timestamp, tied to a component/OT. This is intentionally *not* a
movement of quantity/stock; it's a state-change history. The intended
Requirement/Item/Delivery aggregate (V5.7) does not exist in the schema at
all.

## Aggregate: RBAC / identity

**`Usuario`** (`usuarios`) ↔ **`RolSistema`** (`roles_sistema`, via
`usuario_roles`) ↔ **`PermisoSistema`** (`permisos_sistema`, via
`rol_permisos`) — a standard normalized RBAC shape, plus a legacy single
string column `Usuario.rol` kept for backward compatibility
(`LEGACY_ROLE_ALIASES`, `sync_legacy_role_assignments()`). See
[`SECURITY_AND_RBAC.md`](SECURITY_AND_RBAC.md) for the full permission
catalog.

## Aggregate: Documents and photos

**`DocumentoSeguimiento`** (`documentos_seguimiento`) — one Drive-backed
document per `(ot_id, categoria)` (categoria ∈ `planos`, `otros`). **`FotoSeguimiento`**
(`fotos_seguimiento`) — ordered, Drive-backed tracking photos per OT, unique
per `(ot_id, drive_file_id)`. Both couple domain identity directly to
`drive_file_id`/`drive_folder_id` — the Operating Model's intent is a
storage-neutral abstraction (`storage_provider` + `storage_key`), not yet
built.

## What has no table at all (do not assume otherwise)

Tareo, Warehouse Requirement/Item/Delivery, Quality inspection, Planning
schedule, Logistics dispatch, Messages (normalized — today's
`BitacoraOT`/`bitacora_ot` mixes manual messages and `tipo='manual'`/`'audit'`
rows in one table, an explicitly-flagged "transitional adaptation" per the
Operating Model), Notifications. All are either FUTURE or INTENDED-only.
