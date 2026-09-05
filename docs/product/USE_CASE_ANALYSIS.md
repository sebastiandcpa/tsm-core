# TSM Core — Análisis crítico del modelo de casos de uso

> Status: ANALYSIS (no implementa nada) · Verificado contra código: 2026-09-04
> Rama: `refactor/full-react-legacy-parity-cutover`
> Entrada de negocio: `TSM_Flujo_Macro_Negocio_v1.docx` (flujo macro, borrador v1)
> Entrada de sistema: `frontend/src/app/router/AppRoutes.tsx`,
> `backend/controllers/*.py`, `backend/services/*.py`,
> `backend/utils/rbac_catalog.py`
>
> Este documento es la **evaluación crítica previa** al catálogo refactorizado.
> No sustituye a [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) ni a
> [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md): explica **por qué** el modelo
> quedó como quedó y qué se descartó.

---

## 0. Método

Regla aplicada a cada candidato a caso de uso:

1. ¿Existe una **ruta de frontend** que lo alcance? (`AppRoutes.tsx`)
2. ¿Existe un **endpoint HTTP** real y con qué permiso? (controladores)
3. ¿Existe sólo un **método de servicio** sin superficie HTTP?
4. ¿Existe sólo una **tabla/modelo** sin servicio?
5. ¿No existe nada y sólo aparece en el flujo de negocio?

Clasificación resultante:

| Etiqueta | Significado operativo |
|---|---|
| **CURRENT** | Un usuario real puede lograr el objetivo hoy desde la SPA React. |
| **LEGACY-ONLY** | El endpoint existe y responde, pero **ninguna** pantalla React lo llama. Sólo alcanzable con un cliente HTTP y sesión válida. No es CURRENT para el usuario. |
| **BLOCKED** | La lógica existe (servicio/modelo) pero **no hay HTTP**. |
| **INTENDED** | Diseñado y documentado, sin código ejecutable. |
| **FUTURE** | Propuesto, sin compromiso ni diseño cerrado. |
| **BUSINESS** | Actividad de la empresa que **no** debe ser caso de uso de TSM Core (hoy). |

`LEGACY-ONLY` es la categoría que faltaba en el modelo propuesto y es la que
más distorsiona el diagnóstico: sin ella, funcionalidad real del sistema
pre-cutover se "redescubre" más tarde como si fuera una feature nueva.

---

## 1. Evaluación del flujo macro (Word) frente al repositorio

El Word describe once cajas de proceso. Contraste con el repositorio:

| Caja del flujo macro | Huella en TSM Core | Veredicto de modelado |
|---|---|---|
| CLIENTE / COMERCIAL | Rol `comercial` sembrado (7 permisos, todos de lectura). Sin superficie de portal de cliente. | **Actor de sistema CURRENT (sólo consulta)**; la actividad comercial en sí es BUSINESS. |
| PRESUPUESTOS | **Cero huella**: sin rol, sin permiso, sin modelo, sin endpoint. | **BUSINESS puro.** No modelar. |
| HITO OT (¿cuándo nace la OT?) | `catalogo_ot` existe; `estado_operacional` existe pero no se deriva ni se transiciona. | **TBD de negocio** (ver §6), e **INTENDED** como caso de sistema (UC-OT-F01). |
| INGENIERÍA | **Cero huella**: sin rol, sin permiso, sin modelo. Planos ≠ `documentos_seguimiento` (esa es una bandeja documental genérica por OT). | **BUSINESS puro.** No modelar. |
| LOGÍSTICA | Rol `logistica` con `logistics.view/dispatch.create/dispatch.edit`. **Ninguna tabla ni endpoint de despacho.** | Actor CURRENT sólo de consulta; despacho = **FUTURE con permiso ya reservado**. |
| PLANEAMIENTO | Rol `planeamiento` con `planning.view/edit/schedule.edit`. **Ningún endpoint de planeamiento.** Existe `PUT /api/produccion/ot/<id>/fecha-termino` (`ot.edit`), lo más cercano a "fecha objetivo", y **no** pertenece al rol de planeamiento. | Actor CURRENT sólo de consulta; programación = **FUTURE con permiso ya reservado**. |
| PRODUCCIÓN | Superficie más grande del sistema; ver §4. | CURRENT (lectura) + BLOCKED (ejecución). |
| CALIDAD | Rol `calidad` con `quality.view/inspect/release/documents.upload`. **Ningún endpoint, ningún modelo de inspección.** | Actor CURRENT de **consulta de producción** (tiene `production.view`); Calidad como dominio = **FUTURE con permisos ya reservados**. |
| ALMACÉN / DESPACHO | Almacén sí existe (consulta + una mutación real). Despacho no existe. | Almacén CURRENT; despacho FUTURE. |
| CLIENTE (entrega/recepción) | `client_portal.create/publish/revoke` están en `PERMISSION_SEED` y **ningún rol los tiene** (3 permisos huérfanos). | **Actor de negocio únicamente.** El portal de cliente es FUTURE con rastro colgante. |
| CONTABILIDAD | **Cero huella.** Sin facturación, sin cobranza, sin permiso. | **BUSINESS / TBD.** Confirmada tu decisión de no modelar. |
| ADMINISTRACIÓN / RR.HH. | Existe el rol `administracion` (9 permisos, todos de lectura). **No** es lo mismo que `administrador_sistema` (5 permisos, ninguno operativo). | RR.HH./legal = BUSINESS. El rol `administracion` es un actor de consulta CURRENT cuya justificación es un TBD. |
| COORDINACIÓN TRANSVERSAL (Coordinadora Comercial) | Ver §3. Hay evidencia real, y **no es correo**. | Ver §3. |

