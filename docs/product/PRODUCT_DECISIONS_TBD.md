> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Product Owner TBD Register

> **Actualización 2026-09-05:** revisar la clasificación CONFIRMED / STRONGLY
> INFERRED / OPEN en [Decisiones V3](PRODUCT_OWNER_DECISIONS_V3.md).
> El propietario confirmó los cargadores del PL interno y la responsabilidad
> administrativa MES; no se resolvieron por ello propiedad documental Ingeniería,
> autoservicio operario, inspección/retrabajo, entregas ni cierre. CORE de producto
> y módulo técnicamente habilitado/aplicable son dimensiones distintas: no usar
> OPTIONAL para eliminar abastecimiento/calidad/PCP/despacho del alcance aceptado.

> Status: TBD register (all entries unresolved by definition) · Last verified: 2026-09-04
> Primary sources: `docs/TSM_CORE_OPERATING_MODEL.md` §26–27,
> `docs/diagrams/TSM_CORE_DIAGRAM_RECONCILIATION.md`
>
> Every entry here blocks a specific piece of implementation. None of these
> are silently resolved anywhere else in `docs/` — if you find a document
> that appears to have picked a default, that document is wrong and should
> be corrected to point here instead.

## TBD-01 — Can a `COMPLETADA` OT be cancelled?

