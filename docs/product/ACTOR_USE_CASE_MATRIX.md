> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Matriz Actor / Caso de uso

## Delta verificable — 2026-09-05

| Actor funcional | Capacidad real nueva | Permiso/política | Estado |
|---|---|---|---|
| Producción Oficina | Asignar/finalizar asignación de personal | `production.personnel.assign` | API + React |
| Registrador de Oficina | Iniciar/pausar/reanudar/cerrar/anular sesiones; registrar/finalizar/ajustar cantidades | `production.edit` | API + React, no autoservicio |
| Producción Oficina | Reportar incidencia de proceso | `production.incident.create` | API + React |
| Producción Oficina | Revisar/resolver incidencia | `production.edit` | API + React |
| Lector de Producción | Consultar equipo, sesiones, eventos e incidencias del proceso | `production.view` | API + React |
| Responsable MES / administrador sistema | Cargar alcance PL junto con Oficina | `scope_edit_required` acotado | API legacy, UI de carga pendiente |
| Administrador sistema exclusivamente | Gestionar usuarios y roles asignados | `users.manage` | Se conserva, no se amplía a áreas de negocio |

Cargo (Coordinador de Taller, PCP, Inspector) ≠ actor funcional ≠ rol técnico ≠
permiso. Las equivalencias de cargo y el modo de captura de operario pendientes
no se resuelven creando cuentas o concediendo roles automáticamente.

> Status: MIXED (cada fila etiquetada) · Verificado contra código: 2026-09-04
> Fuentes: `backend/utils/rbac_catalog.py`, `backend/controllers/*.py`,
> `frontend/src/app/router/AppRoutes.tsx`
> Documentos hermanos: [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md) ·
> [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md) ·
> [`ACTORS_AND_ROLES.md`](ACTORS_AND_ROLES.md) ·
> [`USE_CASE_ANALYSIS.md`](USE_CASE_ANALYSIS.md)

## Cómo leer esta matriz

- **Actor** es un actor **de sistema** (UML), no un cargo de la empresa. La
  correspondencia con cargos está en §1.
- **Permiso** es la clave exacta que el backend exige. Vacío = sólo sesión.
- **Evidencia** apunta a la superficie real. Si dice *ninguna*, el caso no es
  alcanzable, por mucho que el permiso exista.
- Un actor de negocio **no** aparece aquí si no toca TSM Core. Eso es
  deliberado: la matriz es del sistema, no de la empresa.

---

> **Segunda pasada (organigrama, 2026-09-04).** `ORGANIGRAMA - TSM SAC.xlsx`
> precisó varios nombres de puesto de la tabla §1 y añadió puestos que el flujo
> macro no listaba. **Ningún actor de sistema cambió y ningún diagrama se
> rehízo.** Delta completa:
> [`ORG_CHART_DELTA_REVIEW.md`](ORG_CHART_DELTA_REVIEW.md).
>
> Correcciones de nomenclatura aplicadas en §1: «Jefe de Planeamiento» → **PCP**
> (no es un área: es un puesto dentro de Producción); «Supervisor de Planta» →
> **Coordinador de Taller** (el puesto del Word no existe en el organigrama);
> «Jefe de Almacén» → **Encargado de Almacén**; «Asistente de Almacén» →
> **Almacenero**. Los puestos BUSINESS ONLY nuevos (Tesorería, Analista de
> Compras, Analista de Servicios, Auxiliar Logístico, Modelador, Costos de
> Ingeniería, Asistente de Calidad, Asistente Comercial, Asesor Comercial de
> Grating, Asistente de Producción, Residente de Obra) se listan en la delta,
> no aquí, porque ninguno interactúa con TSM Core.

## 1. Actores: negocio → sistema

