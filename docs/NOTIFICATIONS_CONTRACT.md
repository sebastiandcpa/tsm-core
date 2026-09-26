# Contrato de notificaciones globales (campana)

Estado: **v1 — contrato publicado antes de la implementación**. Dueño del
contrato y del backend: equipo backend. Dueño del frontend: Codex.
Cualquier cambio de este documento se coordina antes de que el frontend lo
adapte; el campo `contract_version` de `/api/v1/notifications/summary`
cambia cuando cambia algo incompatible.

Este documento describe lo que el backend entrega. No describe la
presentación: ni iconos, ni colores, ni textos de botones.

---

## 0. Principios

1. **La campana es global**: une avisos del MES (OT, producción) y de
   control de asistencia en un único recurso.
2. **Todo se filtra en el servidor por permisos efectivos** en el momento de
   la lectura: contenido, contador, enlaces y acceso al detalle. Los permisos
   efectivos son la unión de los roles activos del usuario
   (`Usuario.has_permission`). El frontend nunca recibe un aviso que luego
   tenga que esconder.
3. **Dos naturalezas distintas**:
   - **Notificación (evento)**: algo que *ocurrió* en un instante, se
     persiste junto con la operación de negocio que lo produjo, tiene
     destinatarios fijados en ese momento y estado *leída / no leída* por
     destinatario.
   - **Alerta vigente**: una *condición actual* (OT por vencer, periodo en
     revisión, terminal caído…). No se persiste: se calcula al consultar y
     desaparece sola cuando la condición deja de cumplirse. No se “lee”: a
     lo sumo se marca *vista* para que deje de sumar en el contador.
4. **Leer no es resolver**. Marcar una notificación como leída o una alerta
   como vista no cambia el estado de ninguna incidencia, periodo, OT ni
   mensaje, ni implica aceptación.
5. **Nada de datos inventados**: no hay destinatarios retroactivos ni
   lecturas retroactivas. Lo anterior a la migración no genera avisos.
6. **Un error de una fuente nunca se convierte en “no hay alertas”**: se
   informa como fuente no disponible.
7. Producción sigue restringida a `administrador_sistema` y
   `produccion_oficina`. Ningún enlace de la campana lleva a
   `/production/...`: los avisos de una OT enlazan a `/orders/<número>`, que
   exige `ot.view`. No se amplía `production.tracking.view`.
8. Almacén y Planeamiento **no generan** avisos en esta entrega (sus roles sí
   pueden recibir los avisos del MES que su matriz les permita).
9. Nunca se exponen costos ni jornales monetarios. Ningún aviso contiene
   montos; los avisos de asistencia sólo contienen conteos.

---

## 1. Catálogo: categorías, eventos, alertas, destinatarios y permisos

### 1.1 Categorías

Cada aviso pertenece a una categoría. La categoría define los **permisos
exigidos** (todos), si es **obligatoria** y a quién le llega **por defecto**.

| Categoría | Naturaleza | Ámbito | Permisos exigidos (todos) | Obligatoria para | Activa por defecto para | Suscribible por OT |
|---|---|---|---|---|---|---|
| `order.fin_doc` | evento | OT | `ot.view` | todos los elegibles | todos los elegibles | no (obligatoria) |
| `order.due_reminder` | alerta | OT | `ot.view` | — | quien tiene `ot.edit` | sí |
| `order.important_message` | evento | OT | `ot.view`, `messages.view` | todos los elegibles | todos los elegibles | no (obligatoria) |
| `order.photos` | evento | OT | `ot.view`, `photos.view` | — | nadie (opt-in) | sí |
| `order.documents.planos` | evento | OT | `ot.view`, `documents.view` | — | nadie (opt-in) | sí |
| `order.documents.otros` | evento | OT | `ot.view`, `documents.view` | — | nadie (opt-in) | sí |
| `production.incident` | evento + alerta | OT | `ot.view`, `production.edit` | todos los elegibles | todos los elegibles | no (obligatoria) |
| `production.labor_difference` | alerta | global | `production.labor.audit` | — | todos los elegibles | no |
| `attendance.incident` | alerta | global | `attendance.view` | — | quien tiene `attendance.justify` | no |
| `attendance.inactive_mark` | alerta | global | `attendance.view` | quien tiene `attendance.justify` | quien tiene `attendance.justify` | no |
| `attendance.period_review` | alerta | global | `attendance.justify` | todos los elegibles | todos los elegibles | no |
| `attendance.device` | alerta | global | `attendance.devices.manage` | todos los elegibles | todos los elegibles | no |
| `support.report` | evento | global | `support.manage` | todos los elegibles | todos los elegibles | no |
| `support.reply` | evento | global | — (se dirige sólo al autor del reporte) | todos los elegibles | todos los elegibles | no |

*Elegible* = usuario activo que tiene **todos** los permisos exigidos.

### 1.2 Eventos (notificaciones persistidas)

