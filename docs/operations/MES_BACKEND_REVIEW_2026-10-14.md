# Backend del MES general — 14 de octubre de 2026

Estado: ampliación del MES operativo actual implementada y comprobada localmente.
La certificación de la instalación y la capacidad real requieren las condiciones
de integración del final.

## Alcance vigente confirmado

Esta revisión continúa las correcciones de autenticación, integridad,
concurrencia y documentos del [informe anterior](BACKEND_PILOT_REVIEW_2026-10-14.md).
Su base de comprobación incluía la suite completa del backend, con módulos
operativos y dependencias, no sólo las pantallas del piloto.

El propietario precisó el alcance en esta conversación:

- Calidad, planeamiento y almacén se conservan como base para el futuro. No se
  desarrolla su gobierno completo ni se los vuelve un requisito de producción,
  despacho o cierre actuales.
- Despacho manual por Producción Oficina o administrador del sistema. Con PL,
  fabricación completa; sin seguimiento/PL, se admite conservar la fecha sin
  inventar avances.
- Se prepara el backend general existente para crecer, conservando sus módulos,
  contratos y datos. No se convierte el MES en un ERP ni se construyen dominios
  futuros a partir de permisos reservados.

La rama sigue siendo `redesign/erp-plant-ui`. El estado recibido para esta
ampliación queda en `output/mes-backend-review-2026-10-14/baseline-*`. Se preservan
las correcciones previas y los cambios ajenos. No se ejecuta despliegue ni
migración sobre datos reales.

## Cambios implementados

| Prioridad | Problema | Resultado |
|---|---|---|
| P1 | No existía un acto manual para conservar el día de despacho de una OT sin seguimiento. | Satélite `ot_despacho`, comando HTTP, permiso `ot.dispatch`, auditoría atómica y publicación en las fechas existentes del listado/detalle. |
| P1 | El despacho necesitaba una regla concreta de fabricación y responsables. | Todos los componentes de los PL activos al 100%, sin redondeos ni omitir componentes sin peso. Sin PL, declaración histórica explícita. Oficina/sysadmin; sin gate de módulos futuros. |
| P1 | Los endpoints heredados del Dashboard sólo exigían login y permitían saltarse `dashboard.view`. | Mismo permiso de módulo que la API actual; pruebas de acceso directo con Producción Planta. |
| P1 | Aumentar procesos/réplicas multiplicaba los límites guardados en memoria. | Detección de topología, readiness 503 si falta Redis compartido o falla su comprobación. Credenciales de Redis se guardan como secreto en la plantilla. |
| P2 | Otra réplica podía seguir sirviendo cifras/galerías que una escritura ya invalidó en un proceso distinto. | En modo escalado se omiten snapshots operativos locales de Dashboard, analítica, listados/conteos Drive y alertas. Se conservan cachés de bytes inmutables. |
| P2 | El cálculo de rutas cargaba vínculos de componentes de otras OT, aun al pedir una página. | Lectura agrupada sólo de componentes cargados para la consulta; caché por petición e incremento por lote nuevo, sin escanear todo el catálogo. |
| P2 | Consultas o bloqueos sin límite retenían conexiones e hilos. | Límites PostgreSQL configurables para sentencia, espera de bloqueo y transacción inactiva. |
| P2 | El límite de transacción inactiva podía cortar la conexión que mantiene el bloqueo de la cola durante un lote largo. | Excepción local sólo en esa conexión de coordinación; el pool de negocio conserva su timeout y se comprueban exclusión y devolución de conexión. |
| P2 | Se podía exceder el total de conexiones al multiplicar pools. | Presupuesto obligatorio en modo escalado y comprobación de workers × réplicas máximas × tamaño máximo del pool. |
| P2 | Dos comandos de requerimientos intentaban leer campos de JSON escalar y devolvían fallo interno. | Rechazo 400 antes de escribir; pruebas de listas, texto, booleanos y números. |

