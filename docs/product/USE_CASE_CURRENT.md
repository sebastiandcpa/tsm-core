> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Casos de uso CURRENT

> Status: CURRENT + LEGACY-ONLY · Verificado contra código: 2026-09-04
> Autoridad de detalle por caso: [`USE_CASE_CATALOG.md`](USE_CASE_CATALOG.md)
> Criterios y descartes: [`USE_CASE_ANALYSIS.md`](USE_CASE_ANALYSIS.md)
> Futuro: [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md)
>
> Este documento contiene **sólo lo que existe hoy**, separado en dos
> secciones que nunca deben mezclarse:
>
> - **§A CURRENT** — alcanzable por un usuario desde la SPA React.
> - **§B LEGACY-ONLY** — endpoint real y registrado, **cero** llamadores en
>   React. Existe, responde, y ningún usuario puede llegar a él por la
>   interfaz. No es una feature del producto actual.

## Superficie verificada

| Dimensión | Cifra verificada |
|---|---|
| Rutas React (`AppRoutes.tsx`) | 11 (incluida `*` → NotFound) |
| Endpoints `/api/v1` | 19 |
| Endpoints legacy registrados | 38 |
| Endpoints legacy que React llama | **2** (`PUT /api/mes/almacen/componentes/<id>/estado`, `GET /reporte/api/fotos/<id>`) |
| Roles sembrados | 10 |
| Permisos sembrados | 44 (3 huérfanos) |

---

# §A — Casos de uso CURRENT

## A.1 Autenticación e identidad

### UC-AUTH-01 — Iniciar sesión
- **Actor:** Usuario TSM Core (persona con credenciales, aún sin sesión).
- **Objetivo:** obtener una sesión autenticada en TSM Core.
- **Superficie:** `POST /api/v1/auth/login` · ruta React `/login`.
- **Permiso:** ninguno (es el caso que produce la identidad).
- **Flujo principal:** React envía `{username, password}` → Flask-Login
  autentica y fija cookie de sesión permanente → redirección a `/dashboard`.
- **Flujo alterno:** credenciales inválidas → 401 con error en línea; cuenta
  desactivada → la sesión se rechaza en la siguiente llamada protegida.
- **Postcondición:** `GET /api/v1/auth/me` devuelve `authenticated: true`.

### UC-AUTH-02 — Cerrar sesión
- **Actor:** Usuario TSM Core.
- **Objetivo:** terminar la sesión activa.
- **Superficie:** `POST /api/v1/auth/logout` · menú de usuario en la topbar.
- **Postcondición:** `logout_user()`; redirección a `/login`.

### UC-AUTH-03 — Consultar la sesión actual
- **Actor:** Usuario TSM Core.
- **Objetivo:** saber si hay sesión y con qué permisos, para decidir el
  renderizado del shell.
- **Superficie:** `GET /api/v1/auth/me`.
- **Nota de contrato:** responde 200 siempre; anónimo devuelve
  `{authenticated:false, user:null}` deliberadamente, para distinguir «no
  autenticado» de «la petición falló».
- **Comentario de modelado:** es un caso de uso de sistema con valor real
  (alimenta el conjunto de permisos que consume `useCan()`), no un detalle
  técnico — pero su actor primario es la propia SPA, no una persona. Se
  conserva por trazabilidad y se omite de los diagramas para no ensuciarlos.

### UC-USR-04 — Gestionar perfil propio
- **Actor:** Usuario TSM Core.
- **Objetivo:** mantener los datos de su propia cuenta.
- **Superficie:** ruta `/profile` · `GET /api/v1/profile`,
  `PUT /api/v1/profile`, `PUT /api/v1/profile/password`.
- **Permiso:** ninguno más allá de la sesión.
- **Flujo principal:** consultar nombre/usuario/roles/estado; editar nombre;
  cambiar contraseña aportando la contraseña actual.
- **Flujo alterno:** nueva contraseña y confirmación no coinciden → se rechaza
  en cliente antes de enviar; contraseña actual incorrecta → rechazo servidor.
- **Reemplaza a:** «UC-PROFILE-01 Consultar perfil» del borrador
  ([análisis §4.2](USE_CASE_ANALYSIS.md)).

## A.2 Dashboard

### UC-DASH-01 — Consultar el dashboard operacional
- **Actor:** Usuario TSM Core **con `ot.view`** — 9 de los 10 roles.
  **Excepción verificada:** `administrador_sistema` **no** lo tiene y recibe
  403.