| `type` | Categoría | Se emite cuando (operación de negocio, misma transacción) | Clave de deduplicación |
|---|---|---|---|
| `FIN_DOC_SET` | `order.fin_doc` | Una OT existente sin Fin doc lo recibe al confirmar un documento de origen (`PATCH /api/v1/orders/<id>` con `documento_origen`). | `fin_doc:<ot_id>:set` |
| `FIN_DOC_DISCREPANCY` | `order.fin_doc` | Se confirma un documento cuyo término difiere del Fin doc vigente: el Fin doc **no cambia** (es inmutable) y se avisa de la discrepancia. | `fin_doc:<ot_id>:discrepancy:<fecha_documento>` |
| `IMPORTANT_MESSAGE` | `order.important_message` | Se publica un mensaje de OT marcado como importante (`POST /api/mensajes/enviar` con `importante: true`). | `message:<bitacora_id>` |
| `PHOTOS_PUBLISHED` | `order.photos` | Se guarda la selección de fotografías de Seguimiento y entra al menos una fotografía nueva. | `photos:<ot_id>:<sha1 de ids nuevos ordenados>` |
| `DOCUMENTS_PUBLISHED` | `order.documents.<planos\|otros>` | Se vincula al menos un documento nuevo en una categoría de Seguimiento. | `documents:<ot_id>:<categoría>:<sha1 de ids nuevos ordenados>` |
| `PRODUCTION_INCIDENT_REPORTED` | `production.incident` | Se registra una incidencia de producción (comando `report-incident`). | `incident:<incidencia_id>:reported` |
| `SUPPORT_REPORT_CREATED` | `support.report` | Alguien envía un reporte, idea o duda desde Ayuda (`POST /api/v1/support/reports`). Enlace `/settings` sección `support`. | `support-report:<reporte_id>` |
| `SUPPORT_REPORT_ANSWERED` | `support.reply` | Quien atiende cambia el estado o responde (`PATCH /api/v1/support/reports/<id>`). Llega **sólo al autor** (`audience`). Enlace `/profile` sección `support`. | `support-reply:<reporte_id>:<instante>` |

Reglas comunes de emisión:

- El **autor de la operación no se notifica a sí mismo**.
- Los destinatarios se fijan al emitir: usuarios **activos**, **elegibles**
  para la categoría y, si la categoría es opcional, **suscritos** (ver §3).
  Quien obtenga el permiso después no recibe eventos anteriores.
- La emisión va en la misma transacción que la operación. Si la operación
  hace rollback, no queda notificación. Si la base todavía no tiene la
  migración de notificaciones, la operación funciona igual y no se emite
  nada (se registra en el log).
- La emisión nunca interpreta texto de `bitacora_ot`: se llama explícitamente
  desde la operación estructurada.

**Fin doc — campo canónico verificado.** “Fin doc.” en el listado de OT es
`fechas.fecha_termino_documental`, que sale de
`ot_origen.comp_termino_original`. Esa columna es **inmutable** una vez
escrita (evento `before_update` en `models/catalogo_ot.py`): sólo puede pasar
de vacía a un valor. Por eso los únicos “cambios” reales son `FIN_DOC_SET` y
la discrepancia documentada `FIN_DOC_DISCREPANCY`. **No** se usa
`catalogo_ot.fecha_termino` (término de fabricación configurado, “Fin fab.”):
una reprogramación (`OT_REPROGRAMADA`) no es un cambio de Fin doc y no emite
`order.fin_doc`. La creación de una OT tampoco emite `FIN_DOC_SET` (no hay
valor anterior; no es un cambio).

### 1.3 Alertas vigentes (calculadas)

| `type` | Categoría | Condición | `severity` | Enlace |
|---|---|---|---|---|
| `ORDER_DUE_SOON` | `order.due_reminder` | Fin doc existe, OT no archivada, estado operacional ∉ {`CERRADA`, `CANCELADA`}, estado heredado ≠ `Terminado`, aviso de la OT activo y `hoy_planta ∈ [fin_doc − N, fin_doc]`. | `warning` | `/orders/<n>` sección `dates` |
| `ORDER_OVERDUE` | `order.due_reminder` | Igual, con `hoy_planta > fin_doc`. | `critical` | `/orders/<n>` sección `dates` |
| `PRODUCTION_INCIDENTS_OPEN` | `production.incident` | La OT (no archivada) tiene incidencias en `ABIERTA` o `EN_REVISION`. Una alerta por OT. | `critical` si alguna es `ALTA`/`CRITICA`, si no `warning` | `/orders/<n>` sección `incidents` |
| `LABOR_DIFFERENCES` | `production.labor_difference` | `daily_differences(ayer_planta).total > 0`. Sólo conteos por tipo; ni horas ni costos. | `warning` | `/labor` (si tiene `production.labor.view`) |
| `ATTENDANCE_INCIDENTS_PENDING` | `attendance.incident` | Incidencias sin resolver (ni `RESOLVED` ni `DISMISSED`, ni jornada justificada) entre `hoy − W` y `ayer` (W = ventana, §4.3). El día en curso se excluye para no avisar de jornadas abiertas. Excluye `INACTIVE_MARK`. Misma lógica que la bandeja de Incidencias (`history_report`). | `warning` | `/attendance?attendance=incidents` |
| `ATTENDANCE_INACTIVE_MARKS` | `attendance.inactive_mark` | Jornadas con marcaciones recibidas durante una baja manual, sin resolver, entre `hoy − W` y `hoy` (incluye hoy). | `critical` | `/attendance?attendance=incidents` |
| `ATTENDANCE_PERIOD_IN_REVIEW` | `attendance.period_review` | Un periodo de tareo en estado `REVIEW`. Una alerta por periodo. | `warning` | `/attendance?attendance=timesheet` |
| `ATTENDANCE_DEVICE_OFFLINE` | `attendance.device` | Terminal activo y emparejado sin contacto del agente durante más de `NOTIFICATIONS_DEVICE_OFFLINE_SECONDS` (propuesta: 600 s). | `critical` | `/attendance?attendance=devices` |
| `ATTENDANCE_DEVICE_ERROR` | `attendance.device` | Terminal activo con `agent_status` ∈ {`UNREACHABLE`, `AUTH_FAILED`, `CLOCK_ERROR`, `SYNC_ERROR`}. `SYNC_ERROR` cubre la sincronización fallida. | `critical` | `/attendance?attendance=devices` |

