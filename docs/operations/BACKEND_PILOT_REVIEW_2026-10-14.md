# Revisión del backend para el piloto — 14 de octubre de 2026

Estado: correcciones implementadas y comprobadas localmente. La aprobación del
entorno del piloto sigue condicionada a las comprobaciones operativas descritas
al final.

## Alcance y preservación

Rama inicial: `redesign/erp-plant-ui`, HEAD `dbe6622`. Había modificaciones
previas en frontend, backend y documentación, además de hojas e historial de
tareo nuevos. Se preservan y no se incluyen en un commit automático.
`output/backend-pilot-review-2026-10-14/baseline-tracked.patch`,
`baseline-status.txt` y `baseline-hashes.json` registran el estado recibido.

Se revisan Dashboard, órdenes, detalle, seguimiento, espacio de producción,
perfil, soporte y las dependencias operativas y documentales que consumen.
Las preferencias de apariencia del frontend se contrastan para determinar
si requieren persistencia en el servidor.

## Entorno y comprobaciones iniciales

- Python local: 3.12.10. `pip check`: sin incompatibilidades declaradas.
- El entorno local difería de algunos pines. Se instaló y comprobó un entorno
  temporal fijado; `pip check`, compilación y coherencia de manifiestos aprobaron.
- Auditoría final de `constraints.txt`: sin vulnerabilidades conocidas en la consulta.
  Es una consulta puntual, no una garantía de seguridad futura.
- PostgreSQL 18: clúster propio y temporal, enlazado únicamente a
  `127.0.0.1:55441`, con bases de pruebas independientes. No utiliza el servicio
  PostgreSQL existente ni las conexiones de aplicación de `.env`.
- Concurrencia inicial: 8 pruebas existentes aprobadas en PostgreSQL (38,87 s).
- Cadena Alembic desde una base vacía: aplicada primero hasta `20261009_0093`
  y después hasta `20261014_0094`. Verificador inicial: 100 tablas y 51 lecturas;
  revisión final: 101 tablas.
- Suite completa inicial: 1.659 aprobadas, siete fallos de preparación del
  laboratorio y 13 omitidas. Los siete casos fallidos aprobaron al corregir
  únicamente el laboratorio y repetirlos contra el código inicial sin cambios.

No se han alterado datos reales, ejecutado migraciones en el piloto ni desplegado.

## Evidencia

Los registros de ejecución quedan en `output/backend-pilot-review-2026-10-14/`.
Este informe enlaza los registros pertinentes por su nombre. Las ejecuciones
intermedias fallidas e interrumpidas se conservan como evidencia y no se suman
como resultados aprobados.

- [Resumen verificable de resultados](../../output/backend-pilot-review-2026-10-14/validation-summary.json).
- Cambios exclusivos de esta revisión: `output/backend-pilot-review-2026-10-14/review-only.patch` (evidencia local, no versionada; el código final sí se incluye en la entrega).
- [Preservación del estado inicial](../../output/backend-pilot-review-2026-10-14/preservation-final.json).
- [Verificación final de 107 casos](../../output/backend-pilot-review-2026-10-14/verification-final.txt).
- [Migración 0094 preparada](../../backend/migrations/versions/20261014_0094_revocable_auth_sessions.py).

## Defectos y correcciones