| Actor de negocio (flujo macro) | ¿Actor de sistema CURRENT? | Rol del sistema | Actor FUTURE | Nota |
|---|---|---|---|---|
| Gerente Comercial | Sí, sólo consulta | `comercial` | igual | Adopción no verificada (¿alguien tiene el rol?) |
| Coordinadora Comercial | **No hoy** | — | **Sí** (TBD-10) | El hilo de mensajes existe pero `comercial` carece de `messages.write`. Ver [UC-MSG-01](USE_CASE_CURRENT.md) |
| Analista de Presupuestos | No | — | No | Cero huella. BUSINESS. |
| Jefe de Costos y Presupuestos | No | — | No | Cero huella. BUSINESS. |
| Jefe de Ingeniería | No | — | No | Cero huella. BUSINESS. |
| Asistente de Ingeniería | No | — | No | Cero huella. BUSINESS. |
| Jefe de Logística | Sí, sólo consulta | `logistica` | **Sí** (despacho) | `logistics.dispatch.*` sembrado, sin superficie. **Posee Almacén, Despacho y Transporte** en el organigrama, pero el rol `logistica` **no** tiene `warehouse.movements.create` — TBD-19 |
| **Analista de Servicios** *(«Asistente de Logística / Servicios» en el Word)* | Sí, mismo rol | `logistica` | **Sí** — actor previsto de UC-LOG-F02 | El sistema no distingue jefe de asistente. Servicios externos tiene **cero** huella |
| **Despacho · Transportista** | Sí, sólo si se les asigna un rol | — | Sí | **No pueden marcar `Despachado`** sin el rol `almacen` — TBD-19 |
| **Analista de Compras** | No | — | TBD-19 | Cuelga de **Costos y Presupuestos**, no de Logística. El sistema ya gobierna 3 de sus estados bajo el permiso de Almacén |
| **PCP** *(el Word decía «Jefe de Planeamiento»; el organigrama no tiene área de Planeamiento — PCP es un puesto dentro de Producción)* | Sí, sólo consulta | `planeamiento` **o** `produccion_planta` | **Sí** (programación) | `planning.*` sembrado, sin superficie · TBD-16 |
| Jefe de Producción | Sí | `produccion_oficina` **o** `produccion_planta` | Sí | Cuál de los tres cargos ostenta `produccion_oficina` es **TBD-13** |
| Coordinador de Producción | Sí | ídem | Sí | ídem |
| **Coordinador de Taller** *(el Word decía «Supervisor de Planta»; ese puesto no existe en el organigrama)* | Sí | ídem | **Sí** (asignar trabajo) | ídem · equivalencia no confirmada, TBD-17 |
| Personal Operativo / Operario *(el organigrama los agrupa como Soldadores · Operarios · Ayudantes, sin nombres)* | **No** | `produccion_planta` (sólo lectura) | **Sí, crítico** | Obstáculo **estructural**, no de permisos: el rol es íntegramente de lectura (**TBD-14**). **Actor único**: `personal_produccion` no tiene campo de cargo, así que el sistema no puede distinguir las tres categorías |
| Inspector / Responsable de Calidad | **Sí, pero sólo para consultar producción** | `calidad` | **Sí, crítico** | Corrección a la hipótesis inicial: `calidad` tiene `production.view`. El organigrama confirma **área dotada con tres personas** (responsable, inspector, asistente); el Asistente de Calidad **no tiene caso propio** |
| **Encargado de Almacén** *(«Jefe de Almacén» en el Word)* | Sí, con mutación real | `almacen` | Sí | Organizacionalmente **dentro de Logística**, no a su lado |
| **Almacenero** *(«Asistente de Almacén» en el Word)* | Sí, **idéntico al Encargado** | `almacen` | Sí | El sistema no distingue. Despacho y Transportista son dos puestos más del mismo tramo, **hoy sin permiso propio** — TBD-19 |
| Jefa de Contabilidad | No | — | **TBD-12** | Cero huella |
| Asistente de Contabilidad | No | — | TBD-12 | Cero huella |
| Administración / RR.HH. | Existe rol `administracion` de consulta | `administracion` | No para RR.HH. | **`administracion` ≠ `administrador_sistema`.** Justificación del rol = TBD-15 |
| Gerencia | Sí, sólo consulta | `gerencia` | Sí | Solapa casi por completo con `administracion` |
| Administrador de TSM Core | Sí | `administrador_sistema` | Sí | **No** alcanza Dashboard/OT/Producción/Almacén/Reportes (sin `ot.view`). **El organigrama no tiene área de Sistemas/TI: este actor no tiene dueño organizacional** — TBD-21 |
| Cliente | **No** | — | FUTURE lejano | `client_portal.*` huérfano (INC-03). Actor de negocio. |