`hoy_planta` es el día de planta (`utils.plant_time.plant_day`, UTC−5), no el
día UTC del servidor.

La severidad no se calcula en el cliente.

### 1.4 Matriz por rol (roles de `ROLE_SEED`, sin suscripciones opcionales)

`O` = obligatoria · `D` = activa por defecto (puede silenciarse) ·
`S` = puede suscribirse (opt-in) · `—` = no elegible.

| Categoría | admin_sistema | prod_oficina | prod_planta | planeamiento | almacén | logística | calidad | comercial | gerencia | administración | RR. HH. |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `order.fin_doc` | O | O | O | O | O | O | O | O | O | O | — |
| `order.due_reminder` | D | D | S | S | S | S | S | S | S | S | — |
| `order.important_message` | O | O | — | O | O | O | O | O | O | O | — |
| `order.photos` | S | S | — | S | S | S | S | S | S | S | — |
| `order.documents.*` | S | S | — | S | S | S | S | S | S | S | — |
| `production.incident` | O | O | — | — | — | — | — | — | — | — | — |
| `production.labor_difference` | D | — | — | D | — | — | — | D | D | — | — |
| `attendance.incident` | D | — | — | — | — | — | — | — | S | S | D |
| `attendance.inactive_mark` | O | — | — | — | — | — | — | — | S | S | O |
| `attendance.period_review` | O | — | — | — | — | — | — | — | — | — | O |
| `attendance.device` | O | — | — | — | — | — | — | — | — | — | — |

Un usuario multirrol recibe la **unión**: por ejemplo `produccion_planta` +
`recursos_humanos` es elegible para `order.fin_doc` y para las alertas de
asistencia de RR. HH., y sigue sin ver mensajes, fotos ni documentos.

---

## 2. API

Todas las rutas viven bajo `/api/v1`, usan la sesión de Flask-Login (cookie)
y el mismo CSRF que el resto del SPA para métodos de escritura. Errores con el
sobre estándar: `{"error": {"code": "…", "message": "…"}}`.

Errores comunes:

| HTTP | `code` | Cuándo |
|---|---|---|
| 401 | `AUTHENTICATION_REQUIRED` | Sin sesión. |
| 403 | `PERMISSION_DENIED` | Falta un permiso de la ruta. |
| 403 | `PASSWORD_CHANGE_REQUIRED` | La sesión debe cambiar su contraseña temporal (regla existente de `/api/v1`). La campana no debe insistir. |
| 409 | `NOTIFICATIONS_SCHEMA_REQUIRED` | La base no tiene la revisión `20260925_0070`. El frontend muestra la campana deshabilitada, **no** “sin avisos”. |
| 400 | `INVALID_REQUEST` | Cuerpo o parámetros inválidos. |

Fechas: instantes en ISO‑8601 UTC con `Z`; días en `AAAA-MM-DD` (día de
planta).

Severidad de los eventos (fija por tipo): `FIN_DOC_SET` `info`,
`FIN_DOC_DISCREPANCY` `warning`, `IMPORTANT_MESSAGE` `warning`,
`PHOTOS_PUBLISHED` `info`, `DOCUMENTS_PUBLISHED` `info`,
`PRODUCTION_INCIDENT_REPORTED` `warning`.

### 2.1 `GET /notifications/summary`

Lo que la campana consulta periódicamente (propuesta: cada 60 s y al volver
el foco). Sin permiso específico: cualquier usuario autenticado; el contenido
se filtra por sus permisos.

```json
{"data": {
  "contract_version": 1,
  "unread_count": 3,
  "alert_count": 5,
  "unseen_alert_count": 2,
  "badge_count": 5,
  "complete": true,
  "unavailable_sources": [],
  "server_time": "2026-09-25T20:00:00Z"
}}
```

- `badge_count = unread_count + unseen_alert_count`.
- Si una fuente de alertas falla: `complete: false` y
  `unavailable_sources: [{"source": "attendance.incident", "status":
  "unavailable", "code": "SOURCE_UNAVAILABLE", "message": "…"}]`. `alert_count` sólo cuenta las
  fuentes disponibles; el frontend debe indicar que el conteo es parcial.
- Sólo aparecen fuentes de categorías a las que el usuario es elegible.

### 2.2 `GET /notifications`

Lista de notificaciones del usuario, más nuevas primero.

Parámetros: `state` = `all` (defecto) | `unread`; `category` (opcional, una
categoría del catálogo); `before_id` (cursor); `limit` 1–50 (defecto 20).