- **Objetivo:** obtener una visión agregada del estado operativo real.
- **Superficie:** ruta `/dashboard` · `GET /api/v1/dashboard` (`ot.view`).
- **Postcondición:** ninguna (sólo lectura).
- **Restricción de producto:** sin KPIs ficticios. Todo valor mostrado procede
  de `production_progress.py` / `warehouse_progress.py` sobre datos reales.

## A.3 Órdenes de trabajo

### UC-OT-01 — Consultar el catálogo de OT
- **Actor:** Usuario TSM Core con `ot.view`.
- **Objetivo:** localizar órdenes de trabajo registradas.
- **Superficie:** ruta `/orders` · `GET /api/v1/orders` (`ot.view`).
- **Alcance real:** búsqueda, filtro por estado, paginación.

### UC-OT-02 — Consultar el detalle de una OT
- **Actor:** Usuario TSM Core con `ot.view`.
- **Objetivo:** ver la identidad y totales compactos de una OT concreta.
- **Superficie:** ruta `/orders/:orderId` · `GET /api/v1/orders/<id>`
  (`ot.view`).
- **Limitación conocida:** es un resumen de sólo lectura, **no** el contrato
  completo de producción / Packing List / almacén.
- **Modelado:** **sin `<<include>>` hacia UC-OT-01.** Rutas y endpoints
  independientes; se alcanza también desde Producción y Almacén.

## A.4 Producción (sólo lectura desde React)

### UC-PROD-01 — Consultar la cola de ejecución de producción
- **Actor:** Producción Oficina, Producción Planta, Planeamiento, Calidad.
- **Objetivo:** ver las OT en ejecución productiva.
- **Superficie:** ruta `/production` · `GET /api/v1/production/orders`
  (`production.view`).
- **Alcance real:** búsqueda, filtro por estado, paginación.

### UC-PROD-02 — Consultar el workspace de producción de una OT
- **Actor:** Producción Oficina, Producción Planta, Planeamiento, Calidad.
- **Objetivo:** ver identidad, KPIs, ruta, selector de Packing List y la
  matriz componente/proceso de una OT.
- **Superficie:** ruta `/production/orders/:orderId` ·
  `GET /api/v1/production/orders/<id>` (`production.view`).
- **Postcondición:** ninguna. **Cero mutación** en esta pantalla.

### UC-PROD-03 — Consultar el seguimiento de producción (transversal)
- **Actor:** Producción Oficina, Producción Planta, Planeamiento, Calidad,
  Gerencia (vía `production.summary.view`).
- **Objetivo:** supervisar avance y alertas a través de varias OT.
- **Superficie:** ruta `/production/tracking` ·
  `GET /api/v1/production/tracking` (`production.summary.view`).
- **Alcance real:** filtro de atención (`all/attention/delayed/unprepared`),
  avance agregado por proceso, alertas reales.

> **Caso eliminado:** el borrador incluía «UC-PROD-03 Consultar avance de OT»
> como caso independiente. Verificado: no tiene ruta React propia; el avance se
> renderiza dentro de UC-PROD-02 y de este caso. El endpoint legacy
> equivalente está en §B.4.

## A.5 Almacén

### UC-WH-01 — Consultar el abastecimiento de una OT
- **Actor:** Almacén, Logística, Gerencia, Administración, Producción Oficina.
- **Objetivo:** conocer el estado de abastecimiento de los componentes de
  una OT.
- **Superficie:** ruta `/warehouse` · `GET /api/v1/warehouse/orders` y
  `GET /api/v1/warehouse/orders/<id>/supplies` (ambos `ot.view`).
- **Regla de dominio:** *Warehouse Progress ≠ Production Progress*. Son dos
  cálculos distintos sobre entidades distintas y nunca deben presentarse como
  el mismo número.

### UC-WH-02 — Cambiar el estado de suministro de un componente
- **Actor:** Almacén (`warehouse.movements.create`). Jefe y Asistente de
  Almacén son **el mismo actor de sistema**: comparten rol y permisos.
- **Objetivo:** registrar el avance de abastecimiento de un componente.
- **Superficie:** control `<select>` por fila en `/warehouse` ·
  `PUT /api/mes/almacen/componentes/<id>/estado`
  (`warehouse.movements.create`) — **legacy, pero sí llamado por React**.
- **Flujo principal:** React envía el nuevo estado más el `pl_version` conocido
  como `expected_version` → el backend compara con `packing_lists.version` en
  vivo → si coincide, actualiza `estado_suministro`, escribe una fila
  `MovimientoAlmacen` (estado previo/nuevo, actor, marca de tiempo) y una
  entrada de bitácora, todo en una transacción.
- **Flujo alterno:** discrepancia de versión → 409; React muestra «otra persona
  actualizó esta OT».
- **Postcondición:** estado del componente cambiado, rastro de auditoría
  escrito, read models de Dashboard/Almacén lo reflejan en la siguiente carga.