| Prioridad | Defecto e impacto | Corrección |
|---|---|---|
| P1 | Una cookie copiada seguía autorizando después de logout; cambiar/restablecer contraseña mantenía otras sesiones. | Vinculación revocable por cookie, nonce aleatorio, digest en base y huella de la credencial verificada. Logout confirma la revocación antes de responder éxito. |
| P1 | Una contraseña restablecida entre verificación, commit y emisión de cookie podía terminar vinculada a una sesión que no verificó esa contraseña. | Se conserva la huella exacta verificada/generada antes del commit; se relee la cuenta antes de establecer la vinculación. Las sesiones posteriores al restablecimiento no resucitan. |
| P1 | Una sesión no establecida podía dejar `LOGIN_SUCCESS` y actualizar el último acceso. | El evento y la nueva vinculación se guardan en una sola transacción; un fallo revierte ambos. Los intentos fallidos mantienen sus contadores. |
| P1 | Solicitudes simultáneas con la misma clave de soporte terminaban en 500; una clave reutilizada con otro texto devolvía un éxito que ocultaba la segunda consulta. | Serialización breve por autor, validación de claves y rechazo de reutilización para otro reporte. Se conserva una sola notificación. |
| P1 | Un lote de estructuras repetido mientras esperaba el bloqueo devolvía `NOTHING_TO_RECORD` en lugar del resultado ya guardado. | Consulta de la constancia de reintento después del bloqueo de OT. |
| P1 | Dos finalizaciones del recorrido sin asignación chocaban en su clave primaria. | Serialización por usuario y lectura actualizada del estado. |
| P1 | Una violación de FK al emitir notificaciones podía confundirse con duplicado y producir éxito parcial. | Sólo se recupera una notificación realmente existente; los demás fallos se propagan y revierten la operación de negocio. |
| P1 | Texto de requerimientos que empezaba por `=` se exportaba como fórmula ejecutable por Excel. | Los campos aportados por usuarios se escriben como celdas de texto, conservando el contenido y la plantilla. |
| P1 | La protección XML de Excel se instalaba indirectamente con las herramientas de desarrollo y podía faltar en producción. | `defusedxml==0.7.1` pasa a ser dependencia directa fijada; sus rechazos se informan como Excel inválido. Prueba con entidad XML en workbook. |
| P2 | El sondeo de notificaciones renovaba la sesión de una pestaña inactiva. | El sondeo conserva el vencimiento, como presencia. Las consultas de trabajo mantienen la renovación establecida. |
| P2 | Perfiles con nombre/usuario demasiado largo, datos que no eran texto, roles inválidos y `activo="false"` generaban datos inesperados o fallos internos. | Validación por tipo y límites del esquema; política de contraseña única; duplicados de cuenta se traducen a 409, incluidos choques concurrentes. |
| P2 | JSON escalar o mal formado hacía fallar código que esperaba un objeto. Solicitudes de cuenta podían consumir el presupuesto grande reservado para reportes. | Objeto JSON válido, 400/413 JSON, presupuesto de 16 KiB para cuentas y autorización antes de decodificar reportes anónimos. |
| P2 | Un bloqueo de OT podía conservar valores viejos ya cargados por el ORM. Una versión `1.9` se convertía a `1`. | Lectura actualizada bajo bloqueo y versión entera estricta, conservando cadenas enteras del contrato heredado. |
| P2 | Cantidades fraccionarias se truncaban; kg planificados podían exceder `NUMERIC(14,4)`; pesos extremos causaban excepción al cuantizar. | Cantidades enteras finitas, validación de rango antes/después del redondeo y validación de peso antes de cuantización. |
| P2 | Estado de cambio obligatorio asociado a nombres anteriores obligaba a cambiar la contraseña varias veces. | El cambio válido limpia todos los estados pendientes de esa cuenta, bajo bloqueo de usuario. |
| P2 | Campos de moneda/tipo de costo que no eran texto causaban error interno; la fecha histórica dependía del día UTC del servidor. | Tipos de enum explícitos y día de planta para el límite de fechas históricas. |
| P2 | `.env.local` podía reemplazar variables de producción/staging; los argumentos de configuración de pool ignoraban el entorno suministrado. | Prioridad de configuración por entorno corregida y parámetros tomados de la fuente explícita. |
| P2 | Un navegador podía enviar una mutación desde un sitio hermano sin Origin/Referer y eludir la comprobación de origen. | Se rechaza Sec-Fetch-Site same-site/cross-site cuando faltan ambos encabezados; los orígenes confiables explícitos conservan su contrato. |
| P2 | Excepciones SQL podían escribir valores de formularios y hashes en el log. | Parámetros SQL ocultos y diagnóstico con pila, clase, SQLSTATE, restricción y referencia de solicitud, sin la fila fallida. |
| P2 | `psycopg2-binary` seguía en 2.9.9, anterior a correcciones de parsing y bibliotecas nativas recientes. | Actualización puntual a 2.9.13 en los tres manifiestos. Wheel Windows comprobado: libpq compilada/cargada 18.4. |