```json
{"data": [{
  "id": 812,
  "type": "IMPORTANT_MESSAGE",
  "category": "order.important_message",
  "severity": "warning",
  "title": "Aviso importante en la OT 2026-0126",
  "body": "Falta material",
  "order": {"id": 126, "number": "2026-0126"},
  "link": {"path": "/orders/2026-0126", "section": "messages"},
  "actor": {"name": "Rosa Quispe"},
  "created_at": "2026-09-25T15:04:05Z",
  "read_at": null,
  "data": {"message_id": 991, "label": "FALTA_MATERIAL", "excerpt": "Faltan planchas de 1/4…"}
}],
 "meta": {"limit": 20, "next_before_id": 790, "unread_count": 3}}
```

`next_before_id` es `null` en la última página. Paginación por cursor
(`before_id` = id de la última fila recibida), estable ante inserciones.

`data` por tipo (mínimo, sin contenido sensible):

| `type` | `data` |
|---|---|
| `FIN_DOC_SET` | `{"previous": null, "current": "2026-10-15"}` |
| `FIN_DOC_DISCREPANCY` | `{"current": "2026-10-15", "document": "2026-10-20"}` |
| `IMPORTANT_MESSAGE` | `{"message_id", "label", "excerpt"}` — `excerpt` ≤ 140 caracteres, leído del mensaje vigente al consultar. |
| `PHOTOS_PUBLISHED` | `{"count": 4}` — sin nombres, sin miniaturas. |
| `DOCUMENTS_PUBLISHED` | `{"count": 2, "document_category": "planos"}` — sin nombres. |
| `PRODUCTION_INCIDENT_REPORTED` | `{"incident_id", "incident_type", "incident_severity"}` |

`link.section` ∈ {`dates`, `messages`, `photos`, `documents`, `incidents`,
`null`}; el frontend lo traduce a su ancla/pestaña. `link` es `null` si el
usuario no tiene el permiso de la ruta destino.

### 2.3 `POST /notifications/read` y `POST /notifications/unread`

```json
{"ids": [812, 790]}
```
o, sólo para `read`, `{"all": true}` (opcional `"category"`).

Respuesta: `{"data": {"updated": 2, "unread_count": 1}}`.

- Máximo 200 ids. Los ids que no pertenecen al usuario o que no puede ver
  se **ignoran en silencio** (no se revela su existencia).
- Es idempotente: marcar leída una notificación ya leída conserva la primera
  `read_at`.
- Marcar leída **no** registra la lectura de un mensaje importante (§5).

### 2.4 `GET /notifications/alerts`

Parámetros: `category` (opcional), `limit` 1–200 (defecto 100).

```json
{"data": [{
  "key": "order.due_reminder:126",
  "category": "order.due_reminder",
  "type": "ORDER_OVERDUE",
  "severity": "critical",
  "title": "OT 2026-0126 vencida",
  "body": "Fin doc. 22/09/2026 · hace 3 días",
  "count": 1,
  "order": {"id": 126, "number": "2026-0126"},
  "link": {"path": "/orders/2026-0126", "section": "dates"},
  "since": "2026-09-23",
  "fingerprint": "5f1c…",
  "seen": false,
  "data": {"fin_doc": "2026-09-22", "fin_doc_uncertain": false, "days": 3, "state": "OVERDUE"}
}],
 "meta": {"total": 5, "limit": 100, "complete": true,
          "sources": [{"source": "order.due_reminder", "status": "ok"},
                      {"source": "attendance.incident", "status": "unavailable", "code": "SOURCE_UNAVAILABLE", "message": "…"}]}}
```

Orden: `critical` antes que `warning` antes que `info`; dentro de cada una,
`since` más antiguo primero. `meta.sources` sólo lista fuentes a las que el
usuario es elegible. Estados de fuente: `ok`, `unavailable` (excepción),
`schema_required` (la base no tiene la revisión que la fuente necesita).

`data` por tipo:

| `type` | `data` |
|---|---|
| `ORDER_DUE_SOON` / `ORDER_OVERDUE` | `{"fin_doc", "fin_doc_uncertain", "days", "state"}` — `days` = días que faltan (DUE_SOON) o de atraso (OVERDUE). |
| `PRODUCTION_INCIDENTS_OPEN` | `{"open": 2, "max_severity": "ALTA"}` |
| `LABOR_DIFFERENCES` | `{"date": "2026-09-24", "work_without_tareo": 1, "hours_without_assignment": 0, "open_sessions": 2, "hours_on_closed_orders": 0}` |
| `ATTENDANCE_INCIDENTS_PENDING` | `{"from", "to", "total": 7, "by_issue": {"MISSING_OUT": 3, "LATE": 4}}` — `total` = incidencias pendientes. |
| `ATTENDANCE_INACTIVE_MARKS` | `{"from", "to", "total": 1}` — `total` = jornadas afectadas. |
| `ATTENDANCE_PERIOD_IN_REVIEW` | `{"period_id", "from", "to", "group"}` |
| `ATTENDANCE_DEVICE_OFFLINE` / `…_ERROR` | `{"device_id", "device_name", "agent_status", "last_seen_at"}` |

Ninguna alerta de asistencia lleva nombres de personas: el detalle está en la
pantalla de asistencia, que exige `attendance.view`. En las alertas globales
`link.section` es `null`; `link` es `null` si el usuario no tiene el permiso
de la ruta (`/labor` exige `production.labor.view`).

### 2.5 `POST /notifications/alerts/seen`