- **RBAC en UI:** el control se **oculta** (no se deshabilita) para quien no
  tenga el permiso.
- **Precisión de alcance:** es un cambio sobre **un componente**, no sobre el
  abastecimiento de la OT. *Abastecimiento de OT ≠ estado de un componente.*
- **Relevancia:** es la **única mutación de datos operativos alcanzable desde
  React** fuera de Usuarios y Perfil.

## A.6 Reportes

### UC-RPT-01 — Generar el reporte fotográfico de una OT
- **Actor:** Producción Oficina (`reports.generate`).
- **Objetivo:** producir un reporte fotográfico imprimible de una OT.
- **Superficie:** ruta `/reports` y barra de contexto del workspace de OT ·
  `GET /reporte/api/fotos/<id>` (legacy, llamado por React) +
  `POST /api/v1/production/orders/<id>/photo-report` (`reports.generate`).
- **Flujo principal:** el diálogo lista las fotos de Drive de la OT → el
  usuario **agrupa las fotos por proceso manualmente** (nunca se infiere) →
  el backend construye un HTML imprimible (máximo 20 imágenes, con límite de
  tasa) → se abre en una pestaña nueva.
- **Flujo alterno:** Google Drive no configurado → 503 mostrado en el diálogo.
- **Postcondición:** **ninguna** — el reporte se genera bajo demanda y no se
  persiste como artefacto.
- **Modelado:** **sin `<<include>>`** hacia un caso «Consultar fotos»: listar
  fotos es un paso interno, no un objetivo de usuario reutilizable.

### UC-RPT-02 — Consultar el catálogo de reportes
- **Actor:** cualquier rol con `reports.view` (9 de 10).
- **Superficie:** ruta `/reports` · `GET /api/v1/reports/orders`
  (`reports.view`).
- **Estado honesto:** los otros cuatro tipos de reporte (avance de la OT,
  elementos faltantes, pendiente de galvanizado, abastecimiento) son
  **placeholders etiquetados «Próximamente»**. No son casos de uso disponibles
  y no deben presentarse como tales en ninguna demo.

## A.7 Administración de usuarios

### UC-USR-01 — Gestionar usuarios
- **Actor:** Administrador del Sistema (`users.manage`).
- **Objetivo:** administrar las cuentas de usuario y sus roles.
- **Superficie:** ruta `/settings` · `GET /api/v1/users`, `POST /api/v1/users`,
  `PUT /api/v1/users/<id>` (los tres `users.manage`).
- **Alcance real:** listar; crear (nombre, usuario, contraseña, casillas de
  rol); editar (roles, indicador de activo, restablecer contraseña).
- **Flujo alterno:** un administrador intenta desactivarse o quitarse sus
  propios roles → bloqueado en servidor.
- **Absorbe:** la asignación de roles del borrador «UC-USR-02 Gestionar
  accesos». La **gestión de roles y permisos en sí no existe** →
  [UC-ADM-F01](USE_CASE_FUTURE.md).

---

# §B — Superficies LEGACY-ONLY

Endpoints registrados en `backend/app.py` que **responden hoy** y a los que
**ninguna pantalla React llama**. Se documentan por tres razones: evitar que
se «redescubran» como features nuevas, dimensionar honestamente la paridad
perdida en el cutover, y no perder el rastro de permisos ya en uso.

**No son casos de uso del producto actual.** Un usuario no puede alcanzarlos.

## B.1 Mensajería por OT

### UC-MSG-01 — Registrar y consultar mensajes de una OT
- **Superficie:** `GET /api/mensajes/<ot_id>` (`messages.view`),
  `POST /api/mensajes/enviar` (`messages.write`),
  `DELETE /api/mensajes/eliminar/<msg_id>` (`messages.write`).
- **Quién podría:** `messages.view` lo tienen 9 de 10 roles;
  `messages.write` **sólo** `produccion_oficina` y `almacen`.
- **Por qué importa:** es la única evidencia real de la «coordinación
  inter-áreas» del flujo macro. **Es un hilo por OT, no correo electrónico.**
  El rol `comercial` **no** tiene `messages.write`. Ver TBD-10.

## B.2 Documentos y fotos de seguimiento

### UC-DOC-01 — Gestionar documentos de seguimiento de una OT
- **Superficie:** `GET /api/seguimiento/<ot>/documentos` (sesión),
  `.../documentos/<categoria>/candidatos` (`documents.upload`),
  `.../documentos/<categoria>/subir` y `.../documentos/<categoria>`
  (`documents.publish`), previsualizar y descargar por documento (sesión).
