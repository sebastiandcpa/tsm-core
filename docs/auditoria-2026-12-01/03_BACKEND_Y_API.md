# 03 — Backend y API

## Inventario de rutas

Al importar la aplicación quedan registradas **284 reglas de URL**: `/api/v1` (mayoría), blueprints heredados (`/api/produccion`, `/api/seguimiento`, `/api/mensajes`, `/catalogo-ot`, `/reporte/api`, `/seguimiento/fotos`), rutas del SPA, salud, `robots.txt` y `sitemap.xml`.

## Prueba activa de autorización (entorno aislado)

Se usó un script propio (`authz_probe.py`, en el scratchpad de la sesión) sobre **SQLite temporal desechable**. El script recorre las 284 reglas sustituyendo parámetros por `1` o `x`, y envía cada método:

1. **Sin sesión:** todas las rutas de negocio devuelven 401/403. Las únicas excepciones son públicas por diseño: login, solicitud de restablecimiento, `/auth/me`, logout, salud, `robots.txt`, endpoints del agente y terminal de asistencia (autenticados por token de dispositivo; respondieron 409 por capacidad de esquema en SQLite) y los endpoints de invitado, que exigen token.
2. **Usuario autenticado sin ningún permiso:** respondieron sin 401/403:

| Ruta | Respuesta | Interpretación |
|---|---|---|
| `GET /api/produccion/personal` | **200** | **Fuga: nombres y DNI** (TSM-SEC-001) |
| `GET /api/produccion/componentes/<pl_id>` | **200** | Fuga de componentes de cualquier PL (TSM-SEC-002) |
| `GET /api/produccion/rutas` | **200** | Fuga de catálogo de rutas (TSM-SEC-002) |
| `GET /api/produccion/componentes/<id>/ejecucion` | 409 | Pasó la autorización (TSM-SEC-002) |
| `GET /api/produccion/buscar_codigo/<codigo>` | 400 | Pasó la autorización (TSM-SEC-002) |
| `POST /catalogo-ot/guardar` | 400 | Valida antes de autorizar; no escribe (TSM-SEC-005) |
| perfil, contraseña propia, presencia, notificaciones propias, soporte propio, onboarding | 200/204/400/409 | Correcto: recursos del propio usuario |

**Conclusión:** la superficie `/api/v1` aplica permisos por capacidad de forma consistente. Las 5 rutas abiertas están en el blueprint heredado `produccion_controller.py` y ninguna prueba las detectó (TSM-QA-001).

## Evaluación por criterio

| Criterio | Estado | Evidencia |
|---|---|---|
| Manejo de errores HTTP | Bueno | `app.py:514-560`: 400/403/404/405/413/429/500 en JSON para el SPA y HTML para navegación; el 500 nunca describe el fallo y queda registrado con `request_id`. |
| Estandarización de respuestas | Parcial | `/api/v1` usa `{data}` / `{error:{code,message}}`; las rutas heredadas usan `{success, error}` (dos contratos). |
| Validación de entrada | Buena | Validación de tipos y longitudes en login (`api_v1_controller.py:989-1000`), JSON objeto obligatorio (`app.py` `reject_invalid_api_json`), límites de cuerpo de 16 kB en auth/perfil/usuarios y de 256 kB en avance compartido (`app.py:297`), `MAX_CONTENT_LENGTH` de 50 MB. |
| Subida de archivos | Buena | Pillow con límite de píxeles y `verify()`, detección de bombas de descompresión, Excel con `defusedxml`, límite de tamaño expandido del ZIP, rechazo de archivos cifrados, `keep_vba=False` (`services/labor_history_excel.py`, `services/photo_inbox.py`, `services/packing_source_service.py`). |
| Inyección SQL | Sin hallazgos | 241 usos de `text()`, todos con parámetros enlazados; sin SQL construido por formato (grep de `text(f"`, `.format(`, `%`). |
| Inyección de comandos y deserialización | Sin hallazgos | Sin `subprocess`, `os.system`, `eval`, `pickle` ni `yaml.load` en código de aplicación. |
| Inyección de fórmulas en Excel exportado | Mitigada | `requirement_export_service.py:118-124` fuerza `data_type='s'`. |
| Concurrencia | Buena | 79 `with_for_update`, orden de bloqueos documentado, versionado optimista con 409 y `current_version` (124 referencias), prueba en PostgreSQL real (`test_postgres_concurrency.py`). |
| Idempotencia | Buena | Claves de idempotencia en 14 módulos (avance, tareo, fotos, soporte, notificaciones). |
| Rate limiting | Correcto con 1 réplica | Login 5/min por IP y 10/15 min por usuario; restablecimiento 5/h y 3/h; invitado 10/min al abrir sesión. Almacenamiento `memory://` (TSM-OPS-007). |
| Timeouts | Correctos | gunicorn 120 s; Redis 2 s; cliente SPA 130/300 s; límites de sentencia y bloqueo configurables (CONCURRENCY.md). |
| Reintentos y backoff | Ausentes en mutaciones (decisión documentada) | Una mutación fallida no se reintenta sola; la persona recarga. Es adecuado para evitar duplicados. |
| Integración Google Drive | Aceptable | Cola de fotos con un consumidor protegido por bloqueo consultivo de PostgreSQL; verificación MD5 al descargar (`photo_drive_sync.py:140`). **N/E:** comportamiento ante cuota o caída prolongada de Drive. |
| Tareas en segundo plano | Mínimas | Un hilo consumidor en el proceso web; no hay planificador para purgas (TSM-DB-002). |
| Paginación | Parcial | Listas de auditoría limitadas (`limit(100)`); listados principales completos (adecuado al volumen actual). |
| Complejidad | Alta en puntos críticos | TSM-CODE-001. |

## Endpoints de dispositivos (asistencia)

El token del terminal viaja en la URL (`/attendance/events/hook/<token>`) por una limitación del firmware. Está documentado, y el log de la aplicación lo redacta (`utils/logging_config.py:67-78`). El riesgo residual son los logs de proxies intermedios (CLOUD_READINESS_GAPS, P2 conocido). No se repite como hallazgo nuevo.

## Rendimiento de endpoints

**No se midieron tiempos de respuesta de endpoints autenticados en producción**: requeriría credenciales reales. En producción se midió `/api/v1/auth/me` (42 ms) y `/health/live` (TTFB 142 ms con la red incluida). La evidencia de carga disponible es histórica (TSM-PERF-001).

## Puntuación: 76/100

Backend defensivo, con validación, límites, idempotencia, bloqueos y contrato de errores muy por encima de lo habitual en un sistema de este tamaño. Restan puntos las rutas heredadas sin permiso, la duplicidad de contratos y la complejidad de las funciones centrales.