```json
{"alerts": [{"key": "order.due_reminder:126", "fingerprint": "5f1c…"}]}
```

Respuesta: `{"data": {"updated": 1, "unseen_alert_count": 1}}`.

“Vista” sólo quita la alerta del contador. La alerta sigue listada mientras la
condición exista. Si la alerta cambia de forma material (su `fingerprint`
cambia: pasa de por vencer a vencida, aumenta el conteo, cambia la
severidad) vuelve a contar como no vista. Claves de categorías no elegibles se
ignoran.

### 2.6 Suscripciones

`GET /notifications/subscriptions`

```json
{"data": [{
  "category": "order.photos",
  "label": "Fotografías publicadas",
  "kind": "event",
  "scope": "order",
  "mandatory": false,
  "default_enabled": false,
  "global_enabled": false,
  "global_override": null,
  "orders": [{"order": {"id": 126, "number": "2026-0126"}, "enabled": true}]
}]}
```

Sólo lista categorías a las que el usuario es elegible. `global_enabled` es
el valor efectivo global (override o defecto).

`PUT /notifications/subscriptions` — cuerpo
`{"category": "order.photos", "order_id": 126 | null, "enabled": true}`.
Devuelve la categoría actualizada con la forma de arriba.

`DELETE /notifications/subscriptions?category=order.photos&order_id=126`
(sin `order_id` = override global) — vuelve al valor por defecto. 204.

| HTTP | `code` | Cuándo |
|---|---|---|
| 404 | `CATEGORY_NOT_FOUND` | Categoría desconocida. |
| 403 | `CATEGORY_NOT_PERMITTED` | El usuario no es elegible (le falta un permiso exigido). |
| 409 | `SUBSCRIPTION_MANDATORY` | Intento de desactivar una categoría obligatoria para él. |
| 422 | `SUBSCRIPTION_SCOPE_INVALID` | `order_id` en una categoría de ámbito global. |
| 404 | `ORDER_NOT_FOUND` | OT inexistente o archivada. |

### 2.7 Anticipación del recordatorio de vencimiento por OT

`GET /orders/<order_id>/due-reminder` (`ot.view`)

```json
{"data": {
  "order_id": 126,
  "fin_doc": "2026-10-15",
  "fin_doc_uncertain": false,
  "enabled": true,
  "days": null,
  "effective_days": 3,
  "default_days": 3,
  "source": "DEFAULT",
  "updated_at": null,
  "updated_by": null
 },
 "capabilities": {"edit": true}}
```

`PUT /orders/<order_id>/due-reminder` (`ot.edit`) — cuerpo
`{"enabled": true, "days": 5}`; `days` entero 0–60 o `null` (usar el
defecto). Registra `OT_AVISO_VENCIMIENTO_CONFIGURADO` en
`eventos_auditoria`. Errores: 404 `ORDER_NOT_FOUND`, 400 `INVALID_REQUEST`.

El formulario de edición de OT llama a este recurso después de guardar la OT
(son dos recursos independientes: el aviso no versiona la OT).

### 2.8 Mensajes importantes y confirmación de lectura

`POST /api/mensajes/enviar` (ruta existente, `messages.write`) acepta, además
de `ot_id` y `mensaje`:

- `importante` (bool, opcional, defecto `false`),
- `etiqueta` ∈ {`FALTA_MATERIAL`, `CALIDAD`, `SEGURIDAD`, `GENERAL`}
  (obligatoria si `importante`),
- `idempotency_key` (≤ 80 caracteres, recomendado si `importante`). Un
  reintento con la misma clave del mismo autor devuelve el mismo mensaje con
  `"replayed": true` y no crea otro mensaje ni otra notificación.

La respuesta de `POST /api/mensajes/enviar` añade `"replayed": false|true` y
el mensaje con los campos de abajo. Sin la migración, `importante: true`
responde 409 y un mensaje corriente se envía igual.

`GET /api/mensajes/<ot_id>`, `GET /api/v1/orders/<id>/workspace`
(`tracking.manual_messages`, que es lo que hoy pinta la conversación) y
`GET /api/seguimiento/<id>` (`manual_messages`) añaden a cada mensaje:

- `importante`: `null` | `{"etiqueta", "marcado_en"}`;
- `mi_lectura`: `null` | `{"leido_en"}` (sólo en importantes);
- `lecturas`: `null` | `{"leidos": 3, "destinatarios": 5}` — sólo cuando el
  usuario actual es el autor.

`POST /orders/<order_id>/messages/read` (`ot.view` + `messages.view`) —
cuerpo `{"message_ids": [991, 992]}` (≤ 100). El frontend lo llama cuando el
contenido del mensaje se **muestra** en la conversación de la OT.
Respuesta: `{"data": {"recorded": [991], "already_read": [992], "ignored": []}}`.
Sólo registra mensajes importantes, vigentes y de esa OT; el resto va a
`ignored`. Marca además como leída la notificación `IMPORTANT_MESSAGE` de ese
mensaje para ese usuario (el contenido ya se vio). Lo inverso no ocurre.

`GET /orders/<order_id>/messages/<message_id>/reads` — sólo el **autor** del
mensaje con `ot.view` + `messages.view`:

```json
{"data": {"message_id": 991, "recipients": 5,
          "read": [{"name": "Luis Pérez", "read_at": "…Z", "active": true}],
          "pending": [{"name": "Ana Díaz", "active": true}]}}
```

