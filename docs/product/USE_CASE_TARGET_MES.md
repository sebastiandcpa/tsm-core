# TSM Core — Casos de uso del MES objetivo (capa B) y colaboración futura (capa C)

> Status: TARGET MODEL · 2026-09-04 · Tercera pasada
> **Capa A (CURRENT):** [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) — sigue vigente
> **Capa B (TARGET PRODUCTION MES):** este documento §1–§8 — **la capa más importante**
> **Capa C (FUTURE CROSS-AREA):** este documento §9–§14
> Supersede parcialmente a [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md), que
> conserva el detalle de servicio por comando.
>
> **Nada de este documento existe hoy para un usuario.** No usar en demos.

## Qué distingue la capa B de la capa C

| | Capa B — TARGET | Capa C — FUTURE |
|---|---|---|
| Pregunta | ¿Qué falta para que esto sea **un MES de producción coherente**? | ¿Qué amplía la colaboración operativa **sin volverse ERP**? |
| Criterio | Sin esto, el sistema **no puede** decir qué se fabricó | Sin esto, el sistema funciona pero colabora peor |
| Actor | Producción, Almacén, Calidad, PCP | Ingeniería, Logística, Comercial |
| Decisión | Ya decidida: hay que construirlo | Requiere decisión de alcance |

---

# CAPA B — MES de producción objetivo

## 1. Activación y ciclo de vida de la OT

### UCT-OT-01 — Activar una OT en el MES
- **Actor:** por decidir (TBD-V3-02). Candidatos: Comercial, PCP, PM.
- **Objetivo:** que una OT aceptada exista en TSM Core con identidad y alcance,
  y quede bajo control operativo.
- **Evidencia de negocio:** el manual de creación de carpetas dice que Comercial
  registra la OT en «el sistema comercial / hoja maestra de OTs», y **eso**
  dispara la creación del workspace de Drive. **Hoy la OT no nace en TSM Core.**
- **Estado:** los endpoints de alta existen (`POST /catalogo-ot/guardar`,
  `ot.edit`) pero **ninguna pantalla React los llama**.
- **Precondición operativa:** debe existir número de OT, cliente y descripción.
- **Por qué importa:** mientras la OT nazca fuera, TSM Core es un sistema
  secundario que refleja decisiones tomadas en una hoja de cálculo.

### UCT-OT-02 — Transicionar el estado operativo de la OT
- **Estado:** el más avanzado de todos los TARGET a nivel de esquema.
  `catalogo_ot` **ya tiene** un `CHECK` que restringe `estado_operacional` a
  `BORRADOR · PREPARACION · EN_EJECUCION · EN_FINALIZACION · COMPLETADA ·
  CERRADA · CANCELADA`, y un segundo `CHECK` que exige motivo, responsable y
  fecha cuando el estado es `CANCELADA`.
- **Lo que falta:** el servicio de transiciones, los endpoints, la UI y **las
  claves de permiso** (`orders.prepare/complete/close/cancel/block`,
  `production.release` no existen entre los 44 permisos).
- **Por qué es el prerrequisito de todo:** «liberar» (Calidad) y «despachar»
  (Almacén) no transicionan nada sin esto.
- **Bloqueado por:** TBD-01, TBD-02, TBD-V3-02, TBD-V3-09.

### UCT-OT-03 — Cerrar operativamente la OT
- **Actor:** por decidir (TBD-V3-09).
- **Objetivo:** declarar que la fabricación terminó y la OT sale de control
  operativo.
- **Distinción necesaria:** **cierre operativo ≠ cierre de proyecto.** El Drive
  tiene `08. CIERRE DE PROYECTO` con dossier, acta y as-built, propiedad de
  PM/Calidad. El MES cierra la **fabricación**; el cierre documental y
  contractual es otra cosa y ocurre después.

## 2. Estructura de fabricación

### UCT-PL-01 — Publicar una revisión inmutable de Packing List
- **Actor:** hoy `production.edit`; el negocio lo asigna a **Ingeniería**
  (TBD-V3-03).
- **Flujo:** importar → previsualizar → validar → clasificar → **revisión
  confirmada inmutable**.
- **Estado:** `packing_list_revisions` y `packing_list_revision_items` están
  migradas, con unique `(pl_id, numero_revision)` e índice de revisión activa.
  **No se leen.** La importación sigue escribiendo `componentes_ot`
  directamente (reimportación destructiva).
- **Reglas:** contenedor ≠ revisión; Excel ≠ revisión. Una revisión nueva puede
  sustituir a otra, pero **las referencias históricas de producción y almacén
  deben permanecer intactas**.