El [contrato de despacho](../api/ORDER_DISPATCH.md) detalla reglas, permisos,
reintentos, fechas y errores. No altera el significado del avance, tareo,
asistencia, costos ni los cierres existentes.

## Operación y escalabilidad

Se mantiene Flask, servicios por dominio, PostgreSQL y una OT como raíz
operativa. Las escrituras usan transacciones, versiones y bloqueos; los procesos
comparten datos y sesiones revocables en PostgreSQL. No se añadieron
microservicios ni una cola nueva para sustituir la cola durable existente.

| Variable | Efecto |
|---|---|
| `WEB_CONCURRENCY` | Procesos Gunicorn por réplica; entero positivo. |
| `APP_MAX_REPLICAS` | Techo de autoscaling real del despliegue, no sólo réplicas actuales; entero positivo. La plantilla Bicep lo propaga. |
| `APP_RUNTIME_MODE` | `auto` por defecto; `scaled` fuerza las protecciones; `single` entra en conflicto con una topología múltiple. |
| `RATELIMIT_STORAGE_URI` | Redis compartido para varios procesos/réplicas; timeout de conexión y operación 2 s. No se imprime el URI. |
| `DB_CONNECTION_BUDGET` | Conexiones disponibles para los pools de la aplicación después de reservar las de otras herramientas; obligatorio en modo escalado. |
| `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | Máximo por proceso. El presupuesto considera ambos y el techo de réplicas. |
| `DB_STATEMENT_TIMEOUT_MS` | 30.000 por defecto. 0 desactiva deliberadamente el límite. |
| `DB_LOCK_TIMEOUT_MS` | 10.000 por defecto. |
| `DB_IDLE_TRANSACTION_TIMEOUT_MS` | 60.000 por defecto. |

Ejemplo de dimensionamiento, no capacidad medida: 2 procesos × 3 réplicas ×
(5 conexiones + 5 overflow) = 60 conexiones máximas. Si el presupuesto es 40,
readiness rechaza la configuración. El operador declara el techo real: la app
no puede descubrir por sí misma una política de escalado no comunicada.

En modo escalado se prioriza coherencia de datos sobre snapshots por proceso:
se recalcula al consultar. Esto evita cifras viejas sin introducir una caché
distribuida nueva, pero su capacidad y costo deben medirse con carga real antes
de aumentar réplicas. No se utiliza duración de pytest como capacidad de planta.

Liveness continúa sin consultar la base. Readiness separa errores de topología,
almacenamiento compartido y esquema. La plantilla de Azure queda preparada y
no se despliega. El consumidor de fotos conserva la exclusión PostgreSQL ya
existente; no se activó un servicio externo.

## Archivos y preservación

La ampliación cambia 19 archivos existentes del backend/documentación y añade
10 archivos de fuente/documentación, más la plantilla `infra/azure/main.bicep`.
No desapareció ningún archivo inicial; el frontend conserva su estado recibido.
Los 19 archivos previos usados para el diff se reconstruyeron y verificaron
contra sus SHA256 capturados. El diff exclusivo es
[`mes-review-only.patch`](../../output/mes-backend-review-2026-10-14/mes-review-only.patch),
y el inventario exacto es
[`preservation-final.json`](../../output/mes-backend-review-2026-10-14/preservation-final.json).
No se hicieron commits ni se incluyó trabajo ajeno en una publicación.

| Responsabilidad | Archivos principales, relativos a `backend/` salvo indicación |
|---|---|
| Despacho | `models/order_dispatch.py`, `services/order_dispatch_service.py`, `controllers/order_dispatch_controller.py`, `migrations/versions/20261014_0095_manual_order_dispatch.py` |
| Integración y autorización | `controllers/api_v1_controller.py`, `read_models/order_read_model.py`, `utils/rbac_catalog.py`, `services/audit_trail.py`, `utils/schema_capabilities.py` |
| Topología y conexiones | `utils/runtime_settings.py`, `utils/database_settings.py`, `app.py`, `infra/azure/main.bicep` |
| Cálculos y snapshots | `services/production_progress.py`, `controllers/mes_controller.py`, `controllers/reporte_fotografico_controller.py`, `services/notification_alerts.py` |
| Cola y requerimientos | `services/photo_queue.py`, `controllers/requirements_controller.py` |
| Comprobación y compatibilidad | `scripts/check_mes_readiness.py`, `scripts/check_pilot_readiness.py`, `tests/test_order_dispatch.py`, `tests/test_mes_scaling.py`, `tests/test_database_settings.py`, `tests/test_mes_modules.py` |
| Decisiones y operación | Este informe, `docs/api/ORDER_DISPATCH.md`, `docs/product/PRODUCT_OWNER_DECISIONS_V3.md`, `docs/product/MES_CAPABILITY_MAP.md`, `docs/operations/CONCURRENCY.md` |

## Esquema y comprobaciones

La nueva cabeza y mínimo de ejecución es `20261014_0095`. Añade únicamente la
declaración de despacho y su permiso, sin backfill. Los datos originales no se
reescriben. El comando de despacho no inventa sesiones ni cantidades y no marca
automáticamente producción terminada, cierre, inventario o embarques parciales.

Comprobador general: `backend/scripts/check_mes_readiness.py`, con conexión
explícita `MES_READINESS_DATABASE_URL`, impuesta como solo lectura en PostgreSQL.
El nombre anterior `check_pilot_readiness.py` y su variable siguen funcionando
como entrada compatible. También comprueba que las declaraciones manuales
tengan su evento de auditoría.

Los registros están en `output/mes-backend-review-2026-10-14/`. Las ejecuciones
se reportan por separado, porque algunas repiten pruebas; no se suman para
atribuirles una cantidad de casos únicos que no corresponde.

| Comprobación | Resultado | Registro |
|---|---|---|
| Cierre A: despacho, versiones, roles, fechas, concurrencia, configuración, límites y esquema | **73 aprobadas** | `mes-final_a.txt` |
| Cierre B: avance canónico, lectura por página/OT, Dashboard, permisos, contratos y requerimientos | **147 aprobadas**, una advertencia de SQLAlchemy en un fixture preexistente de roles | `mes-final_b.txt` |
| Núcleo existente: lifecycle, fechas reales, historial, Dashboard, rendimiento, usuarios, Drive, cola y regresiones previas | **185 aprobadas** | `mes-related.txt` |
| Escalado y consumidor de fotografías tras el ajuste de timeout | **35 aprobadas** | `mes-queue-final.txt` |
| Casos finales: devolución de conexión fallida y rechazo de downgrade con fechas existentes | **2 aprobadas** | `mes-tail-final.txt` |
| Despacho en SQLite durante depuración | **21 aprobadas**, dos omitidas porque necesitan bloqueos PostgreSQL; ambas se ejecutaron después en PostgreSQL | `mes-dispatch-debug.txt` |
| Cadena Alembic desde vacío | Aprobada hasta 0095, **102 tablas y 51 lecturas API** | `mes-migrations-empty.txt`, `mes-migrated-schema.txt` |
| Upgrade de la base sintética que venía de 0078 y estaba en 0094 | Aprobado hasta 0095: **115 filas en 99 tablas preservadas por hash**, más 102 tablas y 51 lecturas | `mes-upgrade-before.txt`, `mes-upgrade-existing.txt`, `mes-upgrade-after.txt`, `mes-upgraded-schema.txt` |
| Dos procesos Python independientes con configuración de producción | Login/cookies, escritura en un proceso y visibilidad en otro, despacho sin PL, conflicto de versión y logout aprobados | `two-process-integration-final.txt`, `two-worker-*.txt` |
| Preflight general de solo lectura y entrada anterior compatible | Aprobados: cabeza/mínimo 0095, sin tablas/columnas faltantes, siete conteos de defectos en cero | `mes-read-only-preflight.txt`, `mes-preflight-compatible-entry.txt` |
| Compilación Python, dependencias instaladas y diff | Aprobados | `mes-compile.txt`, `mes-pip-check.txt`, `mes-diff-check.txt` |
| SQL de revisión generado sin aplicar al destino | Aprobado | `migration-0095-review.sql`, `migration-sql-generation.txt` |
| Compilación de plantilla Bicep | **No verificada**: faltaba Bicep CLI y no se completó la descarga local. Se detuvo el intento y se retiró su archivo vacío. No se llamó a despliegue de Azure. | `bicep-validation.txt` |

Resumen legible por herramientas:
[`validation-summary.json`](../../output/mes-backend-review-2026-10-14/validation-summary.json).
La preparación inicial de los tests nuevos produjo 20 errores por un fixture
de ruta incompleto; se corrigió el fixture y se ejecutaron los grupos finales
anteriores. `mes-focused.txt` conserva ese resultado inicial, sin presentarlo
como una ejecución aprobada.

La suite completa de todos los archivos se ejecutó en la revisión anterior;
esta ampliación repite los archivos afectados y sus dependencias. No se afirma
haber vuelto a ejecutar la suite completa contra este estado final.

El laboratorio es PostgreSQL 18.3, sólo en `127.0.0.1:55441`, con bases
sintéticas independientes. Mantiene la configuración de pruebas lógicas de la
revisión anterior (`fsync`, `synchronous_commit`, `full_page_writes` desactivados
únicamente allí). Esto acredita bloqueos, restricciones y rollback, no
recuperación ante pérdida de energía.
Al terminar se comprobaron directorio y puerto y se detuvo únicamente ese
clúster: `private-postgres-stopped.txt`, salida 0.

La prueba de dos procesos usa clientes Flask en procesos separados, no un
servidor Gunicorn Linux ni una prueba de capacidad. Usa límites en memoria de
forma deliberadamente inválida para verificar que readiness los rechace. No
certifica Redis compartido. La coherencia de cachés y transacciones se ejercita
con escrituras reales sobre PostgreSQL sintético.

## Límites y activación

No se llama «MES completo» a un módulo futuro porque tenga un permiso o una
tabla base. El alcance operativo confirmado es OT, alcance/PL/rutas, ejecución,
incidencias, seguimiento, fechas de despacho, documentos/fotos, requerimientos,
tareo/asistencia, usuarios, auditoría, soporte y avisos. Calidad, planeamiento
y almacén quedan desacoplados según la instrucción del propietario.

La migración real necesita un respaldo/restauración probado y aprobación.
También falta verificar la conexión del entorno real, Drive, imagen Linux/Gunicorn,
Redis compartido, proxy/TLS y una carga representativa. La conexión configurada
falló durante la comprobación anterior; no se dispone de una restauración V4 real
aislada. Las bases usadas aquí contienen sólo datos sintéticos.

El trabajo de frontend conserva su autonomía: los consumidores existentes ya
pueden mostrar el día manual, pero el formulario nuevo debe consumir el comando
documentado. No se modificó la interfaz en esta ampliación del backend.

Para activar la versión: respaldo y restauración aislada verificados, preflight
contra esa copia, revisión/aprobación de las migraciones pendientes hasta 0095,
imagen construida con los pines existentes y comprobación de recorridos con
roles reales. Para escalar, además: Redis compartido comprobado,
`APP_MAX_REPLICAS` y `WEB_CONCURRENCY` iguales a la política real,
`DB_CONNECTION_BUDGET` suficiente y medición de carga. No se modificaron recursos
Azure, la base de aplicación ni `.venv`.

## Conclusión

El backend del MES operativo confirmado incorpora despacho manual, conserva
las capacidades existentes y tiene controles explícitos para crecer a varios
procesos/réplicas sin multiplicar silenciosamente límites ni servir snapshots
locales obsoletos. Calidad, planeamiento y almacén permanecen como bases futuras
según la aclaración del propietario. La validación local está completada;
la instalación y su capacidad se aprueban después de las comprobaciones reales
enumeradas, no por pasar tests.