403 `READS_FORBIDDEN` para cualquier otro usuario; 404 `MESSAGE_NOT_FOUND`
si el mensaje no existe, no es de esa OT o no es importante.

`recipients`/`pending` son los destinatarios fijados al emitir que **siguen
siendo elegibles**; `read` incluye a quien leyó aunque hoy ya no sea
elegible o esté inactivo (`active: false`): es un hecho histórico.

### 2.9 Cambios en lecturas existentes (permisos de contenido)

Se corrigen las vías de lectura que sólo exigían `ot.view`:

| Recurso | Antes | Ahora |
|---|---|---|
| `GET /api/v1/orders/<id>/workspace` → `tracking.manual_messages` | `ot.view` | además `messages.view`; si no, `null` |
| `GET /api/v1/orders/<id>/workspace` → `tracking.photos` | `ot.view` | además `photos.view`; si no, `null` |
| `GET /api/v1/orders/<id>/workspace` → `documents` | `ot.view` | además `documents.view`; si no, `null` |
| `GET /api/seguimiento/<id>` → `manual_messages`, `photos` | `ot.view` | igual que el workspace (`null` sin permiso) |
| `GET /api/seguimiento/<id>/documentos` | `ot.view` | `ot.view` + `documents.view` (403) |
| `GET /api/seguimiento/documentos/<id>/contenido` y `/descargar` | `ot.view` | `ot.view` + `documents.view` (403) |
| `GET /seguimiento/fotos/<id>/miniatura` y `/imagen` | `ot.view` | `ot.view` + `photos.view` (403) |

El workspace añade `capabilities.view_messages`, `view_photos` y
`view_documents`; `/api/seguimiento/<id>` añade
`content_access: {"messages", "photos", "documents"}`. **`null` significa “sin permiso”, no “vacío”**: el
frontend no debe pintar “No hay fotografías” para un `null`. Con la matriz
actual esto afecta a `produccion_planta`. Las escrituras no cambian
(`production.edit`, `messages.write`), ni `ROLE_SEED`.

---

## 3. Suscripciones por usuario, OT y categoría

Resolución para un usuario U, categoría C y OT X:

1. Si U no es elegible para C → no recibe nada (ninguna suscripción lo
   cambia).
2. Si C es obligatoria para U → recibe siempre.
3. Si existe override de U para (C, X) → manda ese valor.
4. Si existe override global de U para C → manda ese valor.
5. Si no → el defecto de C para U (§1.1).

Así un usuario puede, por ejemplo, suscribirse a las fotografías de una sola
OT, o recibir recordatorios de todas salvo una.

- Para **eventos**, la resolución se aplica al emitir (fija destinatarios).
  Suscribirse después no trae eventos anteriores.
- Para **alertas**, se aplica al consultar.
- Una suscripción nunca eleva permisos: se exige elegibilidad al crearla
  (403) y se vuelve a exigir en cada lectura.

---

## 4. Anticipación del vencimiento (Fin doc)

### 4.1 Regla

Con `N` = días efectivos de anticipación de la OT:

- `hoy_planta < fin_doc − N` → sin alerta.
- `fin_doc − N ≤ hoy_planta ≤ fin_doc` → `ORDER_DUE_SOON` (`days =
  fin_doc − hoy_planta`, 0 el mismo día).
- `hoy_planta > fin_doc` → `ORDER_OVERDUE` (`days = hoy_planta − fin_doc`).
- Sin Fin doc, OT archivada, `CERRADA`, `CANCELADA`, estado heredado
  `Terminado` (OT históricas sin ciclo de vida V5) o aviso desactivado → sin
  alerta.
- `N = 0` → sólo el mismo día y después.

### 4.2 Configuración

- Por OT, en `ot_aviso_vencimiento` (`enabled`, `days`). Fila ausente o
  `days = null` → defecto de instalación.
- Defecto de instalación: variable `NOTIFICATIONS_DUE_REMINDER_DEFAULT_DAYS`,
  **propuesta inicial 3**. No es una regla confirmada (decisión pendiente,
  §8).
- Editar la anticipación exige `ot.edit`.

### 4.3 Otros parámetros (propuestas, configurables)

| Variable | Propuesta | Uso |
|---|---|---|
| `NOTIFICATIONS_ATTENDANCE_WINDOW_DAYS` | 7 (máx. 31) | Ventana de incidencias de asistencia. |
| `NOTIFICATIONS_DEVICE_OFFLINE_SECONDS` | 600 | Silencio de terminal que se considera caída (la pantalla usa 180 s para su punto verde; la campana sólo avisa de caídas sostenidas). |
| `NOTIFICATIONS_ALERT_CACHE_SECONDS` | 60 | Caché en proceso de las fuentes globales costosas (asistencia, tareo). |

---

## 5. Semántica: notificación leída ≠ mensaje leído ≠ alerta resuelta