Los primeros 22 casos nuevos, ejecutados sobre PostgreSQL antes de corregir,
produjeron **19 fallos y 3 aprobados**. No se eliminó esa evidencia: queda en
`new-regressions-before.txt`. Las pruebas añadidas después amplían límites,
vencimiento, carreras, fallos parciales y parsing de Excel.

## Archivos afectados por esta revisión

La comparación es contra el estado recibido, no contra HEAD: **27 archivos
existentes modificados y seis archivos nuevos**. Los otros 653 archivos de
fuente capturados conservan su hash; ninguno desapareció. El código de frontend
y la documentación previa conservan exactamente el estado recibido.
`preservation-final.json` contiene los nombres y `review-only.patch` permite
revisar exclusivamente estos cambios, aunque Git también muestre trabajo previo.

| Propósito | Archivos existentes modificados, relativos a `backend/` |
|---|---|
| Sesiones, cuentas, permisos y contratos HTTP | `app.py`, `controllers/api_v1_controller.py`, `controllers/notifications_controller.py`, `models/auth_security.py`, `models/usuario.py`, `services/auth_security_service.py`, `utils/request_origin.py` |
| Transacciones, bloqueos y reintentos | `services/notification_service.py`, `services/onboarding_service.py`, `services/structure_progress_service.py`, `services/support_service.py`, `services/work_order_service.py` |
| Cantidades, fechas y documentos | `controllers/produccion_controller.py`, `services/manual_ot_route_service.py`, `services/planning_service.py`, `services/requirement_export_service.py`, `services/labor_history.py`, `services/labor_history_excel.py` |
| Configuración, diagnóstico y dependencias | `utils/database_settings.py`, `utils/logging_config.py`, `utils/schema_capabilities.py`, `requirements.txt`, `constraints.txt`, `pyproject.toml` |
| Verificación | `tests/conftest.py`, `tests/test_health_schema.py`, `tests/test_labor_history.py` |

Nuevos: `backend/services/auth_sessions.py`,
`backend/migrations/versions/20261014_0094_revocable_auth_sessions.py`,
`backend/scripts/check_pilot_readiness.py`,
`backend/tests/test_pilot_backend_regressions.py`,
`backend/tests/test_pilot_postgres_regressions.py` y este informe. Los archivos
de historial y sus migraciones 0092/0093 ya estaban presentes: sólo se corrigieron
los tres archivos de historial enumerados, preservando el resto.

Se conservaron los servicios compartidos que calculan avance, estados,
permisos y fechas de planta. Las correcciones se hicieron en sus límites de
entrada y escritura, sin una arquitectura nueva ni duplicar reglas en las
rutas. Los campos válidos usados por React siguen disponibles; se mantuvo el
409 de los controladores documentales delegados cuando su contrato lo exige.

## Esquema y compatibilidad

La migración nueva `20261014_0094_revocable_auth_sessions.py` añade únicamente
`auth_sessions` y su índice de usuario, con FK `ON DELETE CASCADE`. No modifica
`usuarios`, `catalogo_ot`, cantidades ni historia operativa. La revisión mínima
de esta versión pasa a `20261014_0094`: la sonda de listo rechaza un esquema
anterior para evitar fallos de autenticación después de recibir tráfico.

La activación invalida cookies antiguas sin vinculación: los usuarios deben
iniciar sesión de nuevo. Flask-Login, las cookies firmadas HttpOnly y su
vencimiento/renovación se mantienen. No se incorporó JWT.

Se generó sin conexión un SQL de revisión del paso 0093→0094:
`output/backend-pilot-review-2026-10-14/migration-0094-review.sql`. Es evidencia
del cambio preparado; no sustituye el procedimiento Alembic ni cubre otras
migraciones pendientes que tenga el destino.