**Conclusión sobre el Word:** la mitad izquierda del flujo (Comercial →
Presupuestos → Ingeniería) no tiene ninguna huella en TSM Core y no debe
entrar al MES sin una decisión explícita de alcance. La mitad derecha
(Planeamiento → Producción → Calidad → Almacén → Cliente) sí es el territorio
del MES, pero **hoy sólo Producción y Almacén tienen superficie real**.

---

## 2. Actores mal clasificados en el modelo propuesto

### 2.1 «Usuario» y «Usuario autenticado» no son dos actores

Un actor UML es el rol que alguien juega al interactuar con el sistema.
«Usuario no autenticado» participa exclusivamente en Iniciar sesión; hacer de
él un actor separado y luego generalizarlo añade un nodo que no aporta
información y contradice tu propia regla («no crear generalización si sólo
complica el diagrama»).

**Cambio propuesto:** un único actor abstracto **Usuario TSM Core** del que
especializan los actores operativos. Es la única generalización que se paga
sola: colapsa nueve asociaciones repetidas (todos pueden iniciar sesión,
cerrar sesión y gestionar su perfil) en tres.

### 2.2 «Administrador del Sistema» **no** es actor del Dashboard ni de las OT — verificado

`administrador_sistema` tiene exactamente cinco permisos: `users.manage`,
`roles.manage`, `permissions.manage`, `settings.manage`, `audit.view`.
**Ninguno es `ot.view`.**

Consecuencia verificable en código: `GET /api/v1/dashboard`, `/orders`,
`/production/*`, `/warehouse/*` y `/reports/orders` están protegidos por
`ot.view`, `production.view`, `production.summary.view` o `reports.view`.
Un usuario que **sólo** tenga el rol `administrador_sistema` recibe **403** en
todas ellas.

Por tanto tu UC-DASH-01 «Administrador, si su rol lo permite» tiene respuesta
definida: **hoy no lo permite.** El Administrador del Sistema es actor de
exactamente dos casos: Gestionar usuarios y Gestionar perfil propio.

**Incoherencia asociada (INC-01):** `AppShell.tsx` sólo condiciona por
`users.manage` (línea 80). Todos los demás enlaces de navegación se muestran a
todo el mundo, así que un administrador puro **ve** Dashboard, Órdenes,
Producción, Almacén y Reportes en el menú y recibe 403 al entrar. No es un
fallo de RBAC —el backend hace lo correcto— sino de coherencia de navegación.

### 2.3 Jefe de Almacén ≠ Asistente de Almacén — no para el sistema

Existe **un** rol `almacen`. Ambos cargos mapean al mismo rol y obtienen el
mismo permiso `warehouse.movements.create`. Tu pregunta «Asistente de Almacén,
si el RBAC actual lo permite» tiene respuesta: **sí, exactamente igual que el
Jefe**, porque el sistema no distingue.

**Cambio propuesto:** en los diagramas CURRENT hay **un** actor `Almacén`. La
distinción Jefe/Asistente vive en la matriz actor↔rol como distinción de
negocio, no como dos actores de sistema.