| Concepto | Qué es | Quién lo cambia | Efectos |
|---|---|---|---|
| Notificación leída | `notificacion_destinatarios.leida_en` del usuario. | Sólo ese usuario, con acción explícita (`POST /notifications/read`), o por la lectura del mensaje (abajo). | Sólo el contador de ese usuario. |
| Mensaje leído | `mensajes_ot_lecturas`: el contenido de un mensaje importante se **mostró** al usuario en la conversación de la OT. | El usuario al ver la conversación (`POST /orders/<id>/messages/read`). | Confirmación de lectura visible sólo para el autor. Marca leída la notificación de ese mensaje. |
| Alerta vista | `notificacion_alertas_vistas` (clave + huella). | El usuario. | Sólo el contador. La alerta sigue listada. |
| Alerta resuelta | La condición dejó de existir (incidencia resuelta, periodo aprobado, terminal reconectado, OT cerrada). | La operación de negocio correspondiente, con su permiso. | La alerta desaparece para todos. |

Reglas:

- **Abrir la campana no marca nada**. Listar no cambia estados.
- Marcar notificaciones como leídas no registra lectura de mensajes.
- Leer (notificación o mensaje) no resuelve incidencias, no aprueba periodos
  ni implica aceptación de lo que el mensaje pide.
- Confirmación de lectura: sólo el autor ve quién leyó y quién falta. Los
  demás receptores sólo ven su propio estado.

---

## 6. Persistencia, deduplicación, retiros, revocaciones y usuarios desactivados

### 6.1 Tablas (revisión `20260925_0070`, reversible, **no ejecutada**)

| Tabla | Propósito | Claves |
|---|---|---|
| `notificaciones` | Un evento. `tipo`, `categoria`, `ot_id` (FK `catalogo_ot`, CASCADE), `entidad_tipo`/`entidad_id`, `clave_dedupe` (UNIQUE), `actor_id` (FK `usuarios`, SET NULL), `actor_nombre` (instantánea), `datos` (JSON mínimo), `creado_en`, `retirado_en`, `motivo_retiro`. | `ix (ot_id)`, `ix (entidad_tipo, entidad_id)` |
| `notificacion_destinatarios` | Destinatario fijado al emitir y su lectura. | PK (`notificacion_id`, `usuario_id`), ambos CASCADE; `ix (usuario_id, leida_en)` |
| `notificacion_suscripciones` | Overrides por usuario/categoría/OT. | UNIQUE parcial (`usuario_id`, `categoria`, `ot_id`) con OT y (`usuario_id`, `categoria`) sin OT |
| `notificacion_alertas_vistas` | Alerta vista por usuario (clave + huella). | PK (`usuario_id`, `alerta_clave`) |
| `mensajes_ot_importantes` | Satélite 1:1 de `bitacora_ot` para mensajes importantes. | PK `bitacora_id` (CASCADE); UNIQUE (`autor_id`, `clave_idempotencia`) |
| `mensajes_ot_lecturas` | Confirmación de lectura. | PK (`bitacora_id`, `usuario_id`), CASCADE |
| `ot_aviso_vencimiento` | Anticipación por OT. | PK `ot_id` (CASCADE), CHECK `dias` 0–60 |

`bitacora_ot`, `catalogo_ot` y el resto de tablas existentes **no se
modifican**. La migración no hace backfill: no crea notificaciones, lecturas
ni destinatarios para hechos anteriores. El `downgrade` elimina sólo estas
siete tablas.

### 6.2 Deduplicación y reintentos

- `clave_dedupe` UNIQUE: emitir dos veces el mismo hecho produce una sola
  notificación. La inserción va en un *savepoint*; una colisión concurrente
  no aborta la operación de negocio.
- Mensajes importantes: `idempotency_key` por autor (§2.8).
- Incidencias: la clave es el id de la incidencia.
- Fotos/documentos: la clave es el conjunto de ids nuevos; reenviar la misma
  selección no produce un segundo aviso (tampoco hay ids nuevos).
- Discrepancia de Fin doc: la clave incluye la fecha del documento; confirmar
  otra vez el mismo documento no repite el aviso.

### 6.3 Retiros

- Mensaje importante eliminado por su autor → la notificación queda con
  `retirado_en`; desaparece de listas y contadores de todos; sus lecturas y
  su marca de importancia se borran con el mensaje (CASCADE). No se conserva
  copia del texto (`excerpt` se lee del mensaje vivo).
- OT archivada → sus notificaciones y alertas no se muestran ni cuentan
  mientras esté archivada. OT eliminada → CASCADE.
- Fotos o documentos retirados después → la notificación de publicación se
  mantiene (fue un hecho); el enlace muestra el estado actual.

### 6.4 Permisos revocados

Se comprueban **en cada lectura**: una notificación de una categoría para la
que el usuario ya no es elegible no se lista, no cuenta y no puede marcarse.
Si recupera el permiso, vuelve a verla (la fila no se borra). No recibe
eventos emitidos mientras no fue elegible.

### 6.5 Usuarios desactivados

No reciben eventos nuevos (la emisión filtra `usuarios.activo`) y no pueden
iniciar sesión. Sus filas se conservan. En la confirmación de lectura se
muestran con `active: false`.

### 6.6 Retención

Sin purga automática en esta entrega (decisión pendiente, §8).

---

## 7. Archivos y pruebas

### 7.1 Archivos que se modifican (backend)

Nuevos:

- `backend/models/notificacion.py` — modelos de §6.1.
- `backend/services/notification_catalog.py` — categorías, permisos, defectos.
- `backend/services/notification_service.py` — emisión, destinatarios,
  deduplicación, suscripciones, lecturas.
