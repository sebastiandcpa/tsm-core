# TSM Core — Casos de uso INTENDED / FUTURE

> Status: INTENDED · BLOCKED · FUTURE (cada caso etiquetado) · Verificado
> contra código: 2026-09-04
> Actual: [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) ·
> Criterios: [`USE_CASE_ANALYSIS.md`](USE_CASE_ANALYSIS.md) ·
> Gaps: [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
>
> **Ningún caso de este documento está disponible para ningún usuario.**
> No debe usarse como material de demo, de onboarding ni de venta.

## Escala de madurez usada aquí

| Etiqueta | Qué existe ya | Qué falta |
|---|---|---|
| **BLOCKED** | Servicio y modelo de datos completos | La superficie HTTP y la UI |
| **INTENDED** | Diseño documentado y decidido | El código |
| **FUTURE** | Idea con encaje en el MES | Diseño y decisión de negocio |

Esta escala importa para priorizar: un caso BLOCKED se abre con un adaptador
delgado sobre lógica ya probada; uno FUTURE requiere levantamiento de negocio
antes de escribir nada.

---

## 1. Ciclo de vida de la OT — el prerequisito de todo

### UC-OT-F01 — Transicionar el estado de una OT
- **Estado:** **INTENDED, nada construido.** Sin servicio, sin endpoint, sin
  UI y —dato importante— **sin claves de permiso**: `orders.prepare`,
  `orders.complete`, `orders.close`, `orders.cancel`, `orders.block` y
  `production.release` **no están** entre los 44 permisos sembrados.
- **Actor previsto:** por decidir (TBD-06: autoridad final para crear, cerrar
  y cancelar una OT).
- **Objetivo:** llevar la OT por su máquina de estados gobernada
  (`BORRADOR` → … → `CERRADA`/`CANCELADA`) con transiciones controladas y
  eventos.
- **Estado real hoy:** `catalogo_ot.estado` es texto libre con tres valores
  permitidos por el controlador; `estado_operacional` existe en el modelo y no
  se deriva ni se usa.
- **Por qué es el prerequisito:** «Aprobar fabricación» (Calidad), «Registrar
  despacho» (Almacén) y «Liberar a producción» (Planeamiento) no tienen nada
  que transicionar sin este caso. **Toda la mitad derecha del flujo macro de
  negocio depende de él.**
- **Gap:** P0-02. **Bloqueado por:** TBD-01, TBD-02, TBD-06, TBD-09.

---

## 2. Ejecución real de producción

Cadena conceptual verificada contra el repositorio:

```
OT → Packing List → Componente → Versión de Ruta → Paso de Ruta
   → Assignment → WorkSession → ProductionEvent → Avance productivo
```

**Verificación:** las tablas existen (`asignaciones_personal_proceso`,
`sesiones_personal_proceso`, `eventos_produccion`, `ruta_versiones`,
`ruta_version_procesos`, `avance_elemento_proceso`) y
`backend/services/production_execution_service.py` implementa **14 comandos**.
**Sólo uno** tiene llamador HTTP (`capture_retrospective_execution`).
`ProductionRouteService` tiene **cero** llamadores.

> Tu intuición era correcta: el backend está por delante de la API y de React.
> Pero *tener un método interno no es ser CURRENT*. Estos casos son BLOCKED.

### UC-PROD-F01 — Asignar trabajo a personal de producción
- **Estado:** **BLOCKED.** `ProductionExecutionService.assign` completo; los
  endpoints legacy `GET/POST /api/produccion/personal` existen (POST exige
  `production.personnel.assign`) pero **no hay contrato `/api/v1` ni UI React**.
- **Actor previsto:** Supervisor de Planta / Coordinador de Producción — hoy
  el permiso vive en `produccion_oficina` (TBD-13).
- **Regla de dominio a preservar:** al designar un nuevo `RESPONSABLE`, la
  asignación anterior se cierra como **`CANCELADA`, no `COMPLETADA`**
  (BR-PROD-006). Cambiar de responsable **no** implica proceso terminado.
- **Gap:** P1-04.

### UC-PROD-F02 — Consultar el trabajo asignado
- **Estado:** **BLOCKED.** No existe read model ni endpoint orientado al
  operario.
- **Actor previsto:** Operario.
- **Obstáculo estructural (no de permisos):** el rol `produccion_planta` es
  **íntegramente de lectura**; `production.edit` pertenece sólo a
  `produccion_oficina`. Aunque existieran los endpoints, el operario no tendría
  permiso para llamarlos. **Ver TBD-14.**

### UC-PROD-F03 — Ejecutar el trabajo asignado
- **Estado:** **BLOCKED.**
- **Actor previsto:** Operario.
- **Objetivo:** llevar una operación asignada de inicio a fin registrando
  tiempo real de trabajo.
- **Flujo principal (un solo caso, cuatro operaciones):**
  1. Iniciar → `open_session` crea `SesionPersonalProceso` **y** un evento
     `PROCESS_STARTED` en una transacción, idempotente vía `idempotency_key`.
  2. Pausar → `pause_session` (con motivo opcional).
  3. Reanudar → `resume_session`.
  4. Finalizar → `close_session` (con observación opcional).
- **Flujo alterno:** anular una sesión abierta por error → `annul_session`.
- **Decisión de modelado:** en el borrador esto eran cuatro casos
  (UC-PROD-F03..F05, F07). Iniciar/pausar/reanudar/finalizar son **pasos de un
  flujo** sobre un mismo objeto, por un mismo actor, con un mismo objetivo.
  Los diagramas muestran **un** caso; el mapeo fino a métodos de servicio se
  conserva en la tabla de trazabilidad de abajo porque es lo que hace falta
  para planificar.
- **Gap:** P0-01 (el gap de mayor severidad del sistema).

### UC-PROD-F04 — Registrar avance de producción
- **Estado:** **BLOCKED.** `record_progress(delta)` y `complete_process`
  existen; sin exposición HTTP alguna.
- **Actor previsto:** Operario o Supervisor (regla de negocio pendiente).
- **Postcondición prevista:** muta `avance_elemento_proceso.cantidad_completada`
  y añade un evento `PRODUCTION_PROGRESS_RECORDED` / `PROCESS_COMPLETED`
  atómicamente.
- **Reglas de dominio a preservar:**
  - No puede exceder la cantidad requerida del componente (BR-PROD-010).
  - **Una combinación componente/proceso = una fila de avance.** Varias
    personas participan mediante asignaciones; **nunca** se duplican
    componentes ni filas de avance por trabajador.
- **Gap:** P0-01.

### UC-PROD-F05 — Ajustar avance con motivo
- **Estado:** **BLOCKED.** `adjust_progress` existe.
- **Actor previsto:** Supervisor / Producción Oficina.
- **Distinción:** ajustar no es registrar. Un ajuste corrige un valor y exige
  motivo; el registro añade avance real.

### UC-PROD-F06 — Gestionar una incidencia de producción
- **Estado:** **BLOCKED.** `ProductionIncidentService.create/review/resolve`
  existe y `incidencias_produccion` está migrada; sin endpoint ni UI.
- **Actor previsto:** Operario (reportar), Supervisor (revisar/resolver).
- **Regla de dominio:** una incidencia **no** es un bloqueo de OT. Reportar una
  incidencia **nunca** bloquea la OT automáticamente.
- **Gap:** P1-03.

### UC-PROD-F07 — Definir, versionar y publicar una ruta de fabricación
- **Estado:** **BLOCKED.** `ProductionRouteService` implementa
  `create_draft`, `create_next_version`, `add_step`, `update_step`, `publish`
  con guardas de inmutabilidad; **cero** llamadores.
- **Actor previsto:** Producción Oficina (`production.process.edit`).
- **Gap:** P1-02.

### UC-PROD-F08 — Publicar una revisión inmutable de Packing List
- **Estado:** **BLOCKED (circuito de revisiones)** / LEGACY-ONLY (importación
  destructiva actual, ver [UC-PROD-L04](USE_CASE_CURRENT.md)).
- **Actor previsto:** Producción Oficina (`production.edit`).
- **Flujo previsto:** OT → importar → previsualizar → validar → clasificar →
  revisión confirmada **inmutable**.
- **Reglas de dominio:** contenedor de Packing List ≠ revisión; Excel ≠
  revisión. Una revisión nueva puede sustituir a otra, pero las referencias
  históricas de producción y almacén **deben permanecer intactas**.
- **Gap:** P1-01 / P1-07. **Bloqueado por:** TBD-04.

> **Caso descartado:** «UC-PROD-F08 Supervisar ejecución de OT» del borrador.
> Agrupaba asignar, vigilar, revisar eventos y resolver incidencias: es el
> puesto de un supervisor, no un objetivo acotado. Su contenido queda repartido
> entre UC-PROD-F01, F05 y F06, más los casos de consulta ya CURRENT.

### Trazabilidad fina a comandos de servicio

| Comando de servicio | Caso | Superficie HTTP hoy |
|---|---|---|
| `assign` | UC-PROD-F01 | ninguna en `/api/v1`; legacy parcial |
| `finish_assignment` | UC-PROD-F01 | ninguna |
| `open_session` | UC-PROD-F03 | **ninguna** |
| `pause_session` | UC-PROD-F03 | **ninguna** |
| `resume_session` | UC-PROD-F03 | **ninguna** |
| `close_session` | UC-PROD-F03 | **ninguna** |
| `annul_session` | UC-PROD-F03 (alterno) | **ninguna** |
| `record_progress` | UC-PROD-F04 | **ninguna** |
| `complete_process` | UC-PROD-F04 | **ninguna** |
| `adjust_progress` | UC-PROD-F05 | **ninguna** |
| `capture_retrospective_execution` | UC-PROD-L02 | legacy, sin UI |
| `ProductionIncidentService.create/review/resolve` | UC-PROD-F06 | **ninguna** |
| `ProductionRouteService.*` (5 métodos) | UC-PROD-F07 | **ninguna** |

**13 de 14 comandos sin superficie HTTP.** Cerrar P0-01 es escribir
adaptadores delgados sobre lógica existente, no lógica nueva.

---

## 3. Calidad

Todo este módulo es **FUTURE** y su forma depende de TBD-11 (¿la inspección
ocurre durante la fabricación, al final, o en ambos momentos?). **No
implementar antes de resolverlo.**

Lo que sí existe hoy: el rol `calidad` con `quality.view`, `quality.inspect`,
`quality.release`, `quality.documents.upload`. **Cuatro permisos que no
desbloquean nada** (INC-04).

### El anclaje técnico ya existe: `lib` = Liberación

> **Corrección (segunda pasada, 2026-09-04).** La primera versión de este
> documento y de TBD-11 afirmaban que no había *ninguna* evidencia sobre el
> momento de la inspección. **Sí la hay.**

El catálogo canónico de procesos de ruta
(`backend/utils/production_schema.py`, sembrado en
`20260821_0012_production_v2_base.py`) incluye:

| Código | Proceso | Orden | Peso |
|---|---|---|---|
| `hab` · `arm` · `sol` · `lim` | Habilitado, Armado, Soldadura, Limpieza | 0–3 | 12 · 24 · 28 · 12 |
| **`lib`** | **Liberación** | **4** | **6** |
| `gal` · `are` · `pin` | Galvanizado, Arenado, Pintado | 5–7 | 6 cada uno |
| `des` | Despacho | 8 | **0** (excluido del avance) |

`lib` está en **ambas** rutas sembradas (`GALVANIZADO`, `PINTADO`), a mitad de
ruta: después de Limpieza y **antes** de Galvanizado/Arenado. Además,
`COMING_MODULES` describe el módulo de Calidad como dependiente de
«**Liberación por proceso**».

**Consecuencias de diseño:**

1. Es evidencia **a favor de la opción «durante»** de TBD-11, sin cerrarla: un
   paso de ruta con avance y peso **no es un registro de inspección**.
2. El módulo de Calidad **debe partir de que `lib` ya existe** en lugar de
   inventar un anclaje nuevo. Duplicar el concepto crearía dos verdades sobre
   la liberación de un mismo elemento.

### El área existe y está dotada

El organigrama confirma Calidad como área real con **tres personas**:
responsable, Inspector de Calidad y Asistente de Calidad. Eso **sube la
prioridad relativa del módulo, no su estado**: sin endpoints, servicios, tablas
ni pantallas, sigue siendo FUTURE. Un área dotada no convierte en CURRENT lo
que el software no implementa.

El **Asistente de Calidad no recibe actor propio**: no tiene ningún caso de uso
diferenciado y sólo añadiría una burbuja al diagrama.

### UC-QA-F01 — Consultar fabricación pendiente de inspección
- **Estado:** FUTURE. **Actor:** Inspector de Calidad.
- **Permiso previsto:** `quality.view` (ya sembrado).
- **Dependencia:** requiere que exista avance productivo real, es decir
  UC-PROD-F04. Sin datos de ejecución, la cola de inspección estaría vacía o
  sería ficticia.

### UC-QA-F02 — Registrar una inspección de calidad
- **Estado:** FUTURE. **Actor:** Inspector de Calidad.
- **Permiso previsto:** `quality.inspect` (ya sembrado).
- **Flujo principal:** seleccionar el elemento/proceso inspeccionable →
  registrar el resultado → conforme o no conforme.
- **Flujo alterno:** resultado no conforme → ver UC-QA-F03 (`<<extend>>`).
- **Modelado:** «Aprobar fabricación» **no** es un caso separado; es el
  desenlace conforme de este. Modelarlo aparte duplicaría el caso y forzaría
  un `<<include>>` injustificado.

### UC-QA-F03 — Registrar una no conformidad
- **Estado:** FUTURE. **Actor:** Inspector de Calidad.
- **Relación UML:** **`<<extend>>` sobre UC-QA-F02.** Es el **único**
  `<<extend>>` de todo el modelo: sólo ocurre cuando la inspección resulta no
  conforme, es condicional y está bien delimitado.
- **Postcondición prevista:** el elemento queda marcado como no conforme y no
  puede liberarse.

### UC-QA-F04 — Liberar fabricación
- **Estado:** FUTURE. **Actor:** Responsable de Calidad.
- **Permiso previsto:** `quality.release` (ya sembrado).
- **Postcondición conceptual:** la fabricación queda liberada para la etapa
  siguiente. **Requiere UC-OT-F01** para que «etapa siguiente» signifique algo.

### UC-QA-F05 — Devolver fabricación a producción
- **Estado:** FUTURE. **Actor:** Responsable de Calidad.
- **Objetivo:** indicar que la fabricación requiere corrección o retrabajo.
- **Advertencia explícita:** **no implementar todavía.** Retrabajo toca avance
  productivo ya registrado, y no hay regla de negocio decidida sobre qué pasa
  con el avance previo (¿se descuenta? ¿se conserva y se añade un proceso de
  retrabajo?). Modelar la regla antes que el código.

---

## 4. Almacén y logística

### UC-WH-F01 — Crear un requerimiento formal de materiales
- **Estado:** FUTURE (`PLANNED V5.7`). Sin tabla, sin servicio, sin endpoint.
- **Bloqueado por:** TBD-05, TBD-07, TBD-08.

### UC-WH-F02 — Registrar una entrega parcial a producción
- **Estado:** FUTURE (V5.7/V5.8). Hoy sólo existe una columna de estado más
  rastro de auditoría; no hay entidad cabecera+líneas ni entregas parciales.

### UC-LOG-F01 — Registrar el despacho de una OT
- **Estado:** FUTURE con **permiso ya reservado**: el rol `logistica` tiene
  `logistics.dispatch.create` y `logistics.dispatch.edit`. **No existe tabla,
  servicio ni endpoint de despacho.**
- **Actor previsto:** Despacho / Transportista, bajo Logística.
- **Por qué figura aquí:** el flujo macro de negocio termina en
  ALMACÉN/DESPACHO → CLIENTE, y sin este caso el MES no cubre el cierre físico
  de la OT.
- **No parte de cero (segunda pasada):** ya existen dos anclajes —el proceso de
  ruta `des` = Despacho (orden 8, **peso 0**, deliberadamente excluido del
  cálculo de avance productivo) y el estado de suministro `Despachado`.
  **Cuidado con la homonimia:** *Despacho-proceso* (etapa de ruta) ≠
  *Despacho-puesto* (responsabilidad organizacional) ≠ *`Despachado`* (estado
  de un componente).
- **Obstáculo de RBAC verificado:** el rol `logistica` **no** tiene
  `warehouse.movements.create`, así que quien organizacionalmente es dueño de
  Despacho **no puede marcar hoy un componente como `Despachado`**. Ver
  TBD-19.

### UC-LOG-F02 — Gestionar servicios externos
- **Estado:** **FUTURE.** Caso propuesto en la segunda pasada.
- **Actor previsto:** Analista de Servicios (Logística) — puesto real y
  dedicado en el organigrama.
- **Objetivo:** controlar los procesos tercerizados de una OT —galvanizado,
  pintura externa y otros— desde su envío hasta su retorno conforme.
- **Evidencia a favor:** puesto dedicado; `gal` (Galvanizado) y `pin`
  (Pintado) ya son procesos de ruta con peso; el flujo macro de negocio nombra
  explícitamente los servicios externos.
- **Evidencia en contra de construirlo ya:** **cero huella** en el
  repositorio. Ninguna tabla, servicio ni permiso. `logistics.*` existe pero
  apunta a despachos, no a servicios.
- **Advertencia de diseño:** un proceso tercerizado implica **salida y retorno
  físico de material**, lo que lo acerca más a Almacén que a Producción.
  Decidir el modelo antes de escribir nada.

### Las cinco responsabilidades no son un solo dominio

**Compras ≠ Logística ≠ Almacén ≠ Despacho ≠ Servicios externos.** El
organigrama las reparte entre **dos departamentos**, y TSM Core las colapsa:

| Responsabilidad | Área en el organigrama | Huella en TSM Core |
|---|---|---|
| Compras | **Costos y Presupuestos** | 3 estados: `No comprado`, `En compra`, `Comprado` |
| Servicios externos | Logística | **ninguna** → UC-LOG-F02 |
| Logística (coordinación) | Logística | rol con permisos inertes |
| Almacén | Logística | `En almacén` + `MovimientoAlmacen` + bitácora |
| Despacho | Logística | `Despachado` + proceso de ruta `des` |

**Los siete estados de suministro están gobernados por un único permiso**
(`warehouse.movements.create`), que sólo tiene el rol `almacen`. Es decir:
TSM Core hace que **todo el circuito de abastecimiento lo ejecute Almacén**,
sin importar quién sea el responsable real de cada tramo. → TBD-19

---

## 5. Planeamiento

### UC-PLA-F01 — Programar la fabricación de una OT
- **Estado:** FUTURE con **permiso ya reservado** (`planning.view`,
  `planning.edit`, `planning.schedule.edit` en el rol `planeamiento`).
  **Ningún endpoint de planeamiento existe.**
- **Actor previsto:** **PCP.** El organigrama **no tiene área de
  Planeamiento**: PCP es un puesto **dentro de Producción**, al mismo nivel que
  Coordinador de Taller y Residente de Obra. El software, en cambio, modela
  `planeamiento` como rol de primer nivel. **Contradicción documentada, no
  resuelta** → TBD-16.
- **Alcance a decidir antes de diseñar** — el flujo macro menciona seis
  actividades y **no todas deben entrar al MES**:

| Actividad de negocio | ¿Debe ser caso de uso de TSM Core? |
|---|---|
| Elaborar cronograma / Gantt | Probable, pero requiere decisión de alcance |
| Priorizar OT | Probable — encaja con el seguimiento existente |
| Definir fechas objetivo | Parcialmente existe ya como `fecha-termino` bajo `ot.edit`, no bajo `planning.*` |
| Definir rutas de fabricación | **Ya modelado** como UC-PROD-F07, no como Planeamiento |
| Consultar capacidad | FUTURE lejano — no hay modelo de capacidad ni de calendario |
| Coordinar disponibilidad de materiales | Solapa con Almacén/Logística; riesgo de duplicar dominio |

> Advertencia de modelado: convertir las seis en casos de uso automáticamente
> crearía un módulo de planeamiento mayor que el núcleo productivo real del
> sistema. **Primero decidir qué de Planeamiento pertenece al MES.**

---

## 6. Coordinación y comunicación

### UC-MSG-F01 — Extender la mensajería de OT a la coordinación inter-áreas
- **Estado:** el mecanismo existe como LEGACY-ONLY
  ([UC-MSG-01](USE_CASE_CURRENT.md)); lo FUTURE es **la decisión de negocio**,
  no el código.
- **Lo verificado:** hay un hilo de mensajes por OT con permisos
  `messages.view` / `messages.write`; el rol `comercial` **no** tiene
  `messages.write`; ninguna pantalla React usa nada de esto.
- **Lo que NO se modela:** ningún módulo de correo electrónico, notificaciones
  push ni difusión. **No hay ninguna evidencia** de eso en el repositorio y no
  debe inventarse.
- **Decisión mínima si el negocio dice que sí (TBD-10):** exponer el hilo
  existente en React y conceder `messages.write` al rol `comercial`. Eso
  convertiría a la Coordinadora Comercial en actor de sistema con un cambio de
  permiso, no con un módulo nuevo.

---

## 7. Administración del sistema

### UC-ADM-F01 — Administrar roles y permisos
- **Estado:** **FUTURE.** `roles.manage` y `permissions.manage` están
  sembrados y **no protegen ningún endpoint**. El catálogo de 10 roles es fijo
  y no editable desde la aplicación.
- **Actor previsto:** Administrador del Sistema.
- **Corrección al borrador:** «UC-USR-02 Gestionar accesos» aparecía como
  CURRENT. No lo es. Lo CURRENT es asignar roles existentes dentro del
  formulario de usuario ([UC-USR-01](USE_CASE_CURRENT.md)).

### UC-ADM-F02 — Consultar la auditoría
- **Estado:** FUTURE. `audit.view` sembrado, sin superficie.
- **Nota:** sí existen rastros de auditoría reales escritos por
  `MovimientoAlmacen` y la bitácora; lo que falta es la pantalla para leerlos.

---

## 8. Fuera del MES (BUSINESS, no casos de uso)

Registrado explícitamente para que nadie lo implemente por inercia al leer el
flujo macro de negocio:

| Actividad | Evidencia en el repositorio | Veredicto |
|---|---|---|
| Elaborar y aprobar presupuesto | **ninguna** | BUSINESS. Fuera del MES salvo decisión de alcance explícita. |
| Elaborar planos de fabricación | **ninguna** | BUSINESS. `documentos_seguimiento` es una bandeja documental genérica, no gestión de ingeniería. |
| Compras a proveedores | **ninguna** | BUSINESS. No confundir con Almacén. |
| Facturación | **ninguna** | BUSINESS / TBD-12. |
| Cobranza y seguimiento de pagos | **ninguna** | BUSINESS / TBD-12. |
| Contabilidad | **ninguna** | BUSINESS. |
| RR.HH., nómina, legal, eventos | **ninguna** | BUSINESS. El rol `administracion` es de consulta y **no** es el área de RR.HH. |
| CRM / gestión comercial | **ninguna** | BUSINESS. |
| Portal de cliente | 3 permisos huérfanos `client_portal.*` sin rol | FUTURE con rastro colgante (INC-03). Cliente sigue siendo actor de negocio. |
| Tareo completo (horas de mano de obra) | Ninguna implementación — **correctamente diferido** | INTENDED. Debe construirse **después** de UC-PROD-F03/F04: hacerlo antes obligaría a inventar datos. |

**Regla que gobierna esta tabla:** participar en el proceso de la empresa por
correo, conversación o trabajo físico **no** convierte a nadie en actor del
sistema, y no genera un caso de uso.

---

## Orden de dependencias

```
UC-OT-F01 (lifecycle)
   └── habilita → UC-QA-F04 (liberar), UC-LOG-F01 (despachar)

UC-PROD-F01 (asignar)
   └── habilita → UC-PROD-F03 (ejecutar) → UC-PROD-F04 (registrar avance)
                     └── habilita → UC-QA-F01/F02 (inspeccionar)
                     └── habilita → Tareo (INTENDED, diferido)

UC-PROD-F07 (rutas) y UC-PROD-F08 (revisiones PL)
   └── preceden a una ejecución bien estructurada
```

**Consecuencia práctica:** construir Calidad, Tareo o Planeamiento antes de
UC-PROD-F03/F04 produciría módulos sin datos reales que alimentarlos — es
decir, la clase de módulo que sólo puede demostrarse con datos ficticios.