La comparación de las **101 tablas** migradas no encontró FK ni claves únicas
faltantes. Los dos índices inicialmente señalados están presentes con
expresiones/columnas distintas a la comparación literal del inspector. Las
19 diferencias de tipos son JSON/JSONB y timestamps con/sin zona; se revisaron
los adaptadores UTC y se ejercen lecturas contra PostgreSQL. `bitacora_ot` permite
NULL histórico en tipo/fecha aunque el modelo usa valores por defecto para
nuevos registros: no se rellenaron fechas ni autores históricos.

La cadena se probó desde vacío y desde `20260930_0078` con datos sintéticos:
OT, PL, componente, avance, tareo, requerimiento, usuario y auditoría. El
verificador confirmó su preservación, sus relaciones, cabeza `0094`, 101 tablas
y **51 lecturas API**. Registro: `upgrade-historical-retry.txt`.

`scripts/check_pilot_readiness.py` requiere una URL explícita en
`PILOT_READINESS_DATABASE_URL`. PostgreSQL impone conexiones de solo lectura;
el script no carga `.env`, no repara, no migra y sólo devuelve conteos. Se probó
en el laboratorio con revisión correcta, cero invariantes incumplidos y
`transaction_read_only=on`.

## Cobertura revisada

| Recorrido/dependencia | Evidencia y límite |
|---|---|
| Dashboard, listado y detalle de OT | Contratos, filtros, periodos, nulos, fechas de planta, versiones y cálculo de avance compartido; recorrido HTTP sobre esquema Alembic. |
| Producción, planificación, alcance y lotes | Transiciones explícitas, sesiones, precedencia, atribuciones, anulaciones y rollback; pruebas de concurrencia reales. Se conservan las reglas válidas existentes. |
| Almacén y requerimientos | Estados, versiones, cantidades, permisos, preservación de relaciones e historial; exportación de Excel segura. |
| Tareo, asistencia y costos | Intervalos, límites, solapamientos, reparto, preservación de tarifas históricas, permisos de costo y fuentes documentales. |
| Perfil y sesiones | Tipos/límites, cuentas inexistentes/inactivas, credenciales inválidas, revocación, vencimiento, cambios/reset y carreras. |
| Soporte, notificaciones y bienvenida | Autoría, gestión por permiso, límites, constancias de reintento, concurrencia y fallo parcial de destinatarios. |
| Documentos y fotografías | Pruebas existentes de autorización, tamaños, tipos, rutas, pertenencia a OT, copias/movimientos y fallos de almacenamiento. Drive real sigue requiriendo comprobación separada. |
| Apariencia | Tema y disposición de menú residen en `localStorage` del navegador. Las suscripciones de notificaciones sí tienen persistencia de backend y se incluyen. |
| Rendimiento | Se conservan las optimizaciones existentes y sus pruebas de número de consultas/N+1, alcance de páginas, medios y caché. No se usó duración de pytest como medida de capacidad del piloto. |

## Validación y límites de la ejecución

La base inicial se ejecutó en una copia del código recibido. La primera copia
omitió `frontend/dist` y suprimió logs INFO: eso causó siete fallos de entorno
en assets/SPA/logs. Se repitieron contra el mismo código inicial, restaurando el
build y los logs: 81 pruebas aprobadas y una prueba adicional del guard de
contraseña obligatoria aprobada. Se distinguen de los 19 defectos nuevos
reproducidos. Evidencia: `baseline-harness-retry.txt` y `baseline-legacy-retry.txt`.

Se instaló un entorno Python temporal con los pines del repositorio. La primera
instalación encontró un fallo nativo del almacén de certificados de Windows;
se completó usando el modo de certificados heredado de pip, sin desactivar la
verificación TLS. El driver nuevo se instaló aparte para no reemplazar DLL
cargadas por ejecuciones en curso. No se cambió el entorno `.venv` del usuario.