### Actores de sistema usados en los diagramas

| Actor UML | Deriva de | Justificación |
|---|---|---|
| **Usuario TSM Core** | abstracto | Padre de todos; posee Iniciar sesión, Cerrar sesión y Gestionar perfil propio. Única generalización del modelo. |
| **Producción Oficina** | `produccion_oficina` | Único rol con permisos de mutación en Producción |
| **Producción Planta** | `produccion_planta` | Sólo lectura |
| **Almacén** | `almacen` | Jefe y Asistente fusionados |
| **Planeamiento** | `planeamiento` | Sólo consulta hoy |
| **Logística** | `logistica` | Sólo consulta hoy |
| **Calidad** | `calidad` | Sólo consulta de producción hoy |
| **Comercial** | `comercial` | Sólo consulta hoy |
| **Gerencia / Administración** | `gerencia`, `administracion` | Fusionados en los diagramas: 12 y 9 permisos casi idénticos, ambos de sólo lectura |
| **Administrador del Sistema** | `administrador_sistema` | Sólo Usuarios y Perfil |
| **Operario** | — | **FUTURE.** No tiene rol con permisos de ejecución (TBD-14) |
| **Inspector de Calidad** | — | **FUTURE** como actor de casos de Calidad |

---

## 2. Matriz CURRENT

| Actor | Caso de uso | Módulo | Estado | Permiso | Evidencia |
|---|---|---|---|---|---|
| Usuario TSM Core | UC-AUTH-01 Iniciar sesión | Auth | CURRENT | — | `POST /api/v1/auth/login` · `/login` |
| Usuario TSM Core | UC-AUTH-02 Cerrar sesión | Auth | CURRENT | — | `POST /api/v1/auth/logout` |
| Usuario TSM Core | UC-AUTH-03 Consultar la sesión actual | Auth | CURRENT | — | `GET /api/v1/auth/me` |
| Usuario TSM Core | UC-USR-04 Gestionar perfil propio | Perfil | CURRENT | — | `/profile` · `GET/PUT /api/v1/profile`, `PUT /api/v1/profile/password` |
| Producción Oficina · Producción Planta · Planeamiento · Logística · Calidad · Comercial · Gerencia/Administración · Almacén | UC-DASH-01 Consultar el dashboard operacional | Dashboard | CURRENT | `ot.view` | `/dashboard` · `GET /api/v1/dashboard` |
| *(los mismos)* | UC-OT-01 Consultar el catálogo de OT | Órdenes | CURRENT | `ot.view` | `/orders` · `GET /api/v1/orders` |
| *(los mismos)* | UC-OT-02 Consultar el detalle de una OT | Órdenes | CURRENT | `ot.view` | `/orders/:id` · `GET /api/v1/orders/<id>` |
| Producción Oficina · Producción Planta · Planeamiento · Calidad | UC-PROD-01 Consultar la cola de ejecución | Producción | CURRENT | `production.view` | `/production` · `GET /api/v1/production/orders` |
| *(los mismos)* | UC-PROD-02 Consultar el workspace de producción de una OT | Producción | CURRENT | `production.view` | `/production/orders/:id` · `GET /api/v1/production/orders/<id>` |
| *(los mismos)* + Gerencia/Administración + Comercial + Almacén + Logística | UC-PROD-03 Consultar el seguimiento de producción | Producción | CURRENT | `production.summary.view` | `/production/tracking` · `GET /api/v1/production/tracking` |
| Almacén · Logística · Gerencia/Administración · Producción Oficina | UC-WH-01 Consultar el abastecimiento de una OT | Almacén | CURRENT | `ot.view` | `/warehouse` · `GET /api/v1/warehouse/orders(/…/supplies)` |
| **Almacén** | UC-WH-02 Cambiar el estado de suministro de un componente | Almacén | **CURRENT (mutación)** | `warehouse.movements.create` | `PUT /api/mes/almacen/componentes/<id>/estado` (legacy, llamado por React) |
| Todos los que tengan `reports.view` (9 de 10) | UC-RPT-02 Consultar el catálogo de reportes | Reportes | CURRENT | `reports.view` | `/reports` · `GET /api/v1/reports/orders` |
| **Producción Oficina** | UC-RPT-01 Generar el reporte fotográfico de una OT | Reportes | CURRENT | `reports.generate` | `POST /api/v1/production/orders/<id>/photo-report` + `GET /reporte/api/fotos/<id>` |
| **Administrador del Sistema** | UC-USR-01 Gestionar usuarios | Usuarios | **CURRENT (mutación)** | `users.manage` | `/settings` · `GET/POST /api/v1/users`, `PUT /api/v1/users/<id>` |

