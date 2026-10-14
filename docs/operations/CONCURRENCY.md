# Concurrencia: bloqueos, choques y estado en memoria

Actualización del 14 de octubre de 2026: la [revisión del backend MES](MES_BACKEND_REVIEW_2026-10-14.md)
añade detección de workers/réplicas, presupuesto de conexiones y readiness que
rechaza límites en memoria al escalar. En ese modo los snapshots operativos
locales de las filas siguientes se omiten; las cachés de bytes permanecen. El
despacho manual bloquea OT antes de leer el alcance y audita en la misma
transacción. Los límites de sentencia/bloqueo/transacción son configurables.

Vigente desde el 2 de octubre de 2026 (auditoría de sostenibilidad, A12–A13).
Lo verifican `backend/tests/test_postgres_concurrency.py` (conexiones
simultáneas reales; sólo corre en PostgreSQL, como en CI).

## Orden de bloqueos

Toda escritura que toca varias filas protegidas las bloquea en este orden, y
nunca al revés:

1. **Persona** de producción (`personal_produccion`), por id ascendente.
2. **Foto** de la bandeja (`bandeja_fotografias`).
3. **OT** (`catalogo_ot`), por id ascendente cuando son varias.
4. Filas hijas: plan, ciclo de vida, avance, tramo, requerimiento, lote.

Dos operaciones que siguen el mismo orden se esperan; no se bloquean
mutuamente. Quien añada un flujo nuevo que bloquee una OT y luego una persona
crea un riesgo de interbloqueo: debe invertir su orden.

`FOR UPDATE` sobre un modelo que carga relaciones con `LEFT JOIN`
(`lazy='joined'`) falla en PostgreSQL. Usar `with_for_update={'of': Modelo}`
o bloquear sólo el id con `select(Modelo.id)…with_for_update()` y recargar.
SQLite ignora `FOR UPDATE`: sólo las pruebas en PostgreSQL detectan este error
(así llegó a producción el fallo del tareo del 30/09).

## Qué pasa ante un choque

| Situación | Respuesta |
| --- | --- |
| Dos ediciones desde la misma versión (OT, planeamiento, alcance, requerimiento, foto, tramo) | La primera gana; las demás reciben 409 con `current_version` cuando existe. El cliente lo muestra y pide recargar. |
| El mismo envío repetido (doble clic, red que reintenta) | Clave de idempotencia: se devuelve el mismo resultado, sin duplicar. |
| Tramos de una persona que se solapan | Uno entra; los demás se rechazan. |
| Cerrar una OT mientras se registran horas | Ambos bloquean la OT: ninguna hora entra después del cierre. |
| Interbloqueo o tiempo de espera de bloqueo de PostgreSQL | Hoy termina en 500 con rollback completo; nada queda a medias. No se reintenta automáticamente una mutación: la persona recarga y repite. El orden de bloqueos de arriba existe para que no ocurra. |

## Estado que vive en la memoria del proceso

Producción corre **un** proceso gunicorn (`WEB_CONCURRENCY=1`) con varios
hilos. Estos estados son por proceso; con un solo proceso son coherentes.

| Estado | Dónde | Vida | Si hubiera 2+ procesos o réplicas |
| --- | --- | --- | --- |
| Límites de intentos (login, reportes) | Flask-Limiter, `RATELIMIT_STORAGE_URI=memory://` | Hasta reiniciar | Cada proceso cuenta aparte: el límite efectivo se multiplica. **Pasar a Redis antes** (`redis` ya está en requirements). |
| Listado de Drive por OT | `reporte_fotografico_controller._drive_listing_cache` | 60 s, invalidado al escribir | Otro proceso no se entera de la invalidación: una foto recién subida puede no verse hasta 60 s. |
| Conteo de fotos por OT | `_photo_count_cache` | 300 s, invalidado al escribir | Igual, hasta 5 min. |
| Miniaturas de Drive | `services/drive_media._cache` | En memoria | Sólo costo: cada proceso descarga las suyas. |
| Dashboard (resumen y operación) | `mes_controller._dashboard_cache` | 12 s | Cifras distintas hasta 12 s entre procesos. |
| Analítica del dashboard | `api_v1_controller._dashboard_analytics_cache` | 30 s | Igual, hasta 30 s. |
| Alertas de notificaciones | `notification_alerts._cache` | Corto | Igual, breve. |
| Capacidades del esquema | `utils/schema_capabilities` | Hasta completar; incompleto 30 s | Coherente: cada proceso relee la revisión. |
| Política CSP, compresión | `app._csp_cache`, `http_compression._cache` | Hasta cambiar el build | Coherente: derivan de archivos. |
| Consumidor de la cola de fotos | `services/photo_queue` (hilo) | Vida del proceso | **Ya es seguro**: candado consultivo en PostgreSQL, un solo consumidor activo. |

### Antes de subir `WEB_CONCURRENCY` o el número de réplicas

1. `RATELIMIT_STORAGE_URI` a un Redis compartido (la app ya avisa
   `production_rate_limit_uses_local_memory` al arrancar con memoria).
2. Declarar `APP_MAX_REPLICAS`, `WEB_CONCURRENCY` y `DB_CONNECTION_BUDGET`.
   El modo escalado evita snapshots operativos locales; medir el costo de
   recalcular antes de aumentar tráfico. Una caché compartida de lecturas puede
   evaluarse después con evidencia de carga y una política de invalidación.
3. Repetir la prueba de carga con dos procesos y medir.

La capacidad medida el 26/09 (10 usuarios con holgura, techo en la CPU del
contenedor) indica que hoy hace falta más CPU antes que más procesos.