El clúster propio usa PostgreSQL 18.3 y no es el servicio PostgreSQL instalado
de uso habitual. La primera migración y los primeros casos corrieron con sus
valores de durabilidad por defecto. Para la suite extensa se desactivaron
fsync/synchronous_commit/full_page_writes **sólo en ese clúster temporal**:
las pruebas verifican transacciones lógicas, restricciones y bloqueos, y no
prueban recuperación después de apagado o pérdida de energía.
Al cerrar se verificaron el directorio y el puerto del clúster propio y se
detuvo únicamente ese servidor: `private-postgres-stopped.txt`, salida 0.

| Comprobación | Resultado y registro |
|---|---|
| Suite completa de backend en PostgreSQL, seis bases independientes y 135 archivos | **1.719 aprobadas, tres fallidas y una omitida**, 1.723 casos. Los tres fallos quedaron corregidos y sus archivos aprobaron en las repeticiones finales descritas debajo. `candidate-postgres-*.txt`, `candidate-postgres-summary.json`, `validation-summary.json`. La omitida requiere una restauración V4 real aislada. |
| Revisión final de archivos afectados después de los últimos ajustes | **107 aprobadas**, `verification-final.txt`: autenticación, regresiones, concurrencia, contratos JSON, sincronización documental, API, readiness y manifiestos. |
| Historial y migración documental en PostgreSQL | **10 aprobadas**, `history-postgres-final.txt`; la comprobación de rechazo de downgrade con datos también pasó en SQLite, `history-sqlite-final.txt`. |
| Upgrade real desde 0078 con datos sintéticos hasta 0094 | Aprobado: preservación de datos y relaciones, 101 tablas y 51 lecturas API. `upgrade-historical-retry.txt`. |
| Recorrido HTTP con APP_ENV=production y esquema Alembic | Aprobado: dos sesiones reales, OT nueva/editada/duplicada, Dashboard, listado/detalle, espacio de producción, perfil, soporte repetido, origen rechazado, contraseña y logout. `migrated-journey-final.txt`. |
| Inspección de esquema y comprobador de solo lectura | Aprobados en la base sintética: sin elementos estructurales faltantes, seis conteos de defectos en cero, conexión read-only. `schema-comparison-final.txt`, `schema-structure-review.json`, `preflight-final.txt`. |
| Frontend completo | **848 aprobadas y cinco fallidas** en 91 archivos/853 casos. Los cinco casos no volvieron a fallar al repetir sus cuatro archivos en serie con mayor presupuesto de tiempo: **75 aprobadas**, `frontend-retry.txt`. No se presenta esto como una segunda ejecución completa limpia ni como un diagnóstico definitivo de su causa. |
| Compilación de frontend y TypeScript | Aprobadas, `frontend-typecheck.txt`, `frontend-build.txt`. El build avisa del tamaño de un chunk Excel existente; no se cambió el frontend. |
| Dependencias y fuentes Python | Auditoría sin vulnerabilidades conocidas, todos los pines del entorno coinciden, `pip check`, `compileall`, validación de manifiestos y `git diff --check` aprobados. `dependency-audit-candidate.*`, `runtime-pins-final.json`, `pip-check-final.txt`, `compile-final.txt`, `diff-check-final.txt`. |

La suite completa detectó dos regresiones introducidas por la validación JSON
general: acciones Drive conservan 409 para cuerpos que no son objetos. Se
limitó el guard general al controlador principal y los casos aprobaron en la
revisión final. Un tercer fallo provenía del literal binario `X'00'` del test de
historial: en PostgreSQL representa bits, no bytea. Se reemplazó únicamente la
preparación del test por una inserción tipada y se comprobó en ambos motores.

La suite empezó antes de los últimos ajustes. Por eso el cierre vuelve a
importar y probar los archivos afectados en procesos nuevos. Los resultados de
esas repeticiones se informan por separado y no se suman para inflar el total.
Las ejecuciones `final-postgres-*` fueron interrumpidas y reemplazadas por
`candidate-postgres-*`; no son una validación aprobada.