- `backend/services/notification_alerts.py` — fuentes de alertas vigentes.
- `backend/controllers/notifications_controller.py` — rutas de §2.
- `backend/migrations/versions/20260925_0070_notificaciones.py`.
- `backend/tests/test_notifications.py`, `backend/tests/test_notification_read_paths.py`.

Modificados (sólo lo necesario):

- `backend/utils/schema_capabilities.py` — capacidad `supports_notifications`.
- `backend/controllers/api_v1_controller.py` — registrar rutas; workspace con
  permisos de contenido; el borrado de una cuenta elimina su estado personal
  de la campana (destinatarios, suscripciones, alertas vistas) en lugar de
  bloquearse por él. Las confirmaciones de lectura sí cuentan como historia
  operativa y siguen impidiendo borrar la cuenta (se desactiva).
- `backend/controllers/gestion_ot_controller.py` — `/api/seguimiento/<id>`,
  fotos (lectura con `photos.view`; emisión al publicar).
- `backend/controllers/documentos_seguimiento_controller.py` — lectura con
  `documents.view`; emisión al publicar.
- `backend/controllers/produccion_controller.py` — mensaje importante,
  idempotencia, retiro al eliminar, campos de lectura.
- `backend/controllers/production_execution_controller.py` — emisión al
  registrar incidencia.
- `backend/services/ot_origin_document_service.py` — emisión de Fin doc.
- `backend/services/audit_trail.py` — acción `OT_AVISO_VENCIMIENTO_CONFIGURADO`.
- `backend/tests/test_ot_tracking_workspace.py` — no hizo falta cambiarla:
  sus roles sí tienen los permisos de contenido.
- `backend/tests/test_photo_media_performance.py`,
  `test_tracking_photos.py`, `test_tracking_photo_payload_dates.py`,
  `test_drive_transport_concurrency.py` — migradas (MIGRATE): leían fotos y
  documentos con el usuario heredado «viewer», que la siembra convierte en
  Producción Planta (sólo `ot.view`), es decir, fijaban la vía amplia que
  esta entrega cierra. Ahora ese lector recibe Gerencia (consulta con
  `photos.view`/`documents.view`, sin escritura). Lo que cada prueba mide no
  cambia.

No se toca `frontend/`, `ROLE_SEED`, `.env.example` ni `.claude/`.

### 7.2 Pruebas previstas

- Matriz de los 11 roles: elegibilidad por categoría y destinatarios reales
  de cada evento.
- Usuario multirrol (unión) y rol desactivado.
- Revocación de permisos: oculta, no cuenta, no se puede marcar; restaurar la
  devuelve; no recibe eventos del periodo sin permiso.
- Contadores: `unread_count`, `unseen_alert_count`, `badge_count`, filtro por
  categoría.
- Lecturas ajenas: ids de otro usuario ignorados; confirmación de lectura
  sólo para el autor.
- Suscripciones que intentan eludir permisos (403), obligatorias (409),
  ámbito inválido (422), suscripción vieja sin permiso sin efecto.
- Repetición de eventos: misma clave, reintento de mensaje con
  `idempotency_key`, reconfirmación de documento.
- Límites de fechas: `fin_doc − N − 1`, `fin_doc − N`, `fin_doc`,
  `fin_doc + 1`, `N = 0`, cambio de día de planta a las 05:00 UTC.
- Fuente con error → `complete: false`, nunca cero silencioso.
- Lecturas corregidas (`produccion_planta` sin mensajes/fotos/documentos).
- Mensaje eliminado → notificación retirada.
- Sin migración → 409 en la API y operación de negocio intacta.

---

## 8. Decisiones de producto pendientes

1. **Días de anticipación por defecto**: propuesta 3; confirmar.
2. **Fin doc inmutable**: hoy sólo puede fijarse una vez. Si el negocio
   necesita corregirlo, hace falta un camino con motivo y auditoría (fuera de
   esta entrega). ¿Debe notificarse también la reprogramación de *Fin fab.*
   (`OT_REPROGRAMADA`)? Hoy no.
3. **`COMPLETADA`**: la propuesta sigue avisando vencimiento de OT con
   producción terminada pero no cerrada (puede faltar despacho). Confirmar.
4. **Quién ve lecturas**: propuesta, sólo el autor. ¿Debe verlas también el
   administrador o quien tiene `ot.edit`?
5. **Etiquetas de mensaje importante**: `FALTA_MATERIAL`, `CALIDAD`,
   `SEGURIDAD`, `GENERAL`. ¿Hace falta un permiso propio para destacar
   (hoy basta `messages.write`)? Crear un permiso nuevo implicaría tocar la
   matriz, que no se modifica en esta entrega.
6. **Historial de la OT (`audit_events`)**: sigue bajo `ot.view`; algunas
   líneas de bitácora mencionan nombres de archivos publicados. No se filtra
   porque exigiría interpretar texto libre. ¿Se restringe el historial?
7. **Incidencias de producción en el workspace** (`/orders/<id>/incidents`)
   siguen bajo `ot.view`; la campana sólo las envía a `production.edit`.
8. **Umbral de terminal caído** en la campana (propuesta 600 s).
9. **Retención** de notificaciones leídas (propuesta: 180 días; sin purga
   todavía).
10. **Excluir fines de semana/feriados** del cálculo de anticipación: hoy
    son días naturales.