**Why it matters:** blocks finishing the intended-lifecycle cancellation
edges (`orders.cancel` capability scope).
**Options:** (a) cancellation only from non-terminal states before
`COMPLETADA` (matches the Operating Model's own frozen diagram); (b) allow
cancellation from any non-terminal state including `COMPLETADA` (matches the
Operating Model's prose, which says "cualquier estado no terminal").
**Current evidence:** the diagram and the prose in the same document
disagree — this is a documentation self-contradiction, not just a missing
decision.
**Recommended default if forced to pick:** (a), matching the frozen diagram,
since diagrams are the higher-priority source per the reconciliation rule
(`docs/diagrams/**` > code for intent). State this explicitly if adopted.
**Blocks:** `WorkOrderLifecycleService` implementation (Gap P0-02).

## TBD-02 — Does the UI auto-chain `BORRADOR → PREPARACION`?

**Why it matters:** UX of OT creation — does creating an OT immediately make
it visible in Production's preparation queue, or does someone have to
explicitly release it?
**Options:** (a) auto-chain (simpler UX, less explicit control); (b)
explicit two-step (matches the Operating Model's general principle that no
transition is implicit).
**Current evidence:** none — not implemented at all yet.
**Blocks:** the "create OT" flow's exact behavior once UC-OT-03 is built.

## TBD-03 — Restoring a `BLOQUEADO` process to its prior active state

**Why it matters:** when an incident/block is resolved, the intended model
says the process returns to "the previous active state," but no column
persists what that previous state was.
**Options:** (a) add a `estado_anterior` column to `avance_elemento_proceso`;
(b) derive it from the last non-`BLOQUEADO` `ProductionEvent`.
**Current evidence:** the state machine is designed (Operating Model §22,
"Proceso de componente" table) but the persistence gap is real and
unaddressed.
**Blocks:** implementing the block/unblock command in
`production_execution_service.py` (only `open/pause/resume/record/complete`
exist today, not block/unblock).

## TBD-04 — Is Packing List revision immutability a DB guard or a service guard?

**Why it matters:** the current legacy reimport flow **replaces** components
destructively (BR-PL-005), which directly contradicts the immutable-revision
model the schema already supports (BR-PL-002, partial unique index on
`ACTIVA`). Whoever builds the `/api/v1` import/publish endpoint needs to know
which behavior is authoritative.
**Options:** (a) DB-level guard (trigger blocking UPDATE/DELETE on
`packing_list_revisions`/`packing_list_revision_items`, mirroring the
existing `eventos_produccion` append-only trigger); (b) service-level
discipline only, same as today.
**Current evidence:** no DB trigger exists for these tables today (verified:
only `eventos_produccion` has the before_update/before_delete listener).
**Recommended default if forced to pick:** (a), for the same reason the
event table got one — it's the only way to make the invariant impossible to
violate accidentally from a future code path.
**Blocks:** Gap P1-01 implementation.

## TBD-05 — Compensating policy for cancelling a confirmed delivery / a purchased item

**Why it matters:** Warehouse V5.7 needs a rule for what happens when a
delivery already confirmed (or an item already purchased) is later
cancelled — does it reverse the requirement's derived state, does it require
a new compensating record, is it simply disallowed past a point?
**Options:** not yet drafted in any source document beyond naming the
question (Operating Model §27).
**Blocks:** the entire Warehouse V5.7 requirement/delivery data model — do
not design `WarehouseRequirement`/`WarehouseDelivery` tables before this is
answered, per the Operating Model's own instruction ("no se añadirán tablas
para simular respuestas").

## TBD-06 — Final authority to create/close/cancel an OT, per installation

**Why it matters:** RBAC capability assignment for the lifecycle
transitions (`orders.create/complete/close/cancel`) — which role(s) hold
these by default, and is it configurable per installation?
**Current evidence:** none of these six capability keys exist in
`rbac_catalog.py` yet (confirmed absent — see
[`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md)).
**Blocks:** Gap P0-02, and by extension every lifecycle-gated UI element.

## TBD-07 — Is historical `SUMINISTRO` gestionable by Warehouse?

**Why it matters:** the V5.3 backfill only marked `PERNERIA` components as
Warehouse-manageable; `SUMINISTRO` components were classified but excluded.
Retroactively flipping them on would change what appears in every
Warehouse OT's supply list.
**Options:** (a) backfill `SUMINISTRO` as gestionable now; (b) require an
explicit per-line flag going forward, leave historical rows as-is; (c) never
treat `SUMINISTRO` as Warehouse-manageable.
**Current evidence:** `docs/diagrams/TSM_CORE_DIAGRAM_RECONCILIATION.md`
states explicitly "no se infiere SUMINISTRO histórico; requiere revisión
explícita" — i.e., the reconciliation itself already refused to guess.
**Blocks:** any change to Warehouse's line-visibility filter.

## TBD-08 — Does a pending delivery block a production step?

**Why it matters:** determines whether Warehouse becomes a hard dependency
for Production progress (currently it is not — the two domains are
deliberately decoupled, per BR-WH invariant "Almacén es OPTIONAL; el CORE no
depende de él").
**Options:** (a) never blocks — Production can proceed regardless, Warehouse
state is purely informational; (b) a route step can declare a material
dependency that blocks completion until Warehouse marks the linked item
delivered.
**Current evidence:** none — no linkage exists between `avance_elemento_proceso`
and any Warehouse table today.
**Blocks:** any future "material readiness gate" feature.

## TBD-09 — ¿La OT nace antes del presupuesto o sólo tras su aprobación?

**Why it matters:** determina el estado inicial y el disparador de creación de
una OT, y por tanto la forma de UC-OT-F01 (transicionar el estado de una OT).
**Options:** (a) la OT nace con la solicitud comercial y vive en `BORRADOR`
hasta que el presupuesto se aprueba; (b) la OT sólo se crea tras la aprobación
del presupuesto, y todo lo anterior es extra-MES.
**Current evidence:** ninguna. El flujo macro de negocio dibuja la caja «HITO
OT» con línea punteada y la marca explícitamente POR VALIDAR. No hay
presupuestos en el repositorio: sin rol, sin permiso, sin modelo.
**Blocks:** UC-OT-F01, gap P0-02, y la relación entre TBD-02 y TBD-06.
**Source:** `TSM_Flujo_Macro_Negocio_v1.docx`, punto de validación 1.

## TBD-10 — ¿La coordinación inter-áreas ocurre dentro de TSM Core?

**Why it matters:** decide si la Coordinadora Comercial es actor del sistema o
sólo actor del negocio, y es la diferencia entre un cambio de permiso y un
módulo nuevo.
**Options:** (a) la coordinación sigue por correo y conversación, fuera del
MES — la Coordinadora Comercial queda como actor de negocio; (b) la
coordinación por OT se registra en TSM Core usando el hilo de mensajes que ya
existe.
**Current evidence:** existe un hilo de mensajes por OT
(`GET /api/mensajes/<ot>`, `POST /api/mensajes/enviar`,
`DELETE /api/mensajes/eliminar/<id>`) con permisos `messages.view` /
`messages.write`. **Ninguna pantalla React lo llama.** El rol `comercial`
tiene `messages.view` pero **no** `messages.write`. **No existe ningún
mecanismo de correo electrónico en el repositorio** y no debe inventarse.
**Cost if (b):** exponer el hilo existente en React y conceder
`messages.write` al rol `comercial`. No requiere módulo nuevo.
**Blocks:** UC-MSG-01 / UC-MSG-F01, y la clasificación de la Coordinadora
Comercial en la matriz de actores.
**Source:** `TSM_Flujo_Macro_Negocio_v1.docx`, punto de validación 4.

## TBD-11 — ¿Calidad inspecciona durante la fabricación, al final, o en ambos momentos?

**Why it matters:** cambia la forma de todo el módulo de Calidad, no un
detalle. Es la decisión más cara de tomar tarde de las siete de este bloque.
**Options:** (a) **durante** — la inspección se ancla a
`avance_elemento_proceso` (componente/proceso), la cola es por proceso y puede
bloquear el paso siguiente de la ruta; (b) **al final** — se ancla a la OT o a
la revisión de Packing List, la cola es por OT y se acerca a un hito de
liberación previo al despacho; (c) **ambos** — hacen falta dos entidades de
inspección, o una con tipo discriminador.
**Current evidence (corregida 2026-09-04, segunda pasada):** existen cuatro
permisos sembrados (`quality.view`, `quality.inspect`, `quality.release`,
`quality.documents.upload`) y **cero** endpoints, servicios, tablas y
pantallas. **Pero sí hay evidencia parcial, que la primera pasada pasó por
alto:** `lib` = **Liberación** es un proceso del catálogo canónico de ruta
(`backend/utils/production_schema.py`), en **posición 4 de 8** con peso 6,
presente en las dos rutas sembradas (`GALVANIZADO`, `PINTADO`) — es decir,
después de Limpieza y **antes** de Galvanizado/Arenado. Además,
`COMING_MODULES` describe el módulo de Calidad como dependiente de
«**Liberación por proceso**». Esto **apunta a la opción (a) «durante»**, sin
cerrarla: un paso de ruta con avance y peso no es un registro de inspección.
**Consecuencia de diseño:** el módulo de Calidad debe partir de que `lib` ya
existe, en lugar de inventar un anclaje nuevo.
**Blocks:** UC-QA-F01..F05 completos.
**Also unresolved:** la regla de retrabajo para UC-QA-F05 (¿el avance previo
se descuenta, se conserva, o se añade un proceso de retrabajo?). No
implementar UC-QA-F05 sin resolverla: tocaría avance productivo real.
**Source:** `TSM_Flujo_Macro_Negocio_v1.docx`, punto de validación 2.

## TBD-12 — ¿Cuándo se factura, y pertenece la facturación al MES?

**Why it matters:** decide si Contabilidad entra alguna vez al alcance del
producto. Se registra explícitamente **para poder cerrarla como fuera de
alcance**, no para diseñarla.
**Options:** (a) anticipo; (b) por avance; (c) al despacho; (d) a la entrega;
(e) según condición comercial por cliente. Y transversalmente: ¿el hito se
**registra** en TSM Core o vive íntegramente en el sistema contable?
**Current evidence:** **cero huella** en el repositorio. Sin modelo de
facturación, sin cobranza, sin permiso, sin endpoint.
**Recommended default:** mantener facturación y cobranza **fuera del MES**
hasta que exista un levantamiento real del proceso. No modelar «Facturar OT»,
«Cobrar cliente» ni «Registrar pago» como casos de uso.
**Blocks:** nada dentro del MES actual — deliberadamente.
**Source:** `TSM_Flujo_Macro_Negocio_v1.docx`, punto de validación 3.

## TBD-13 — ¿Qué cargo real ostenta `produccion_oficina`?

**Why it matters:** `produccion_oficina` es el **único** rol con permisos de
mutación en Producción (23 permisos, incluidos `production.edit`,
`production.process.edit`, `production.personnel.assign`,
`production.incident.create`, `ot.create/edit/archive`). El negocio distingue
tres cargos —Jefe de Producción, Coordinador de Producción, Supervisor de
Planta— y el sistema tiene dos roles.
**Options:** (a) los tres cargos comparten `produccion_oficina`; (b) sólo el
Jefe/Coordinador lo tiene y el Supervisor usa `produccion_planta` (sólo
lectura), lo que dejaría al Supervisor sin poder asignar trabajo; (c) dividir
`produccion_oficina` en roles más finos.
**Current evidence:** el rol está sobrecargado — agrupa lifecycle de OT,
configuración de producción, asignación de personal, incidencias y publicación
de documentos y fotos: seis responsabilidades de negocio distintas.
**Blocks:** el actor primario de UC-PROD-F01 (asignar trabajo) y el diseño de
separación de privilegios en Producción.

## TBD-14 — ¿El Operario obtiene un permiso de ejecución propio?

**Why it matters:** sin resolverlo, cerrar el gap P0-01 (exponer los comandos
de ejecución) no serviría de nada para el operario.
**Options:** (a) crear un permiso acotado (`production.execute` o similar) y
concedérselo a `produccion_planta`; (b) mantener `produccion_planta` de sólo
lectura y que la ejecución la registre siempre un supervisor con
`production.edit`; (c) crear un rol nuevo `operario` distinto de
`produccion_planta`.
**Current evidence:** `produccion_planta` tiene ocho permisos y **todos son de
lectura**. `production.edit` pertenece **sólo** a `produccion_oficina`.
**Aunque mañana existieran todos los endpoints de ejecución, el operario no
tendría permiso para llamarlos.** Es un obstáculo estructural, no un olvido.
**Blocks:** UC-PROD-F02, F03, F04 — es decir, el núcleo del gap P0-01.

## TBD-15 — ¿Se retiran o se conservan los permisos de dominios inexistentes?

**Why it matters:** hoy asignar los roles `calidad`, `logistica` o
`planeamiento` concede permisos que **no desbloquean absolutamente nada**, lo
que crea expectativas que el producto no puede cumplir.
**Scope:** 19 de los 44 permisos sembrados (43 %) no gobiernan ninguna
superficie alcanzable: todos los `quality.*`, `logistics.*`, `planning.*`,
`client_portal.*`, más `roles.manage`, `permissions.manage`,
`settings.manage`, `audit.view`, `warehouse.kardex.view` y `warehouse.adjust`.
**Sub-caso más claro:** `client_portal.create/publish/revoke` no pertenecen a
**ningún** rol — son tres permisos completamente huérfanos.
**Options:** (a) dejarlos como están hasta que sus módulos existan; (b)
marcarlos explícitamente como reservados en el catálogo, de forma visible en
la UI de gestión de usuarios; (c) retirarlos del seed y reintroducirlos junto
con cada módulo.
**Current evidence:** verificado por diferencia de conjuntos sobre
`PERMISSION_SEED` y `ROLE_SEED`.
**Related:** solapamiento casi total entre `gerencia` (12 permisos) y
`administracion` (9), ambos de sólo lectura, sin razón de negocio documentada
para la separación. ¿Se fusionan?
**Blocks:** nada técnicamente; afecta a la honestidad de la pantalla de
gestión de usuarios antes de un despliegue de producción.

---

# Bloque 3 — TBDs surgidos del organigrama (segunda pasada, 2026-09-04)

Origen: `ORGANIGRAMA - TSM SAC.xlsx` contrastado con el repositorio. Análisis
completo en [`ORG_CHART_DELTA_REVIEW.md`](ORG_CHART_DELTA_REVIEW.md).

## TBD-16 — ¿Planeamiento es un área o una función dentro de Producción?

**Why it matters:** determina si `planning.*` debe seguir siendo un ámbito de
permisos separado o fusionarse en el ámbito de Producción, y quién es el actor
de `UC-PLA-F01 Programar la fabricación de una OT`.
**Options:** (a) mantener `planeamiento` como rol de primer nivel y tratar a
PCP como su titular; (b) fusionar `planning.*` en el ámbito de Producción y
retirar el rol; (c) mantener ambos y documentar que PCP hereda de Producción.
**Current evidence:** el organigrama **no tiene área de Planeamiento**; tiene
**PCP** como puesto subordinado a Producción, al mismo nivel que Coordinador de
Taller y Residente de Obra. El código tiene un rol `planeamiento` de primer
nivel con tres permisos propios que **no protegen ningún endpoint**.
«PCP» no aparece ni una vez en el repositorio.
**Contradicción documentada:** el software modela Planeamiento como área
paritaria; la organización lo modela como función interna de Producción.
**Blocks:** UC-PLA-F01 y la decisión de alcance de Planeamiento en el MES.

## TBD-17 — ¿Coordinador de Taller ≡ Coordinador de Producción ≡ Supervisor de Planta?

**Why it matters:** decide el actor primario de `UC-PROD-F01 Asignar trabajo` y
si el modelo de actores está duplicando un mismo puesto bajo tres nombres.
Absorbe y extiende TBD-13.
**Options:** (a) son el mismo puesto y el modelo debe usar sólo «Coordinador de
Taller», el nombre verificado; (b) son puestos distintos que el organigrama no
refleja completo; (c) el organigrama está desactualizado.
**Current evidence:** el Word listaba «Coordinador de Producción» y «Supervisor
de Planta»; **ninguno de los dos existe en el organigrama**. El organigrama
tiene **Coordinador de Taller**, más Asistente de Producción y Residente de
Obra, que el Word no listaba. El código sólo distingue `produccion_oficina`
(mutación) y `produccion_planta` (lectura): **dos** roles para tres o cuatro
nombres de puesto.
**Recommended handling:** **no fusionar sin confirmación del negocio.** Usar
«Coordinador de Taller» como nombre organizacional verificado y conservar la
nota de equivalencia no confirmada.
**Blocks:** el actor primario de UC-PROD-F01; la separación de privilegios en
Producción.

## TBD-18 — ¿El dominio de obra/montaje pertenece al MES?

**Why it matters:** determina si el Residente de Obra es actor de ejecución o
sólo consumidor de consulta, y si TSM Core debe crecer aguas abajo del
despacho.
**Options:** (a) fuera de alcance — el MES termina en `des` (Despacho);
(b) seguimiento de obra apoyado en el campo `site` de la OT, sin dominio nuevo;
(c) dominio de proyectos/montaje completo.
**Current evidence:** «residente» y «obra» no aparecen en el repositorio. Más
relevante: **las nueve etapas de ruta terminan en Despacho**; no hay etapa de
montaje ni instalación. TSM Core modela fabricación en taller y su salida, no
lo que ocurre después. El campo `site` de la OT es lo más cercano a una noción
de obra.
**Recommended default:** (a) o (b). **No crear un dominio de proyectos a partir
del nombre de un puesto.**
**Blocks:** nada hoy — se registra para impedir una expansión de alcance por
inercia.

## TBD-19 — ¿Compras, Almacén y Despacho deben seguir compartiendo un solo permiso?

**Why it matters:** es la contradicción organigrama↔código con consecuencia
operativa más inmediata.
**Current evidence:** los siete estados de `estado_suministro` son
`Pendiente`, `No requerido`, `No comprado`, `En compra`, `Comprado`,
`En almacén`, `Despachado`. Los tres del medio son **Compras**, el sexto es
**Almacén** y el séptimo es **Despacho**. **Los siete están gobernados por un
único permiso, `warehouse.movements.create`, que sólo tiene el rol `almacen`.**
Organizacionalmente son tres puestos en **dos departamentos distintos**:
Analista de Compras cuelga de Costos y Presupuestos; Encargado de Almacén,
Almacenero, Despacho y Transportista cuelgan de Logística.
**Consecuencia verificable:** el rol `logistica` **no** tiene
`warehouse.movements.create` — sólo `warehouse.view`. Quien organizacionalmente
es dueño de Despacho **no puede marcar un componente como `Despachado`** salvo
que se le asigne además el rol `almacen`. Lo mismo para Compras.
**Options:** (a) dejarlo como está y aceptar que el circuito completo lo
ejecuta Almacén; (b) separar el permiso por tramo
(`purchasing.*` / `warehouse.*` / `dispatch.*`); (c) conceder
`warehouse.movements.create` también a `logistica`.
**Blocks:** cualquier reparto realista de responsabilidades de abastecimiento
antes de producción.

## TBD-20 — ¿Línea Grating requiere segmentación de datos por unidad?

**Why it matters:** es la única pregunta sobre Grating con potencial de cambiar
la arquitectura.
**Current evidence:** «grating» **no aparece ni una vez** en el repositorio: no
hay línea de producto, unidad de negocio, site especializado ni ruta propia.
Las dos rutas sembradas son genéricas. Pero el organigrama muestra Operaciones
Línea Grating como unidad **paralela** a Producción, con jefatura, **Asesor
Comercial propio**, Asistente de Producción propio y dotación operativa propia.
**Preguntas abiertas:** ¿las OT de Grating se distinguen hoy por `site`,
cliente o código? ¿Necesitan rutas propias (sería UC-PROD-F07 aplicado, no un
módulo)? ¿Su Asesor Comercial debe ver **sólo sus** OT?
**Lo crítico:** la tercera. **TSM Core no tiene ninguna segmentación de datos
por unidad** — hoy todo usuario con `ot.view` ve todas las OT. Introducirla
sería un cambio transversal de arquitectura, no una feature de módulo.
**Recommended default:** tratar Grating como estructura organizacional y **no
crear módulo, actor ni caso de uso** hasta responder la tercera pregunta.

## TBD-21 — ¿Quién administra TSM Core?

**Why it matters:** bloquea el despliegue a producción, y no es un problema de
software.
**Current evidence:** **el organigrama no tiene área de Sistemas ni TI, ni
ningún puesto con responsabilidad informática.** El rol
`administrador_sistema` —el único con capacidad de crear usuarios, asignar
roles y desactivar cuentas— **no tiene dueño organizacional identificable**.
Agrava el cuadro que la Gerencia de Administración y Finanzas, única caja que
podría reclamarlo, figura como **VACANTE**.
**Options:** (a) asignar la administración a un puesto existente y
documentarlo; (b) crear el puesto; (c) tercerizarlo.
**Blocks:** el alta y baja de usuarios en producción, la asignación de roles y
la respuesta ante una cuenta comprometida.

## What this register deliberately does NOT include

Items with a clear, already-adopted answer are not TBDs — e.g. "is Warehouse
CORE or OPTIONAL" has a documented, if contradicted-by-a-stale-DB-seed,
answer (OPTIONAL, per Design Freeze — see Gap P2-04, which is a
*data-consistency* bug, not an open product question).