**Sólo dos filas mutan datos.** Todo lo demás que un usuario puede hacer hoy
en TSM Core es consultar.

### Cobertura por rol — qué alcanza realmente cada uno hoy

| Rol | Permisos | Casos CURRENT alcanzables |
|---|---|---|
| `produccion_oficina` | 23 | Auth, Perfil, Dashboard, OT (2), Producción (3), Almacén (1), Reportes (2) = **12** |
| `calidad` | 15 | Auth, Perfil, Dashboard, OT (2), Producción (3), Reportes (1) = **10** |
| `gerencia` | 12 | Auth, Perfil, Dashboard, OT (2), Producción (1), Almacén (1), Reportes (1) = **9** |
| `logistica` | 11 | Auth, Perfil, Dashboard, OT (2), Producción (1), Almacén (1), Reportes (1) = **9** |
| `planeamiento` | 10 | Auth, Perfil, Dashboard, OT (2), Producción (3), Reportes (1) = **10** |
| `almacen` | 10 | Auth, Perfil, Dashboard, OT (2), Producción (1), Almacén (2 incl. mutación), Reportes (1) = **10** |
| `administracion` | 9 | Auth, Perfil, Dashboard, OT (2), Producción (1), Almacén (1), Reportes (1) = **9** |
| `produccion_planta` | 8 | Auth, Perfil, Dashboard, OT (2), Producción (3), Reportes (1) = **10** |
| `comercial` | 7 | Auth, Perfil, Dashboard, OT (2), Producción (1), Reportes (1) = **8** |
| `administrador_sistema` | 5 | Auth, Perfil, **Usuarios** = **4** |

> **Hallazgo:** `administrador_sistema` es el rol con **menos** superficie
> alcanzable del sistema, y aun así la navegación le muestra cinco secciones
> que le devolverán 403 (INC-01).

---

## 3. Matriz LEGACY-ONLY

Endpoints reales, con permiso, **sin ningún llamador en React**. Un usuario no
puede alcanzarlos por la interfaz.