### UCT-PL-02 — Consultar la revisión vigente y su historial
- **Objetivo:** saber qué versión del alcance se está fabricando y qué cambió.
- **Por qué es TARGET y no expansión:** sin esto, una reimportación puede
  cambiar el alcance sin que nadie lo note, y el avance registrado queda
  huérfano.

### UCT-RUT-01 — Definir, versionar y publicar una ruta de fabricación
- **Actor:** Producción Oficina (`production.process.edit`).
- **Estado:** `ProductionRouteService` implementa `create_draft`,
  `create_next_version`, `add_step`, `update_step` y `publish` con guardas de
  inmutabilidad. **Cero llamadores.** Es el servicio más completo y más
  inaccesible del sistema.
- **Base existente:** catálogo de 9 procesos sembrado y 2 rutas
  (`GALVANIZADO`, `PINTADO`).

## 3. Asignación y ejecución — el corazón del MES

### UCT-EXE-01 — Asignar trabajo a personal de producción
- **Actor:** Coordinador de Taller / Producción Oficina
  (`production.personnel.assign`).
- **Estado:** `assign` y `finish_assignment` existen; endpoints legacy de
  personal existen; **sin `/api/v1`, sin UI.**
- **Regla:** al designar nuevo `RESPONSABLE`, la asignación previa se cierra
  como **`CANCELADA`, no `COMPLETADA`**. Cambiar de responsable no implica
  proceso terminado.

### UCT-EXE-02 — Consultar el trabajo asignado
- **Actor:** Personal Operativo.
- **Estado:** no existe read model orientado al operario.
- **Obstáculo estructural:** `produccion_planta` es **íntegramente de lectura**;
  no hay permiso de ejecución. → TBD-14.

### UCT-EXE-03 — Ejecutar el trabajo asignado
- **Actor:** Personal Operativo (o Supervisor, según TBD-V3-06).
- **Flujo:** iniciar → *(pausar → reanudar)* → finalizar.
- **Estado:** `open_session`, `pause_session`, `resume_session`,
  `close_session`, `annul_session` — **cero exposición HTTP**.
- **Garantías ya implementadas:** `open_session` crea la sesión **y** el evento
  `PROCESS_STARTED` en una transacción, idempotente vía `idempotency_key`
  (unique a nivel de BD).
- **Gap:** P0-01, el de mayor severidad del sistema.

### UCT-EXE-04 — Registrar avance físico de producción
- **Actor:** Personal Operativo / Supervisor.
- **Estado:** `record_progress` y `complete_process` sin HTTP.
- **Reglas ya garantizadas por el esquema:** unique
  `(componente_id, proceso_id)` en `avance_elemento_proceso` — **una
  combinación componente/proceso = una fila de avance**, imposible de violar
  aunque el código lo intentara. El avance no puede exceder la cantidad
  requerida.

### UCT-EXE-05 — Ajustar avance con motivo
- **Actor:** Supervisor / Producción Oficina. `adjust_progress` existe.
- **Distinción:** ajustar corrige y exige motivo; registrar añade avance real.

### UCT-EXE-06 — Gestionar una incidencia de producción
- **Actor:** Operativo (reportar), Supervisor (revisar/resolver).
- **Estado:** `ProductionIncidentService` + `incidencias_produccion` migrada,
  con índice `(ot_id, estado)`. Sin endpoint.
- **Regla:** una incidencia **no** bloquea la OT automáticamente.
- **Evidencia de negocio:** la carpeta `04. PRODUCCION` incluye «No
  Conformidades de Producción — NC detectadas en planta y su tratamiento».
  Confirma que la NC de planta es de **Producción**, no de Calidad.

### UCT-EXE-07 — Capturar ejecución retrospectiva
- **Estado:** **el único** comando del servicio con llamador HTTP
  (`PUT /api/produccion/avances/<id>/ejecucion-retrospectiva`), sin UI React.
- **Regla crítica a preservar:** actualiza avance, reconcilia asignaciones y
  añade **un** evento `PRODUCTION_ADJUSTED` con
  `entry_mode=RETROSPECTIVE_MANUAL`. **No crea `WorkSession` y no retrofecha
  `PROCESS_STARTED`.** La producción retrospectiva nunca fabrica marcas de
  tiempo históricas.

## 4. Trazabilidad

### UCT-TRZ-01 — Consultar la trazabilidad de una OT
- **Objetivo:** reconstruir qué pasó, quién lo hizo y cuándo.
- **Estado:** `eventos_produccion` existe con índices `(ot_id, fecha_hora)` y
  `(avance_id, fecha_hora)` y unique en `idempotency_key`. **Se escribe (por la
  vía retrospectiva) y no se lee nunca.**
