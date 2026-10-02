# Avance sobre la auditoría de sostenibilidad del 2 de octubre de 2026

Registro de trabajo sobre `docs/AUDITORIA_SOSTENIBILIDAD_2026-10-02.md`. Se
actualiza al cerrar cada punto; si la sesión se interrumpe, retomar desde la
primera fila que no diga «hecho».

Reglas que se mantuvieron: sin commits, sin push, sin despliegues, sin tocar
Neon, Azure ni el laboratorio de migraciones. Las pruebas contra PostgreSQL
usan un servidor desechable propio (`initdb` en un directorio temporal,
puerto 55432), no el servicio PostgreSQL de la máquina. En Azure sólo se
hicieron lecturas (imagen activa y logs).

## Hallazgo urgente

**El tareo diario falla en producción desde el 30/09 22:03 UTC.** La revisión
activa `tsm-core-stg--0000111` corre la imagen del commit `7798e7a`
(`sha256:46139e08…`). Ese commit bloquea a la persona con
`SELECT … LEFT OUTER JOIN puestos_produccion … FOR UPDATE`, que PostgreSQL
rechaza («FOR UPDATE cannot be applied to the nullable side of an outer join»).
Log Analytics muestra 3 `POST /api/v1/production/labor/daily` con 500 ese día y
el mismo error 3 veces. SQLite ignora `FOR UPDATE`, por eso la suite no lo vio.

Corrección local: `services/production_labor_service.py` (`FOR UPDATE OF
personal_produccion`), cubierta por `tests/test_postgres_concurrency.py`. **No
desplegada**: requiere autorización.

Verificado en condiciones de producción: `backend/` de `7798e7a` más sólo ese
cambio, contra una base desechable en `20260930_0078` y con lo que envía el
frontend desplegado (sin clave de idempotencia porque `supports_intervals` es
falso en 0078). Sin el cambio: 500 con el mismo error de Azure. Con el cambio:
201 y el tareo queda registrado. No requiere migraciones.

## Estado por punto

| ID | Estado | Qué se hizo / qué falta |
| --- | --- | --- |
| A01 | hecho (local) | 3 expectativas viejas de menú actualizadas; prueba del límite de imágenes de 7 s a 1,2 s sin subir límites. Suite: 679/679 con 2 workers. `npm test` en CI. Los timeouts restantes se debían a la laptop en batería. |
| A02 | hecho (sin run remoto) | El build de Azure llama a `ci.yml` del mismo commit y sólo publica si pasa; etiqueta `sha-<commit>` + `v1`; digest, commit, revisión de esquema y run en resumen y artefacto. Despliegue manual exige digest. `docs/operations/IMAGE_RELEASES.md`. |
| A03 | hecho | `plant_day()` en catálogo de OT, Producción, Dashboard, Planeamiento, validación de fecha de trabajo y reporte fotográfico; prueba de reloj congelado a ambos lados de la medianoche UTC. |
| A04 | hecho | Requerimientos: bloqueo de fila y versión (`version` = marca de `fecha_actualizacion`, sin migración). Editar sin versión → 428; con versión vieja → 409; completar/borrar con versión. Frontend envía la versión. |
| A05 | hecho | Verificación de origen (`utils/request_origin.py`) en toda mutación: si hay `Origin`/`Referer` debe ser este host o `CSRF_TRUSTED_ORIGINS`; `Origin: null` se rechaza; agente y terminal (sin esas cabeceras) conservan su contrato por token. |
| A06 | hecho (local) | `/health` y `/health/ready` informan `schema` y responden 503 bajo el mínimo soportado (0041). CI: migración desde cero, verificación del esquema migrado y actualización 0078 → cabeza con datos sembrados. |
| A07 | hecho | `utils/disposable_database.py` rechaza destinos remotos, sin «test», iguales a `DATABASE_URL`/`MIGRATIONS_DATABASE_URL` o SQLite fuera del temporal, antes de importar la app y antes de `drop_all`. |
| A09 | hecho | Eventos de auditoría para cuentas (crear, modificar roles/activo/nombre, restablecer contraseña, eliminar) y Requerimientos (crear, editar, estado de detalle, completar, eliminar). Sin contraseñas ni hashes. |
| A10 | hecho (local) | Sin tabla de historial el cambio se rechaza (antes se perdía el evento). Migración 0083: trigger que impide `UPDATE`/`DELETE` en `eventos_auditoria` salvo el `SET NULL` de las FK. `docs/operations/AUDIT_HISTORY.md`. |
| A11 | hecho (local) | Consumidor de la cola de fotos en el proceso web (hook de gunicorn), candado consultivo, reintentos con espera creciente, detención tras 8 fallos, estado en `GET …/photo-inbox/queue`. Migración 0084 (tablas laterales). |
| A12 | hecho (local) | `tests/test_postgres_concurrency.py`: requerimientos, tramos solapados, idempotencia, cierre de OT frente a horas, planeamiento y publicación de fotos, con conexiones simultáneas. Encontró el fallo de producción descrito arriba. |
| A19 | hecho (configuración) | Dependabot en `/backend` y `/frontend`; `pypdf` en pyproject; prueba de coherencia requirements = pyproject = constraints. |

## Deuda de la suite en PostgreSQL