| Actor potencial | Caso | Módulo | Estado | Permiso | Evidencia |
|---|---|---|---|---|---|
| Producción Oficina · Almacén | UC-MSG-01 Registrar y consultar mensajes de una OT | Mensajería | LEGACY-ONLY | `messages.view` / `messages.write` | `GET /api/mensajes/<ot>`, `POST /api/mensajes/enviar`, `DELETE /api/mensajes/eliminar/<id>` |
| Producción Oficina · Logística | UC-DOC-01 Gestionar documentos de seguimiento | Documentos | LEGACY-ONLY | `documents.upload` / `documents.publish` | `documentos_seguimiento_controller.py` |
| Producción Oficina · Calidad | UC-DOC-02 Subir y publicar fotos de seguimiento | Documentos | LEGACY-ONLY | `photos.upload` / `photos.publish` | `gestion_ot_controller.py` |
| Producción Oficina | UC-OT-L01 Crear, editar y archivar una OT | Órdenes | LEGACY-ONLY | `ot.edit` / `ot.archive` | `POST /catalogo-ot/guardar`, `/eliminar/<id>` |
| Producción Oficina | UC-OT-L02 Actualizar la fecha de término de una OT | Órdenes | LEGACY-ONLY | `ot.edit` | `PUT /api/produccion/ot/<id>/fecha-termino` |
| Producción Oficina | UC-PROD-L01 Actualizar una celda de avance | Producción | LEGACY-ONLY | `production.edit` | `POST /api/produccion/actualizar_celda` |
| Producción Oficina | UC-PROD-L02 Capturar ejecución retrospectiva | Producción | LEGACY-ONLY | `production.edit` | `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` |
| Producción Oficina | UC-PROD-L03 Configurar los procesos de una OT | Producción | LEGACY-ONLY | `production.process.edit` | `PUT /api/produccion/ot/<id>/configuracion-procesos` |
| Producción Oficina | UC-PROD-L04 Importar un Packing List desde Excel | Producción | LEGACY-ONLY | `production.edit` | `POST /api/produccion/importar` |
| Producción Oficina | UC-PROD-L05 Gestionar contenedores de Packing List | Producción | LEGACY-ONLY | `production.edit` | `POST/PUT/DELETE /api/produccion/packing_lists*` |
| Producción Oficina · Planeamiento · Gerencia | UC-PROD-L06 Consultar el avance de una OT | Producción | LEGACY-ONLY | `production.summary.view` | `GET /api/produccion/ot/<id>/avance` |
| Producción Oficina | UC-PROD-L07 Consultar / crear personal de producción | Producción | LEGACY-ONLY | — / `production.personnel.assign` | `GET/POST /api/produccion/personal` |
| cualquiera con sesión | UC-PROD-L08 Consultas de apoyo (rutas, componentes, ejecución, código) | Producción | LEGACY-ONLY | — | `produccion_controller.py` |
| cualquiera con sesión | UC-DASH-L01/L02 Dashboard legacy | Dashboard | LEGACY-ONLY | — | `GET /api/mes/dashboard/resumen`, `/operacion` |

---

## 4. Matriz FUTURE / INTENDED / BLOCKED

| Actor previsto | Caso | Módulo | Estado | Permiso previsto | Evidencia en código |
|---|---|---|---|---|---|
| TBD-06 | UC-OT-F01 Transicionar el estado de una OT | Órdenes | **INTENDED** | **inexistente** (`orders.*`, `production.release` no sembrados) | ninguna — sin servicio ni endpoint (gap P0-02) |
| Supervisor / Producción Oficina | UC-PROD-F01 Asignar trabajo a personal | Producción | **BLOCKED** | `production.personnel.assign` (sembrado) | `ProductionExecutionService.assign` (sin `/api/v1`) |
| Operario | UC-PROD-F02 Consultar el trabajo asignado | Producción | **BLOCKED** | **inexistente** para el operario (TBD-14) | ningún read model orientado al operario |
| Operario | UC-PROD-F03 Ejecutar el trabajo asignado | Producción | **BLOCKED** | **inexistente** (TBD-14) | `open/pause/resume/close/annul_session` — **cero HTTP** (gap P0-01) |
| Operario / Supervisor | UC-PROD-F04 Registrar avance de producción | Producción | **BLOCKED** | `production.edit` (hoy sólo `produccion_oficina`) | `record_progress`, `complete_process` — cero HTTP |
| Producción Oficina | UC-PROD-F05 Ajustar avance con motivo | Producción | **BLOCKED** | `production.edit` | `adjust_progress` — cero HTTP |
| Operario / Supervisor | UC-PROD-F06 Gestionar una incidencia de producción | Producción | **BLOCKED** | `production.incident.create` (sembrado) | `ProductionIncidentService` + tabla migrada (gap P1-03) |
| Producción Oficina | UC-PROD-F07 Definir, versionar y publicar una ruta | Producción | **BLOCKED** | `production.process.edit` | `ProductionRouteService` (5 métodos, **cero** llamadores, gap P1-02) |
| Producción Oficina | UC-PROD-F08 Publicar una revisión inmutable de Packing List | Producción | **BLOCKED** | `production.edit` | tablas de revisión migradas y sin leer (gap P1-01/P1-07) |
| Inspector de Calidad | UC-QA-F01 Consultar fabricación pendiente de inspección | Calidad | **FUTURE** | `quality.view` (**sembrado, inútil hoy**) | ninguna |
| Inspector de Calidad | UC-QA-F02 Registrar una inspección de calidad | Calidad | **FUTURE** | `quality.inspect` (sembrado) | ninguna |
| Inspector de Calidad | UC-QA-F03 Registrar una no conformidad | Calidad | **FUTURE** | `quality.inspect` | ninguna — `<<extend>>` de UC-QA-F02 |
| Responsable de Calidad | UC-QA-F04 Liberar fabricación | Calidad | **FUTURE** | `quality.release` (sembrado) | ninguna — requiere UC-OT-F01 |
| Responsable de Calidad | UC-QA-F05 Devolver fabricación a producción | Calidad | **FUTURE** | por definir | ninguna — **regla de retrabajo sin decidir** |
| Almacén | UC-WH-F01 Crear un requerimiento formal de materiales | Almacén | **FUTURE** (V5.7) | por definir | ninguna |
| Almacén | UC-WH-F02 Registrar una entrega parcial a producción | Almacén | **FUTURE** (V5.7/5.8) | por definir | ninguna |
| Logística | UC-LOG-F01 Registrar el despacho de una OT | Logística | **FUTURE** | `logistics.dispatch.create/edit` (**sembrado, inútil hoy**) | ninguna |
| Planeamiento | UC-PLA-F01 Programar la fabricación de una OT | Planeamiento | **FUTURE** | `planning.schedule.edit` (**sembrado, inútil hoy**) | ninguna |
| Coordinadora Comercial | UC-MSG-F01 Coordinación inter-áreas dentro de TSM Core | Mensajería | **FUTURE (decisión)** | `messages.write` para `comercial` | el hilo existe (UC-MSG-01); falta decisión TBD-10 |
| Administrador del Sistema | UC-ADM-F01 Administrar roles y permisos | Administración | **FUTURE** | `roles.manage`, `permissions.manage` (**sembrados, inútiles hoy**) | ningún endpoint los consume |
| Administrador del Sistema | UC-ADM-F02 Consultar la auditoría | Administración | **FUTURE** | `audit.view` (sembrado, inútil hoy) | hay rastros escritos, no hay pantalla |