### 2.4 Jefe / Coordinador / Supervisor de Producción — tres cargos, dos roles

El sistema tiene `produccion_oficina` (23 permisos, incluye **toda** la
mutación de producción) y `produccion_planta` (8 permisos, **todos** de
lectura). Los tres cargos de negocio no mapean 3:1 a nada.

Lo que sí es un hecho verificable: **quien tenga `produccion_oficina` es el
único que puede mutar algo en Producción.** Cuál de los tres cargos lo ostenta
es una decisión de negocio no tomada, no un dato del código.

**Cambio propuesto:** los diagramas CURRENT usan los actores derivados del rol
—**Producción Oficina** y **Producción Planta**— y la correspondencia con Jefe
/ Coordinador / Supervisor se declara en la matriz. Modelar tres actores de
sistema sugeriría una separación de privilegios que el software no hace.

### 2.5 Actores CURRENT que faltaban en tu lista

Seis roles sembrados pueden iniciar sesión hoy y alcanzar pantallas reales de
consulta. No estaban en tu lista de «actores CURRENT»:

| Rol | Permisos | Qué alcanza realmente hoy |
|---|---|---|
| `planeamiento` | 10 | Órdenes, Producción (ejecución, workspace, seguimiento), Reportes |
| `logistica` | 11 | Órdenes, Almacén (consulta), Reportes |
| `calidad` | 15 | Órdenes, Producción completa (consulta), Reportes |
| `comercial` | 7 | Órdenes, Dashboard, Reportes |
| `gerencia` | 12 | Órdenes, Dashboard, Almacén, Reportes |
| `administracion` | 9 | Órdenes, Dashboard, Almacén, Reportes |

**Corrección directa a tu supuesto sobre Calidad:** dijiste «CURRENT SYSTEM
ACTOR = probablemente NO». Es correcto para casos *de Calidad* (no existe
ninguno) e **incorrecto** para el sistema en general: `calidad` tiene
`production.view` y `production.progress.view`, así que hoy es actor CURRENT
de Consultar ejecución, Consultar workspace de OT y Consultar seguimiento.

Matiz honesto que aplica a los seis: el rol existe **por diseño**; si alguna
persona real lo tiene asignado es una pregunta sobre la tabla `usuarios`, no
sobre el código. Queda marcado como *adopción no verificada* en la matriz.

### 2.6 Actor que sobra: Cliente

No hay ninguna superficie de cara al cliente. Los tres permisos
`client_portal.*` existen en el catálogo y **ningún rol los posee**. Cliente
queda como **actor de negocio** y el portal como FUTURE con rastro colgante
(ver INC-03).

---

## 3. Coordinadora Comercial: sí hay evidencia, y no es correo

Pediste explícitamente no inventar un módulo de correo/notificaciones sin
evidencia. Correcto — y además hay evidencia de otra cosa:

```
GET    /api/mensajes/<ot_id>          → messages.view
POST   /api/mensajes/enviar           → messages.write
DELETE /api/mensajes/eliminar/<id>    → messages.write
```

Es un **hilo de mensajes por OT**, no correo electrónico. Estado verificado:

- 9 de los 10 roles tienen `messages.view`.
- Sólo `produccion_oficina` y `almacen` tienen `messages.write`.
- **Ninguna pantalla React llama a estos endpoints.** → `LEGACY-ONLY`.

Respuesta precisa a tu pregunta, sin inventar nada:

- No modelar «Enviar correo». No existe y no debe existir sin decisión.
- Sí registrar **UC-MSG-01 Registrar mensaje en la OT** como `LEGACY-ONLY`.
- La Coordinadora Comercial, mapeada al rol `comercial`, **no tiene
  `messages.write`**. Si el negocio decide que la coordinación inter-áreas
  ocurre dentro de TSM Core, el cambio mínimo es un permiso, no un módulo.

Eso convierte «¿es la Coordinadora Comercial actor del sistema?» de una
pregunta abierta en una decisión concreta y barata (ver TBD-10).

---

## 4. Casos de uso: problemas concretos del borrador

### 4.1 Duplicado confirmado — UC-PROD-03 «Consultar avance de OT»

Pediste verificarlo. **Veredicto: no es un caso CURRENT independiente.**
El avance se renderiza *dentro* del workspace de OT (`/production/orders/:id`)
y del seguimiento (`/production/tracking`). No hay ruta React propia.