- **Nota (INC-05):** *subir* exige `documents.publish` mientras que *listar
  candidatos* exige `documents.upload`. Revisar antes de exponer el módulo.

### UC-DOC-02 — Subir y publicar fotos de seguimiento
- **Superficie:** `POST /api/seguimiento/<ot>/fotos/subir` (`photos.upload`),
  `PUT /api/seguimiento/<ot>/fotos` (`photos.publish`),
  `GET /seguimiento/fotos/<id>/imagen` (sesión).

## B.3 Ciclo de vida documental de la OT

### UC-OT-L01 — Crear, editar y archivar una OT
- **Superficie:** `POST /catalogo-ot/guardar` (`ot.edit`),
  `POST /catalogo-ot/eliminar/<id>` (`ot.archive`).
- **Estado:** existe y funciona; **ninguna** pantalla React lo llama. Crear
  una OT hoy requiere un cliente HTTP con sesión válida.

### UC-OT-L02 — Actualizar la fecha de término de una OT
- **Superficie:** `PUT /api/produccion/ot/<id>/fecha-termino` (`ot.edit`).
- **Observación de modelado:** es lo más parecido a una «fecha objetivo» de
  Planeamiento que existe, y está bajo `ot.edit`, que el rol `planeamiento`
  **no** tiene.

## B.4 Producción legacy

| Caso | Superficie | Permiso |
|---|---|---|
| UC-PROD-L01 — Actualizar una celda de avance | `POST /api/produccion/actualizar_celda` | `production.edit` |
| UC-PROD-L02 — Capturar ejecución retrospectiva | `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | `production.edit` |
| UC-PROD-L03 — Configurar los procesos de una OT | `PUT /api/produccion/ot/<id>/configuracion-procesos` | `production.process.edit` |
| UC-PROD-L04 — Importar un Packing List desde Excel | `POST /api/produccion/importar` | `production.edit` |
| UC-PROD-L05 — Gestionar contenedores de Packing List (crear / renombrar / período / reordenar / eliminar) | `POST/PUT/DELETE /api/produccion/packing_lists*` | `production.edit` |
| UC-PROD-L06 — Consultar el avance de una OT | `GET /api/produccion/ot/<id>/avance` | `production.summary.view` |
| UC-PROD-L07 — Consultar personal de producción / crear personal | `GET/POST /api/produccion/personal` | — / `production.personnel.assign` |
| UC-PROD-L08 — Consultas de apoyo (rutas, componentes por PL, ejecución de componente, buscar por código) | `GET /api/produccion/rutas`, `/componentes/<pl_id>`, `/componentes/<id>/ejecucion`, `/buscar_codigo/<cod>` | sólo sesión |

**UC-PROD-L01 (INC-08)** es la más relevante: es una **mutación real de avance
de producción** que no figuraba en ningún catálogo de casos de uso.

**UC-PROD-L02** tiene una regla de dominio que debe preservarse en cualquier
migración: actualiza `ProcessProgress`, reconcilia asignaciones y añade **un**
evento `PRODUCTION_ADJUSTED` con `entry_mode=RETROSPECTIVE_MANUAL`; **no** crea
`WorkSession` y **no** retrofecha eventos `PROCESS_STARTED`.

**UC-PROD-L04** escribe `componentes_ot` directamente (reimportación
destructiva) en lugar de usar el circuito de revisiones inmutables que el
modelo de datos sí soporta (INC-06 / gap P1-01).

## B.5 Dashboard legacy

| Caso | Superficie | Permiso |
|---|---|---|
| UC-DASH-L01 — Consultar resumen de dashboard | `GET /api/mes/dashboard/resumen` | sólo sesión |
| UC-DASH-L02 — Consultar operación de dashboard | `GET /api/mes/dashboard/operacion` | sólo sesión |

Sustituidos en React por `GET /api/v1/dashboard`.

---

## Resumen cuantitativo

| Módulo | CURRENT | LEGACY-ONLY |
|---|---|---|
| Autenticación / perfil | 4 | 0 |
| Dashboard | 1 | 2 |
| Órdenes | 2 | 2 |
| Producción | 3 (todos de lectura) | 8 |
| Almacén | 2 (1 mutación real) | 0 |
| Reportes | 2 (1 real + 1 con placeholders) | 0 |
| Usuarios | 1 | 0 |
| Mensajería | 0 | 1 |
| Documentos / fotos | 0 | 2 |
| **Total** | **15** | **15** |

**Lectura correcta de esta tabla:** de 15 casos CURRENT, **dos** mutan datos
operativos (cambiar estado de suministro y gestionar usuarios). Todo lo demás
que un usuario puede hacer hoy en TSM Core es consultar.