### Permisos sembrados que hoy no desbloquean nada

`quality.view`, `quality.inspect`, `quality.release`,
`quality.documents.upload`, `logistics.view`, `logistics.dispatch.create`,
`logistics.dispatch.edit`, `planning.view`, `planning.edit`,
`planning.schedule.edit`, `roles.manage`, `permissions.manage`,
`settings.manage`, `audit.view`, `warehouse.kardex.view`, `warehouse.adjust`,
`client_portal.create`, `client_portal.publish`, `client_portal.revoke`.

**19 de 44 permisos (43 %) no gobiernan ninguna superficie alcanzable.**
Tres de ellos (`client_portal.*`) ni siquiera pertenecen a un rol. Ver
TBD-15.

---

## 5. Actividades de negocio que **no** son casos de uso

| Actividad | Área | Por qué no |
|---|---|---|
| Elaborar presupuesto | Presupuestos | Cero huella en el sistema |
| Aprobar presupuesto | Presupuestos | Cero huella |
| Elaborar planos de fabricación | Ingeniería | Cero huella |
| Elaborar requerimiento de materiales | Ingeniería | Cero huella; no confundir con Almacén |
| Comprar materiales | Logística/Compras | Cero huella |
| Contratar servicios externos (galvanizado, pintura) | Servicios | Cero huella |
| Facturar | Contabilidad | Cero huella (TBD-12) |
| Cobrar | Contabilidad | Cero huella (TBD-12) |
| Gestionar personal, nómina, legal, eventos | Administración/RR.HH. | Cero huella; el rol `administracion` es de consulta y **no** es esta área |
| Enviar correos a las áreas | Coordinación | **No existe** ningún mecanismo de correo. Lo que existe es un hilo por OT (UC-MSG-01) |
| Entregar/recibir el producto | Cliente | Actividad física; el registro del despacho sí sería UC-LOG-F01 (FUTURE) |

**Criterio aplicado (del propio flujo macro):** sólo se conserva como actor del
sistema quien interactúa **directamente** con TSM Core para lograr un
objetivo. Participar en el proceso empresarial por correo, conversación o
trabajo físico no convierte a nadie en actor del sistema.