La conexión configurada en `.env` no respondió al intento de comprobación
de solo lectura: `configured-preflight-dotenv.json` registra OperationalError.
No se validó su revisión ni sus datos. Tampoco se dispone de una restauración
V4 real aislada: su prueba se omite. El upgrade sintético desde 0078 no sustituye
la comprobación de esos datos históricos. Docker no tenía un daemon disponible;
la imagen Linux/Gunicorn, Drive real y la carga representativa quedan pendientes.

## Acciones para el entorno del piloto

1. Crear y verificar un respaldo/restauración aislada de sus datos. Ejecutar
   el comprobador de solo lectura e investigar cualquier contador o advertencia.
2. Revisar las migraciones pendientes, incluida `0094`, y aplicar la cadena
   con aprobación del propietario antes de activar esta versión. No usar
   `create_all`, sellado de revisión ni reparación automática en producción.
3. Construir la imagen con los pines nuevos y comprobar Linux/Gunicorn,
   readiness, cierre/renovación de sesiones y consumidor de fotografías.
4. Verificar en Drive real las credenciales, permisos, ubicación y modalidad de
   publicación/copia/movimiento. Las dobles de almacenamiento no aprueban esa
   integración externa.
5. Confirmar TLS/proxy/cookies y mantenimiento de PostgreSQL/base image según
   los avisos vigentes. Se verificó la biblioteca cliente del wheel Windows;
   eso no certifica el motor gestionado ni las bibliotecas del contenedor Linux.
6. Ejercitar los recorridos con los roles reales del piloto y una carga
   representativa, incluyendo una operación fallida y un reintento.

Para el comprobador, suministrar una conexión PostgreSQL explícita mediante
`PILOT_READINESS_DATABASE_URL` y ejecutar `python scripts/check_pilot_readiness.py`
desde `backend/`. Devuelve 0 si los checks incluidos pasan, 1 si detecta un
problema o falla la conexión, y 2 si falta una configuración válida. Los avisos
se investigan aunque el código sea 0. No introducir credenciales en commits ni
en el informe.

Después de revisar y aprobar la conexión de migraciones del entorno destino,
el procedimiento de activación es: respaldo verificado, upgrade Alembic hasta
`20261014_0094`, inicio de los workers con la nueva imagen, readiness y los
recorridos anteriores. La versión nueva exige esa revisión y un nuevo login.
La configuración de producción debe excluir overrides de `.env.local`, mantener
reparación automática desactivada y usar almacenamiento compartido para límites
de solicitudes cuando haya varios workers. El recorrido local usó límites en
memoria y no valida su coordinación entre workers.

No se desplegó ni se ejecutaron migraciones o escrituras sobre datos reales.
Los datos sintéticos están únicamente en bases locales de comprobación.

## Conclusión de preparación

Los defectos reproducidos de esta revisión están corregidos y cuentan con
regresiones útiles, incluidas restricciones, bloqueos y rollback en PostgreSQL
real. El backend queda preparado para la validación de integración del piloto.
**No queda certificado para activar el piloto todavía**: faltan una conexión
operativa y una restauración de sus datos, la migración aprobada, la imagen Linux,
el almacenamiento real, la configuración de entrada y los recorridos con carga
y roles representativos. Esas condiciones tienen comprobaciones concretas arriba;
no se sustituyen por el resultado de pytest.

## Fuentes técnicas contrastadas

- [SQLAlchemy: actualización de objetos existentes bajo bloqueo](https://docs.sqlalchemy.org/en/20/orm/queryguide/api.html#populate-existing).
- [Flask: seguridad y cookies de sesión](https://flask.palletsprojects.com/en/stable/web-security/).
- [Psycopg: notas de mantenimiento 2.9.13](https://www.psycopg.org/docs/news.html).
- [PostgreSQL: avisos de seguridad por biblioteca y versión](https://www.postgresql.org/support/security/).
- [openpyxl: protección XML recomendada](https://openpyxl.readthedocs.io/en/stable/index.html).
- [pip-audit: alcance de la consulta de vulnerabilidades](https://github.com/pypa/pip-audit).