Sí existe un endpoint legacy `GET /api/produccion/ot/<id>/avance`
(`production.summary.view`) sin ningún llamador en React → `LEGACY-ONLY`.

**Cambio:** se elimina como caso CURRENT (era el duplicado que sospechabas) y
se registra el endpoint como superficie huérfana.

### 4.2 Caso demasiado pequeño — UC-PROFILE-01

«Consultar perfil» no es el objetivo del usuario; **mantener su propia cuenta**
lo es. La superficie real es `GET /api/v1/profile`, `PUT /api/v1/profile` y
`PUT /api/v1/profile/password`.

**Cambio:** se funde en **UC-USR-04 Gestionar perfil propio** (consultar,
editar nombre, cambiar contraseña).

### 4.3 Caso fabricado — UC-USR-02 «Gestionar accesos»

**No existe superficie de gestión de roles ni de permisos.** `roles.manage` y
`permissions.manage` no protegen ningún endpoint del repositorio. La asignación
de roles ocurre dentro del formulario de alta/edición de usuario, sobre un
catálogo fijo de 10 roles no editable desde la aplicación.

**Cambio:** UC-USR-01 «Gestionar usuarios» absorbe la asignación de roles
(CURRENT). «Administrar roles y permisos» pasa a **UC-ADM-F01 (FUTURE)**.

### 4.4 Nombre impreciso — UC-WH-02

«Actualizar estado de abastecimiento» suena a operación a nivel de OT. Lo
verificado es a nivel de **un componente**: `PUT
/api/mes/almacen/componentes/<id>/estado`, con bloqueo optimista contra
`packing_lists.version` (409 si no coincide), escribiendo `MovimientoAlmacen`
más bitácora en una transacción.

**Cambio:** **UC-WH-02 Cambiar estado de suministro de un componente.**
Se refuerza tu propia regla añadiendo una segunda: *abastecimiento de la OT ≠
estado de un componente*, igual que *Warehouse Progress ≠ Production Progress*.

### 4.5 Lista de actores irreal — UC-DASH-01

El único filtro real del Dashboard es `ot.view`, que tienen 9 de los 10 roles.
Enumerar cuatro actores sugiere una restricción inexistente.

**Cambio:** el actor del Dashboard es **Usuario TSM Core con `ot.view`**, con
la excepción explícita del Administrador del Sistema (§2.2).

### 4.6 Caso demasiado grande — UC-PROD-F08 «Supervisar ejecución de OT»

Agrupa asignar personal, vigilar sesiones, revisar eventos y resolver
incidencias. Eso es el **puesto** de un supervisor, no un objetivo acotado.

**Cambio:** se descarta como caso y se reparte en UC-PROD-F01 (asignar),
UC-PROD-F09 (ajustar avance con motivo) y UC-PROD-F10 (gestionar incidencia),
más los casos de consulta CURRENT que ya cubren la vigilancia.

### 4.7 Granularidad excesiva — UC-PROD-F03..F05, F07

Iniciar / Pausar / Reanudar / Finalizar son cuatro operaciones sobre **un**
objeto (`SesionPersonalProceso`), por **un** actor, con **un** objetivo:
ejecutar el trabajo asignado. Como casos de uso son pasos de flujo, no casos.

**Cambio adoptado (compromiso deliberado):** el **diagrama** muestra un solo
caso **Ejecutar trabajo asignado**; el **catálogo** conserva los identificadores
finos porque mapean 1:1 con métodos de servicio ya implementados
(`open_session`, `pause_session`, `resume_session`, `close_session`) y eso es
justo lo que hace falta para planificar la implementación. Ambas vistas se
declaran explícitamente para que nadie las confunda.

### 4.8 Casos CURRENT que te faltaron — y no son FUTURE

Esta es la corrección con más consecuencias. Todo lo siguiente **existe, está
registrado en `app.py` y responde hoy**, con permiso, y **ninguna pantalla
React lo llama**:

| Superficie | Permiso | Dominio |
|---|---|---|
| `GET /api/mensajes/<ot>`, `POST /api/mensajes/enviar`, `DELETE /api/mensajes/eliminar/<id>` | `messages.view` / `messages.write` | Mensajería por OT |
| `GET /api/seguimiento/<ot>/documentos` y candidatos/subir/guardar | — / `documents.upload` / `documents.publish` | Documentos de seguimiento |
| `POST /api/seguimiento/<ot>/fotos/subir`, `PUT /api/seguimiento/<ot>/fotos` | `photos.upload` / `photos.publish` | Fotos de seguimiento |
| `POST/PUT/DELETE /api/produccion/packing_lists*` (crear, renombrar, período, reordenar, eliminar) | `production.edit` | Contenedores de Packing List |
| `POST /api/produccion/actualizar_celda` | `production.edit` | **Mutación real de avance de producción** |
| `PUT /api/produccion/ot/<id>/configuracion-procesos` | `production.process.edit` | Configuración de procesos de la OT |
| `PUT /api/produccion/ot/<id>/fecha-termino` | `ot.edit` | Fecha objetivo de la OT |
| `POST /catalogo-ot/guardar`, `POST /catalogo-ot/eliminar/<id>` | `ot.edit` / `ot.archive` | Alta/edición/archivo de OT |
| `POST /api/produccion/importar` | `production.edit` | Importación de Packing List (destructiva) |
| `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | `production.edit` | Captura retrospectiva |
| `GET /api/produccion/ot/<id>/avance` | `production.summary.view` | Avance de OT |
| `GET /api/produccion/rutas`, `/componentes/<pl_id>`, `/personal`, `/buscar_codigo/<cod>` | — (sólo sesión) | Consultas de apoyo |

**Implicación que hay que decir en voz alta:** el sistema pre-cutover ofrecía
al usuario más función de la que ofrece la SPA React hoy. No es un
descubrimiento nuevo (coincide con el gap P2-02 sobre rutas legacy) pero sí
estaba **ausente del modelo de casos de uso**, y sin él la pregunta «¿qué falta
antes de producción?» se responde mal por defecto.

### 4.9 Caso FUTURE que faltaba y es el prerequisito de todo — UC-OT-F01

Transicionar el estado de la OT **no existe**: sin servicio, sin endpoint, y
además **sin claves de permiso** (`orders.prepare`, `orders.complete`,
`orders.close`, `orders.cancel`, `orders.block`, `production.release` no están
entre los 44 permisos sembrados).

Sin este caso, «Aprobar fabricación» (Calidad) y «Registrar despacho»
(Almacén) no tienen nada que transicionar: toda la mitad derecha de tu flujo
macro depende de él.

### 4.10 Otros FUTURE que el flujo macro exige y el borrador no listaba

- **UC-LOG-F01 Registrar despacho** — el rol `logistica` ya tiene
  `logistics.dispatch.create/edit`; no hay tabla ni endpoint.
- **UC-PLA-F01 Programar fabricación** — el rol `planeamiento` ya tiene
  `planning.schedule.edit`; no hay nada más.
- **UC-ADM-F01 Administrar roles y permisos** — permisos sembrados, sin
  superficie (§4.3).

Patrón repetido: **el RBAC ya anticipa tres dominios que no existen.** No es un
error, pero hay que declararlo, porque asignar hoy el rol `calidad`, `logistica`
o `planeamiento` entrega permisos que no desbloquean nada.

---

## 5. Incoherencias encontradas

| ID | Incoherencia | Evidencia | Gravedad |
|---|---|---|---|
| INC-01 | Navegación no filtrada por permiso: sólo `users.manage` condiciona. Un `administrador_sistema` puro ve cinco secciones y recibe 403 en todas. | `frontend/src/app/layouts/AppShell.tsx:80`; permisos de `administrador_sistema` | Alta (UX/confianza) |
| INC-02 | `ACTORS_AND_ROLES.md` publicaba conteos de permisos incorrectos (`produccion_oficina` 20→**23**, `calidad` 12→**15**, `logistica` 9→**11**, `planeamiento` 9→**10**, `almacen` 9→**10**, `administracion` 8→**9**). | Recuento programático sobre `ROLE_SEED` | Media (documento citado como autoridad) |
| INC-03 | 3 permisos huérfanos: `client_portal.create/publish/revoke` no pertenecen a **ningún** rol. | `backend/utils/rbac_catalog.py`, verificado por diferencia de conjuntos | Baja (rastro colgante) |
| INC-04 | Permisos de dominios inexistentes activos: `quality.*`, `logistics.*`, `planning.*` se conceden hoy y no desbloquean nada. | Roles vs. ausencia de endpoints | Media (expectativa falsa) |
| INC-05 | `documents.upload` protege *listar candidatos* mientras que *subir* exige `documents.publish` — subir resulta más restrictivo que listar-candidatos, al revés de lo que sugieren los nombres. | `backend/controllers/documentos_seguimiento_controller.py` | Baja-media (revisar al exponer el módulo) |
| INC-06 | El modelo de datos soporta revisiones inmutables de Packing List, pero `POST /api/produccion/importar` sigue escribiendo `componentes_ot` directamente. | Gap P1-01/P1-07, confirmado | Alta (ya registrada) |
| INC-07 | Sólo 1 de 14 comandos de `ProductionExecutionService` tiene llamador HTTP (`capture_retrospective_execution`). `ProductionRouteService` tiene **cero**. | Búsqueda de llamadores en `backend/controllers/` | Alta (ya registrada como P0-01/P1-02) |
| INC-08 | Existe una mutación real de avance de producción (`POST /api/produccion/actualizar_celda`, `production.edit`) que el catálogo de casos de uso no registraba en absoluto. | `backend/controllers/produccion_controller.py:2226` | Media |
| INC-09 | `COMING_MODULES` —cinco módulos «próximos» con descripción y dependencias declaradas— está definido y **no se referencia desde ninguna otra línea del repositorio**. Resto del frontend Jinja retirado; documenta intención de producto donde nadie la busca. | `backend/controllers/mes_controller.py:31`, sin más coincidencias | Baja técnicamente · media documentalmente |

INC-06 e INC-07 ya estaban registradas como gaps; se listan aquí porque
cambian la lectura del modelo de casos de uso, no sólo la del backlog.

---

## 6. Decisiones TBD que este modelado deja abiertas

Las cuatro preguntas del Word y tres surgidas del contraste con el código se
registran en [`PRODUCT_DECISIONS_TBD.md`](PRODUCT_DECISIONS_TBD.md) como
**TBD-09 a TBD-15**. Resumen:

| TBD | Pregunta | Bloquea |
|---|---|---|
| TBD-09 | ¿La OT nace antes del presupuesto o sólo tras su aprobación? | UC-OT-F01, estado inicial del lifecycle |
| TBD-10 | ¿La coordinación inter-áreas ocurre dentro de TSM Core? | UC-MSG-01, permiso `messages.write` para `comercial` |
| TBD-11 | ¿Calidad inspecciona durante, al final, o en ambos momentos? | Toda la forma del módulo de Calidad |
| TBD-12 | ¿Cuándo se factura? | Nada dentro del MES — se registra para cerrarla como fuera de alcance |
| TBD-13 | ¿Qué cargo real ostenta `produccion_oficina`? | Diseño de la separación de privilegios en Producción |
| TBD-14 | ¿El Operario obtiene un permiso de ejecución propio? | UC-PROD-F02..F07 (hoy `produccion_planta` es sólo lectura) |
| TBD-15 | ¿Se retiran o se conservan los permisos de dominios inexistentes? | INC-03, INC-04 |

Y seis más de la segunda pasada contra el organigrama
([`ORG_CHART_DELTA_REVIEW.md`](ORG_CHART_DELTA_REVIEW.md)):

| TBD | Pregunta | Bloquea |
|---|---|---|
| TBD-16 | ¿Planeamiento es un área o una función dentro de Producción? | UC-PLA-F01, alcance de `planning.*` |
| TBD-17 | ¿Coordinador de Taller ≡ Coordinador de Producción ≡ Supervisor de Planta? | Actor primario de UC-PROD-F01 (absorbe TBD-13) |
| TBD-18 | ¿El dominio de obra/montaje pertenece al MES? | Clasificación del Residente de Obra |
| TBD-19 | ¿Compras, Almacén y Despacho deben seguir compartiendo un solo permiso? | Reparto real del circuito de abastecimiento |
| TBD-20 | ¿Línea Grating requiere segmentación de datos por unidad? | Cambio transversal de arquitectura, si la respuesta es sí |
| TBD-21 | ¿Quién administra TSM Core? | Alta/baja de usuarios en producción |

> **Corrección a TBD-11 (segunda pasada).** Esta sección afirmaba que no había
> ninguna evidencia sobre el momento de la inspección de calidad. **Sí la
> hay:** `lib` = Liberación es el proceso 4 de 8 del catálogo canónico de ruta,
> presente en las dos rutas sembradas, y `COMING_MODULES` declara que el módulo
> de Calidad depende de «Liberación por proceso». Apunta a la opción «durante»
> sin cerrar el TBD. Detalle en
> [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md) §3.

---

## 7. Reglas UML adoptadas

1. **Frontera.** Todos los diagramas dibujan un `subgraph` **TSM CORE**; los
   actores quedan fuera. Sólo hay objetivos de usuario dentro.
2. **Asociaciones sin flecha.** Mermaid no tiene notación UML de casos de uso;
   se usa `flowchart` con enlace abierto `---` para la asociación actor↔caso,
   de modo que **ninguna línea sugiere secuencia temporal**.
3. **`<<include>>` en CURRENT: ninguno.** No se encontró ningún caso en el que
   A ejecute obligatoriamente a B siendo B un objetivo de usuario reutilizable.
4. **`<<extend>>`: exactamente uno**, en FUTURE — *Registrar no conformidad*
   **extiende** *Registrar inspección de calidad*, porque sólo ocurre cuando la
   inspección resulta no conforme. Es condicional y está bien delimitado.
5. **Generalización: exactamente una** — `Usuario TSM Core` como padre de los
   actores operativos, justificada por eliminar nueve asociaciones repetidas.
6. **Nombres verbo + objeto** en todos los casos; ningún nombre describe un
   estado o un resultado.
7. **Es válido que la mayoría de los casos no tenga ninguna relación UML.**
   Se prefirió un diagrama plano y verdadero a uno relacionado y forzado.

### Relaciones descartadas explícitamente

| Candidata | Motivo del descarte |
|---|---|
| `Consultar detalle de OT` **include** `Consultar catálogo de OT` | Son rutas independientes con endpoints independientes; el detalle es enlazable directo y se alcanza también desde Producción y Almacén. Navegación ≠ include. |
| `Generar reporte fotográfico` **include** `Consultar fotos de la OT` | Listar fotos es un paso interno del flujo, no un objetivo de usuario reutilizable. |
| `Cambiar estado de suministro` **include** `Consultar suministros de la OT` | Precondición de pantalla, no ejecución obligatoria de otro caso. |
| `Aprobar fabricación` **include** `Registrar inspección` | Aprobar es el desenlace conforme de la inspección, no una invocación de ella. Se modela como un solo caso con flujo alterno. |
| `Iniciar trabajo` → `Pausar trabajo` → `Reanudar trabajo` (cualquier relación) | Es secuencia temporal. UML de casos de uso no la representa. |
| Generalización `Usuario` → `Usuario autenticado` | No aporta información (§2.1). |

---

## 8. Cambios propuestos (resumen)

**Actores**

- Fusionar `Usuario` + `Usuario autenticado` en **Usuario TSM Core**.
- Retirar al Administrador del Sistema de Dashboard, OT, Producción, Almacén y
  Reportes (verificado por permisos).
- Fusionar Jefe y Asistente de Almacén en **Almacén**.
- Sustituir Jefe/Coordinador/Supervisor por **Producción Oficina** y
  **Producción Planta** en los diagramas CURRENT.
- Añadir como actores CURRENT de consulta: Planeamiento, Logística, Calidad,
  Comercial, Gerencia, Administración.
- Cliente pasa a actor de negocio exclusivamente.

**Casos**

- Eliminar UC-PROD-03 «Consultar avance de OT» (duplicado).
- Eliminar UC-USR-02 «Gestionar accesos» como CURRENT → FUTURE.
- Fundir «Consultar perfil» en **Gestionar perfil propio**.
- Renombrar UC-WH-02 a **Cambiar estado de suministro de un componente**.
- Añadir la categoría **LEGACY-ONLY** y poblarla con 12 superficies reales.
- Añadir UC-OT-F01 (lifecycle), UC-LOG-F01 (despacho), UC-PLA-F01
  (programación), UC-ADM-F01 (roles y permisos).
- Descartar UC-PROD-F08 «Supervisar ejecución de OT» por exceso de alcance.
- Colapsar el ciclo de sesión de trabajo a **Ejecutar trabajo asignado** en el
  diagrama, conservando los IDs finos en el catálogo.

---

## 9. Lo que este documento **no** hace

- No implementa ningún caso de uso.
- No modifica RBAC, base de datos, migraciones, Azure ni Cloudflare.
- No resuelve ningún TBD: los registra.
- No borra documentación histórica; los diagramas previos
  (`TSM_CORE_USE_CASES*.md`, `use-cases.md`) siguen en su sitio y quedan
  referenciados desde los nuevos.