- **Por qué es TARGET:** un MES sin trazabilidad consultable es un tablero de
  estado. La diferencia entre ambos es exactamente esta pantalla.
- **Coste bajo:** los índices necesarios ya existen. Es lectura sobre datos ya
  modelados.

## 5. Evidencia de producción

### UCT-EVI-01 — Registrar evidencia fotográfica de avance
- **Estado:** existe parcialmente. `fotos_seguimiento` guarda `drive_file_id`
  con unique `(ot_id, drive_file_id)`; la subida es legacy (`photos.upload`,
  `photos.publish`), sin UI React.
- **Elevación de prioridad:** la matriz de Drive marca «Registro Fotográfico de
  Avance» (fila 21) como **obligatorio para el dossier de cierre**. El reporte
  fotográfico **no es una función accesoria: produce un entregable
  contractual**.

### UCT-EVI-02 — Generar el reporte fotográfico *(ya CURRENT)*
- Se lista aquí por su nueva criticidad, no porque falte.
- **Riesgo activo:** depende de resolver la carpeta de Drive **por nombre**
  (`OT_2026-096`), incompatible con la convención propuesta por el negocio
  (`OT-2026-109 - Cliente - Descripción`). Ver
  [`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md) §8.

## 6. Calidad operativa

### UCT-QA-01 — Registrar una inspección
- **Actor:** Inspector de Calidad (`quality.inspect`, ya sembrado).
- **Anclaje:** `lib` = Liberación ya es el proceso 4 de 8 de la ruta, presente
  en ambas rutas sembradas. **La inspección debe anclarse a `lib`, no inventar
  un anclaje nuevo.**
- **Flujo alterno:** resultado no conforme → UCT-QA-02.
- **Bloqueado por:** TBD-11 (¿durante, al final, o ambos?).

### UCT-QA-02 — Registrar una no conformidad
- **Relación UML:** `<<extend>>` sobre UCT-QA-01 — único extend del modelo.

### UCT-QA-03 — Liberar fabricación
- **Actor:** Responsable de Calidad (`quality.release`, ya sembrado).
- **Requiere UCT-OT-02** para que «liberar a la etapa siguiente» signifique
  algo.

## 7. Abastecimiento

### UCT-SUP-01 — Consultar disponibilidad de material para fabricar
- **Objetivo:** que Producción sepa si puede empezar.
- **Estado:** existe el estado por componente; **no** existe la lectura
  «¿puedo fabricar este componente?».

### UCT-SUP-02 — Cambiar estado de suministro *(ya CURRENT)*
- **Reinterpretación:** los 7 estados cubren **Compras** (`No comprado`,
  `En compra`, `Comprado`), **Almacén** (`En almacén`) y **Despacho**
  (`Despachado`) bajo **un solo permiso** que sólo tiene el rol `almacen`.
  Organizacionalmente son tres puestos en dos departamentos. → TBD-19.

## 8. Preparación de despacho

### UCT-DIS-01 — Consultar la preparación de despacho de una OT
- **Objetivo:** responder «¿está listo para salir?».
- **Estado:** **no existe**, pero es **derivable** de datos que ya están:
  avance productivo + liberación de calidad + estado de suministro.
- **Por qué es TARGET y no expansión:** es la pregunta con la que termina el
  ciclo operativo. Sin ella el MES no cierra el lazo.
- **`des` ya existe** como proceso de ruta con **peso 0**, deliberadamente
  excluido del cálculo de avance productivo. El diseño ya anticipó que despachar
  no es fabricar.

---

# CAPA C — Colaboración inter-área futura

**Regla que gobierna toda esta capa:** cada caso guarda **estado y referencia
operativa**, nunca el artefacto ni el detalle administrativo. Si un caso
empieza a necesitar precios, proveedores o documentos completos, se ha salido
del MES.

## 9. Ingeniería

| Caso | Objetivo | Qué guarda el MES |
|---|---|---|
| **UCF-ING-01** Publicar la revisión de plano vigente para fabricación | Que Producción sepa con qué revisión fabricar | Referencia + número de revisión + fecha. **Nunca el archivo** |
| **UCF-ING-02** Asociar documentos de Ingeniería a la OT | Acceso desde el workspace | `drive_file_id` + tipo |
| **UCF-ING-03** Notificar cambio de revisión relevante para fabricación | Evitar fabricar contra plano obsoleto | Evento operativo |

**Contradicción abierta:** Ingeniería es dueña del Packing List según la matriz
de Drive, pero **no existe rol de Ingeniería** en el catálogo RBAC (TBD-V3-03).

## 10. Logística y servicios externos

| Caso | Objetivo | Qué guarda el MES |
|---|---|---|
| **UCF-LOG-01** Registrar disponibilidad operativa de material | Que Producción sepa si puede empezar | Estado. **Nunca** OC, precio ni proveedor |
| **UCF-LOG-02** Registrar estado de servicio externo | Galvanizado, arenado, pintura: el material sale y vuelve | Estado de envío/retorno |
| **UCF-LOG-03** Referenciar certificado de material o servicio | Completitud del dossier | `drive_file_id` + tipo |

**Evidencia fuerte:** la carpeta `03` contiene **4 certificados obligatorios**
(materiales, arenado/granallado, galvanizado/pintura, pernería), y tres de
ellos se generan en fase de **Fabricación**, no de Compras. Son operativos.

## 11. Calidad ampliada

| Caso | Objetivo |
|---|---|
| **UCF-QA-01** Completitud del dossier de calidad | Saber si la OT puede cerrarse |
| **UCF-QA-02** Devolver fabricación a producción (retrabajo) | **No implementar** sin decidir qué pasa con el avance previo |

## 12. Almacén y despacho ampliados

| Caso | Objetivo |
|---|---|
| **UCF-WH-01** Requerimiento formal de materiales | V5.7 |
| **UCF-WH-02** Entrega parcial a producción | V5.7/5.8 |
| **UCF-DIS-01** Preparar embarque | Agrupar componentes por guía |
| **UCF-DIS-02** Confirmar despacho operativo | `logistics.dispatch.create` sembrado |

**Hallazgo:** existe un **Packing List de Despacho** (Drive fila 30, obligatorio,
«packing list final por guía/embarque»), distinto del PL de fabricación. TSM
Core modela uno solo. → TBD-V3-03.

## 13. Comercial — mínimo viable

| Caso | Objetivo | Límite |
|---|---|---|
| **UCF-COM-01** Activar / registrar una OT aceptada | Que la OT entre al MES | **Sólo identidad y alcance** |
| **UCF-COM-02** Consultar estado de alto nivel de la OT | Informar al cliente | **Sólo lectura agregada** |

**Prohibido explícitamente:** oportunidades, pipeline, cotizaciones, contactos,
histórico comercial. **No se construye CRM.**

La Coordinadora Comercial podría además usar el hilo de mensajes por OT que ya
existe en backend (`messages.*`), lo que requiere **un permiso, no un módulo**
(TBD-10).

## 14. Documentos

| Caso | Objetivo | Fase |
|---|---|---|
| **UCF-DOC-01** Guardar el ID de carpeta Drive de la OT | Eliminar la resolución por nombre | **Prioritario** — ver hallazgo crítico |
| **UCF-DOC-02** Enlazar el workspace de Drive desde la OT | Un clic a la carpeta correcta | Fase 5 |
| **UCF-DOC-03** Consultar completitud del dossier | «¿Puedo cerrar?» | Fase 5 |

---

## 15. Casos deliberadamente NO propuestos

| No propuesto | Razón |
|---|---|
| Gestionar órdenes de compra | Fuera del MES |
| Registrar factura / cobro / pago | Frontera dura |
| Gestionar el ITP | Documento acordado con el cliente; vive en Drive |
| Compilar el dossier de calidad | El MES calcula completitud; no compila archivos |
| Subir cualquier archivo al MES | Drive es el sistema documental |
| Gantt de proyecto | Herramienta de proyecto, no de ejecución |
| Gestionar personal, cargos o especialidades | `personal_produccion` no tiene campo de cargo, y no debe tenerlo por RRHH |
| Tareo conectado a nómina | «Control de horas hombre» es control operativo interno |

---

## 16. El MES mínimo coherente

De los 21 casos de la capa B, el subconjunto **más pequeño** que convierte a
TSM Core en un MES de producción real:

1. **UCT-EXE-01** Asignar trabajo
2. **UCT-EXE-03** Ejecutar el trabajo asignado
3. **UCT-EXE-04** Registrar avance físico
4. **UCT-TRZ-01** Consultar trazabilidad
5. **UCT-OT-02** Transicionar el estado de la OT

**Con esos cinco, el sistema pasa de "sabemos lo que alguien tecleó" a "sabemos
lo que realmente se fabricó, quién y cuándo".** Los cuatro primeros ya tienen
la lógica escrita y sin exponer; el quinto tiene el esquema listo y sin
servicio.
