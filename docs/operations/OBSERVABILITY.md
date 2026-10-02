# Observabilidad: qué vigilar y qué hacer cuando suena

Vigente desde el 2 de octubre de 2026 (auditoría de sostenibilidad, A18).

TSM Core ya escribe un log JSON por petición (`request_completed` con método,
ruta, estado, duración y `request_id`) y los errores con su traza. Azure los
guarda en Log Analytics (`workspacergtsmcorestg8bca`, 30 días). Lo que faltaba
era que alguien se enterara: el tareo diario falló en producción el 30/09 y no
lo supo nadie hasta revisar los logs a mano dos días después.

Nada de esto está creado en Azure: crear reglas de alerta es un cambio de
infraestructura que requiere autorización. Las consultas se probaron en modo
lectura contra el workspace real.

## Alertas propuestas

| Alerta | Consulta (ventana) | Umbral | Qué hacer |
| --- | --- | --- | --- |
| Una escritura falla | 5xx en `POST`/`PUT`/`PATCH`/`DELETE` (15 min) | ≥ 1 | Buscar el `request_id` en los logs, ver la traza. Si es de un despliegue reciente, volver a la imagen anterior (`IMAGE_RELEASES.md`). |
| Lecturas fallando | 5xx en `GET` (15 min) | ≥ 5 | Igual; si coincide con la base, revisar `/health`. |
| La base no sirve a esta versión | `/health` con 503 (5 min) | ≥ 3 | `"schema": "incompatible"`: falta migrar. `"database": "unavailable"`: ver PostgreSQL. |
| Cola de fotos detenida | `photo_queue_photo_parked` o `photo_queue_pass_failed` (1 h) | ≥ 1 | `GET /api/v1/production/photo-inbox/queue`: qué fotos y por qué. Revisar Drive. |
| Historial rechazado | `audit_event_refused_schema_too_old` (1 h) | ≥ 1 | La base perdió `eventos_auditoria` o está bajo el mínimo: no se guardan cambios hasta corregirlo. |
| Intentos desde otro sitio | `cross_site_mutation_rejected` (1 h) | ≥ 20 | Ver `source` en el log. Si es un origen propio nuevo, añadirlo a `CSRF_TRUSTED_ORIGINS`. |
| Lentitud | p95 de `duration_ms` por ruta (30 min) | > 3000 ms | Ver qué ruta y si coincide con un reporte pesado o con CPU al tope (capacidad: un proceso, ver `CONCURRENCY.md`). |

### Consultas

Escrituras con error (la que habría avisado del tareo):

```kusto
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(15m)
| where Log_s has "request_completed"
| extend status = toint(extract("status.: ([0-9]+)", 1, Log_s)),
         method = extract("method.: .([A-Z]+)", 1, Log_s),
         path = extract("path.: .([^\"]+)", 1, Log_s)
| where status >= 500 and method in ("POST", "PUT", "PATCH", "DELETE")
| summarize n = count() by method, route = replace_regex(path, "/[0-9]+", "/:id")
```

Eventos con nombre propio (cambiar el texto buscado):

```kusto
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(1h)
| where Log_s has "photo_queue_photo_parked" or Log_s has "photo_queue_pass_failed"
| summarize n = count()
```

Lentitud por ruta:

```kusto
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(30m)
| where Log_s has "request_completed"
| extend ms = todouble(extract("duration_ms.: ([0-9.]+)", 1, Log_s)),
         path = extract("path.: .([^\"]+)", 1, Log_s)
| summarize p95 = percentile(ms, 95), n = count() by route = replace_regex(path, "/[0-9]+", "/:id")
| where n >= 5 and p95 > 3000
```

### Crear una regla (requiere autorización)

```bash
az monitor scheduled-query create -g rg-tsm-core-stg -n tsm-escrituras-con-error \
  --scopes <id del workspace> --evaluation-frequency 5m --window-size 15m \
  --condition "count 'Escrituras' > 0" --condition-query Escrituras="<consulta de arriba>" \
  --action-groups <grupo con el correo del responsable> --severity 1
```

## Pendiente de decisión

- **Responsable** que recibe las alertas y su canal (correo, WhatsApp vía
  integración, Teams).
- Retención de logs: hoy 30 días; la política propuesta dice 90
  (`docs/DATA_RETENTION.md`).
- No se propone trazas distribuidas: un proceso, una base y Drive se explican
  con el `request_id` que ya recorre logs y respuestas.