El CI corre la suite en PostgreSQL y llevaba roja desde el 25/09 (migraciones y
pruebas compartían base). Separadas las bases, aparecieron fallos que SQLite
escondía. Corregidos hasta ahora:

- Catálogo `prioridad_niveles` sin sembrar en la base de pruebas (la migración
  0040 sí lo siembra): fallaban dashboard, planeamiento y alta de OT.
- `FOR UPDATE` sobre unión externa (el fallo de producción).
- Fixtures con DDL sólo de SQLite (esquema sin 0027, CHECK de 0024).
- Doble de capacidades que no conocía capacidades nuevas.
- Prueba de asistencia que dependía de la hora del día.
- Prueba de Fin doc no actualizada tras 3f1eee2.
- Prueba de cadena de migraciones atada a la cabeza 0082.
- Alta/edición de OT informaba cualquier violación de integridad como «código
  duplicado».
- **Búsqueda de Requerimientos con texto (`?q=`) fallaba con 500 en
  PostgreSQL**: `SELECT DISTINCT` incluía columnas `json` de la OT unida. Latente
  en producción (sin búsquedas en 30 días de logs). Corregido con una subconsulta
  de ids.
- Fixtures que borraban tablas referenciadas sin `CASCADE`, dobles de
  capacidades viejos, la ruta `/production/local-demo` que Flask no servía al
  recargar y la excepción revisada de 0080 en la regla de tablas congeladas.

Antes de estos arreglos la suite en PostgreSQL daba 1309 aprobadas, 148
fallidas y 49 errores. Los 33 archivos afectados, repetidos con el código
actual: 6 fallos, ya corregidos.

## Medido sin cambiar código

| ID | Resultado |
| --- | --- |
| A13 | Inventario de estado en memoria y requisitos antes de subir procesos o réplicas: `docs/operations/CONCURRENCY.md`. Hoy un proceso: coherente. |
| A14 | Log Analytics, 7 días de producción: las rutas lentas son de Drive (galería de fotos de OT p95 ≈ 7 s, imágenes 2–7 s, reporte fotográfico 3,8 s). Ninguna consulta SQL del catálogo aparece entre las lentas, y la suite ya fija que el número de consultas no crece con los componentes. No se tocó SQL. |
| A15 | La bandeja de fotos aún no está en producción (base en 0078): no hay contención que medir. Se mantiene en P2. |
| A16 | No se refactoriza por oportunidad (regla del repositorio). Se extrae al tocar cada área. |
| A17 | JavaScript de la app: 834 kB (209 kB gzip). Por módulo: OT 21 %, asistencia 20 %, producción 12 %, tareo 8 %, reportes 7 %. Partir por rutas reduciría la carga inicial de casi todos los roles, pero el CSS de cada página pasaría a cargarse después de `approved-design.css` y cambiaría la cascada; con trabajo de estilos sin commit de otra persona, no se implementó. Requiere QA visual. |
| A18 | Alertas propuestas con consultas probadas en el workspace real: `docs/operations/OBSERVABILITY.md`. La de escrituras con error habría avisado del tareo en minutos. No se creó nada en Azure. |

## Lo que falta y por qué

| ID | Falta | Motivo |
| --- | --- | --- |
| A08 | Ejecutar el simulacro de restauración | Crea un servidor con costo en Azure: requiere autorización. Preparado: `verify_restored_database.py` y pasos en `docs/BACKUP_RESTORE.md`. Estado real: respaldo de 7 días, sin redundancia geográfica. |
| A10 | Rol de aplicación sin permiso para deshabilitar el trigger | Cambio de infraestructura en Azure. |
| A21 | Recorridos E2E en navegador | Requiere instalar Playwright y sus navegadores (descarga): decisión pendiente. Hecho: cliente con límite de espera y datos del error; recorridos de API con concurrencia real en PostgreSQL. |
| A22 | Decisiones de producto | No se construye por inferencia: aislamiento por organización (SaaS), zona IANA en lugar de UTC−5 fijo, trabajo sin conexión. Quedan anotadas. |
| — | Retención de logs (30 vs 90 días) y de respaldos (7 días vs 30/12 meses) | Decisión de costo del responsable (`docs/DATA_RETENTION.md`). |

## Verificación final (2 de octubre de 2026)

| Verificación | Resultado |
| --- | --- |
| Backend, SQLite | 1518 aprobadas, 0 fallidas, 7 omitidas (6 son de concurrencia, sólo PostgreSQL) |
| Backend, PostgreSQL desechable (como el CI) | 1525 pruebas, 0 fallidas, 1 omitida (en dos tramos: 1069 + 464, por el límite de 2 h de los procesos en segundo plano) |
| Esquema migrado desde cero y actualización 0078 → 0084 con datos | `ESQUEMA_OK`, 90 tablas, 48 lecturas GET sin 500, datos sembrados intactos |
| Frontend: tipos, build, suite | PASS; 687/687 con 2 workers |
| `npm audit --audit-level=high` | PASS (2 vulnerabilidades moderadas, bajo el umbral del CI) |
| `compileall`, `git diff --check` | PASS |
| Workflows de GitHub | Sintaxis validada; **no ejecutados en GitHub** (no hubo push) |
| Navegador | No se hizo QA visual: no hubo cambios de estilos ni de pantallas salvo el envío de versión en Requerimientos |
