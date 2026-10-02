# Auditoría superficial de sostenibilidad de TSM Core

Revisión iniciada el 1 y concluida el 2 de octubre de 2026, hora de Lima. Checkout local en `redesign/erp-plant-ui`, con HEAD `3f1eee2` y cambios locales preexistentes.

## Resultado

TSM Core tiene una base funcional considerable y controles de integridad útiles. La prioridad es hacer más confiable su evolución: verificar cada entrega, preservar el historial, recuperar datos y sostener el funcionamiento bajo concurrencia. Ampliar módulos antes de cerrar estas brechas aumentaría el costo de mantenerlo.

Aquí, sostenibilidad significa costo de operación y mantenimiento; durabilidad significa conservar y recuperar información; escalabilidad significa soportar más datos y usuarios; trazabilidad significa explicar cada cambio y cada versión desplegada. No se midieron consumo energético ni impacto ambiental.

Esta revisión identifica **22 trabajos priorizados**. No es una certificación de seguridad, disponibilidad o integridad de producción. Las ausencias de evidencia en el repositorio deben verificarse con el entorno operativo antes de considerarlas ausencias reales.

## Alcance y evidencia

Se revisaron la estructura global, configuración, CI, infraestructura, documentación y muestras de rutas, servicios, modelos y pruebas de los principales módulos. No se leyó exhaustivamente cada función ni se inspeccionaron las cuentas de Azure, PostgreSQL o Drive.

Inventario local, excluyendo dependencias y cachés:

| Superficie | Inventario |
| --- | --- |
| Backend | 330 archivos Python analizados sintácticamente; 112 archivos `test_*.py` |
| Frontend | 290 archivos en `frontend/src`; 72 archivos de pruebas |
| API | 230 declaraciones de rutas por decoradores; no es un conteo de endpoints registrados en runtime |
| Esquema | 82 migraciones; una cabeza: `20261001_0082`; ningún padre ausente en el análisis estático |
| Documentación | 202 archivos, de los cuales 179 son Markdown |
| Infraestructura | Docker, Compose, plantilla Bicep y workflows de CI/publicación/despliegue |

### Verificaciones ejecutadas

| Verificación | Resultado |
| --- | --- |
| Frontend: comprobación de tipos | PASS |
| Frontend: build de producción | PASS, con advertencia por paquetes JavaScript grandes |
| Frontend: suite completa | **675 pruebas aprobadas y 4 fallidas**, en 72 archivos: 69 aprobados y 3 fallidos |
| Repetición aislada de `PhotoReportEditing.test.tsx` | **22/22 aprobadas**; el timeout de la suite completa no se reprodujo en esa ejecución |
| Análisis sintáctico de los 330 archivos Python | PASS; no importa ni ejecuta la aplicación |
| Grafo estático de migraciones | Una cabeza, sin referencias a padres ausentes; no prueba el SQL ni su compatibilidad con datos reales |
| Comprobación de whitespace del diff | PASS; Git emitió avisos de normalización LF/CRLF |
| Suite backend, migraciones reales, Docker, carga y QA en navegador | **NO VERIFICADOS en esta pasada** |

El ejecutable de `.venv` no pudo iniciar porque apunta a un Python base no disponible. Se utilizó el Python 3.12 del runtime de Codex únicamente para análisis estático. No se instaló nada ni se modificó el entorno. No se ejecutaron pruebas destructivas ni se contactaron las bases configuradas.

Los fallos del frontend fueron:

- `SupportFlow.test.tsx:90`: la lista esperada no incluye Fotografías de planta.
- `tour.test.ts:30`: la lista esperada de capacidades no contempla el nuevo módulo.
- `tour.test.ts:47`: espera 12 módulos; la implementación devuelve 13.
- `PhotoReportEditing.test.tsx:279`: excedió 20 segundos en la suite completa; el archivo completo pasó al repetirlo solo.

Los tres primeros son consistentes con expectativas desactualizadas tras añadir Fotografías de planta. Debe confirmarse la navegación aprobada antes de actualizar esas expectativas. El cuarto indica una posible prueba sensible a la carga; no demuestra por sí solo un defecto de producto.

## Controles existentes que conviene conservar

- React y TypeScript estrictos, organización por funcionalidades y separación inicial entre controladores, servicios y modelos de lectura.
- Sesiones con cookies, permisos en el backend y comprobaciones negativas de autorización en pruebas.
- Restricciones de base de datos, bloqueos de filas y control explícito de versiones en varios flujos de producción, tareo y fotografías.
- Claves de idempotencia para eventos, intervalos y cargas: repetir una operación no debería duplicarla en esos flujos.
- Auditoría de atributos con antes/después, motivo, actor y `request_id`; historial de asistencia, tareo y fotografías.
- Eventos de producción protegidos frente a actualización/eliminación, con protección adicional mediante trigger PostgreSQL en la migración 0024.
- Auditoría de OT protegida mediante eventos del ORM, aunque su protección SQL debe reforzarse: ver A10.
- Integración fotográfica con hash, ID reservado de Drive y estado pendiente para recuperación; existe un reconciliador persistente.
- Agente de asistencia con cursor, solapamiento y deduplicación; escritura del cursor mediante reemplazo de archivo temporal.
- Logs estructurados, identificador de petición, redacción del token del terminal, healthchecks y contenedor con usuario sin privilegios.
- Dependencias Python fijadas, incluidas transitivas, y lockfile del frontend; CI contempla auditorías de dependencias y búsqueda de secretos. No se verificó su resultado remoto actual.

## Prioridades

**P1:** trabajo de corrección o confiabilidad que conviene abordar primero, o requisito previo al crecimiento indicado. **P2:** deuda de mantenimiento y eficiencia. **P3:** decisiones y mejoras futuras. No se identificó en esta revisión un incidente P0 demostrado en producción.

### A01 — P1: recuperar una suite frontend confiable y ejecutarla en CI

**Evidencia:** resultados anteriores y `.github/workflows/ci.yml:23`. El job frontend comprueba tipos, build y vulnerabilidades, pero no ejecuta `npm test`.

**Trabajo:** resolver las tres discrepancias de soporte/recorrido y diagnosticar el timeout con límites razonables de concurrencia del runner. Añadir la suite al CI. No cambiar expectativas sin verificar el comportamiento correcto ni aumentar tiempos a ciegas.

**Aceptación:** suite completa verde en la configuración de CI; una prueba fallida impide aceptar/publicar una entrega. Conservar la cobertura de permisos y módulos visibles.

### A02 — P1: vincular la imagen publicada con código verificado

**Evidencia:** `.github/workflows/build-azure-staging.yml:7` publica desde `redesign/erp-plant-ui`, usa la etiqueta mutable `v1` y no tiene dependencia explícita de CI. El CI de push apunta a `main`; también se ejecuta para PRs. El workflow manual de despliegue recibe una referencia de imagen sin comprobar aquí su procedencia. SBOM y provenance están desactivados expresamente por costo de almacenamiento.

**Trabajo:** construir/publicar después de las verificaciones del mismo commit; etiquetar por SHA y registrar digest, commit, revisión de esquema y fecha. Desplegar una referencia inmutable. Documentar la versión anterior recuperable y una política de limpieza del registro.

**Aceptación:** cada imagen desplegable puede asociarse a su commit y verificaciones; un fallo de pruebas bloquea su publicación; el rollback recupera exactamente una imagen conocida. La habilitación de attestations es una decisión adicional, no un requisito impuesto por esta auditoría.

### A03 — P1: unificar la fecha de negocio de la planta

**Evidencia:** existe `backend/utils/plant_time.py`, pero persisten `date.today()` en `order_read_model.py:82`, `planning_read_model.py:55`, `mes_controller.py:152` y otros flujos de producción.

**Riesgo:** en un servidor UTC, desde las 19:00 de Lima la fecha del servidor ya es la del día siguiente. Puede adelantar indicadores de atraso, ventanas de planificación o validaciones de fechas.

**Trabajo:** revisar cada uso, distinguiendo fecha de negocio, instante UTC y fecha de generación de un archivo. Usar una fuente común para el día de planta en reglas operativas.

**Aceptación:** indicadores y validaciones coherentes antes/después de medianoche UTC y de planta. La misma OT tiene el mismo estado de atraso en catálogo, dashboard y planificación.

### A04 — P1: proteger Requerimientos frente a ediciones desactualizadas

**Evidencia:** `backend/services/requirement_service.py:288` obtiene el requerimiento sin comprobación explícita de versión; `_sync_details:335` elimina detalles que no llegan en el payload. El modelo no declara una versión de edición. No se encontró control de versión en el controlador revisado.

**Riesgo:** un formulario abierto antes de que otra persona añada o cambie detalles puede sobrescribir información reciente o eliminar el detalle nuevo.

**Trabajo:** establecer versión o precondición de edición y bloqueo transaccional apropiado. Revisar edición completa, cambios individuales de estado y finalización masiva. Añadir historial de cambios y actor según A09.

**Aceptación:** dos usuarios que guardan desde la misma versión no pierden cambios; la operación desactualizada recibe 409 y puede recargar. Una transacción fallida conserva todos los detalles anteriores.

### A05 — P1: revisar la protección CSRF de las mutaciones con sesión

**Evidencia:** `backend/app.py:349` exime todo el blueprint v1. Su comentario presupone solicitudes JSON, pero `photo_inbox_controller.py:59` acepta formularios multipart y la ruta de análisis de documento también maneja archivos. El cliente envía el token, aunque v1 no lo valida. No se encontró una validación general de Origin/Referer en la superficie revisada.

**Trabajo:** inventariar mutaciones JSON y multipart; definir y aplicar protección consistente para las que autentican por cookie. Separar las rutas del terminal autenticadas por token, que tienen un contrato distinto. Actualizar el logout y otros consumidores directos cuando corresponda.

**Aceptación:** mutaciones con sesión sin token/origen permitido se rechazan según la política adoptada; los flujos legítimos de login, logout y carga funcionan; el terminal conserva su contrato.

**Límite del hallazgo:** SameSite=Lax y JSON aportan mitigación. No se realizó una prueba de explotación ni se afirma una vulnerabilidad explotable bajo la configuración de producción actual.

### A06 — P1: comprobar la compatibilidad entre aplicación y esquema

**Evidencia:** `/health/ready` en `backend/app.py:412` ejecuta `SELECT 1`; eso prueba conectividad, no tablas ni revisión requerida. CI ejecuta migraciones, pero la suite reconstruye tablas con `drop_all/create_all`; el fixture `migrated_schema` sella una revisión sin ejecutar todas sus migraciones.

**Trabajo:** añadir una verificación separada de compatibilidad del esquema y un smoke test de endpoints sobre PostgreSQL realmente migrado, antes de reconstruir las tablas de las pruebas. Reutilizar las capacidades y el preflight existentes. Mantener liveness liviano.

**Aceptación:** una base conectable pero incompatible no se declara lista para esa versión; la imagen funciona sobre el esquema producido por Alembic; se prueban upgrade y preservación de datos representativos en una copia desechable.

### A07 — P1: hacer difícil seleccionar por error una base real para pruebas

**Evidencia:** `backend/tests/conftest.py:10` acepta cualquier `TEST_DATABASE_URL` y posteriormente ejecuta `drop_all()` en la línea 73. Sin esa variable, el código actual sí crea un SQLite temporal propio, mejor que lo indicado en parte de la documentación antigua.

**Trabajo:** validar el destino antes de cualquier borrado, con política explícita para SQLite temporal y PostgreSQL de pruebas. No basta con suponer que una variable llamada TEST contiene un destino seguro. Separar la base de pruebas de migraciones de la de pruebas con `create_all`.

**Aceptación:** un destino remoto/compartido o ambiguo se rechaza antes de conectarse o mutar; los destinos desechables confirmados funcionan en local y CI. No ejecutar este trabajo contra la base de producción.

### A08 — P1: demostrar la recuperación de datos y documentos

**Evidencia:** `docs/BACKUP_RESTORE.md` deja responsable, retención y RPO/RTO pendientes; documenta que la restauración no se verificó en ese ciclo. No se encontró un recibo posterior de restauración en los materiales revisados. Las fotografías/documentos dependen de Drive y no se recuperan con un backup PostgreSQL por sí solo.

**Trabajo:** confirmar backups actuales del proveedor, asignar responsable y acordar pérdida máxima de datos y tiempo de recuperación. Restaurar en una base desechable y verificar login, OT, cantidades, historiales y referencias a archivos. Definir recuperación/retención de archivos de Drive por separado.

**Aceptación:** evidencia fechada de una restauración utilizable, con versión de aplicación/esquema, conteos, verificaciones y tiempos medidos. Confirmar el estado operativo antes de afirmar que no existen backups.

### A09 — P1: extender la trazabilidad a administración y requerimientos

**Evidencia:** `api_v1_controller.py:1447` cambia nombre, roles, actividad y contraseña de un usuario sin registrar en ese flujo un evento estructurado del cambio. Requerimientos guarda fechas de modificación, pero en los archivos revisados no tiene un historial de antes/después y actor equivalente al de OT/tareo.

**Trabajo:** definir cobertura de auditoría para creación, cambio de roles, activación, desactivación, restablecimiento administrativo y cambios/eliminación de requerimientos. Preservar atribución e identificar la operación sin registrar contraseñas, hashes o tokens.

**Aceptación:** se puede responder quién cambió qué y cuándo, con antes/después apropiados y referencia de petición; el evento se confirma en la misma transacción que el cambio.

### A10 — P1: reforzar la conservación del historial

**Evidencia:** `EventoAuditoria` tiene guardas ORM en `backend/models/catalogo_ot.py:779`; no se encontró un trigger SQL equivalente al de eventos de producción para esta tabla. `audit_trail.py` permite continuar sin registrar cuando faltan capacidades del esquema, dejando una advertencia.

**Trabajo:** evaluar protección en PostgreSQL y privilegios del rol de aplicación frente a UPDATE/DELETE directos o masivos. Para las escrituras cuyo historial sea obligatorio, bloquear el cambio cuando el esquema no permita registrarlo. Conservar compatibilidad de lectura histórica donde sea necesaria.

**Aceptación:** el historial obligatorio no se pierde silenciosamente y no puede editarse por las rutas ordinarias del rol de aplicación. Procedimientos excepcionales de retención/reparación quedan separados y documentados. No se pretende impedir toda actuación de un administrador de base de datos.

### A11 — P1: dar operación explícita a la cola de fotografías

**Evidencia:** `backend/scripts/reconcile_photo_inbox.py:18` consume la cola persistente. Docker/Compose y la plantilla Bicep revisados arrancan la aplicación web; no incorporan ese consumidor como servicio supervisado. Algunas reconciliaciones también ocurren en solicitudes del usuario.

**Trabajo:** confirmar si ya existe un proceso externo; registrar cómo se inicia, supervisa y recupera. Añadir estado del consumidor, antigüedad y volumen pendiente, política de reintentos y tratamiento de un archivo que falla permanentemente.

**Aceptación:** una foto pendiente se procesa aun sin nuevas visitas al sistema; un reinicio no pierde la intención; las fallas persistentes son visibles. No crear otra cola: aprovechar la existente.

### A12 — P1 antes de crecer: verificar concurrencia real en PostgreSQL

**Evidencia:** existen `with_for_update`, versiones e idempotencia. Varias pruebas de solicitudes repetidas/desactualizadas son secuenciales; SQLite no reproduce todos los bloqueos/triggers PostgreSQL. CI dispone de PostgreSQL, pero eso por sí solo no demuestra ejecución simultánea de operaciones.

**Trabajo:** cubrir específicamente cambios simultáneos en avance, cierre frente a registro de horas, edición de alcance, intervalos solapados y publicación fotográfica. Definir orden de adquisición de bloqueos y respuesta ante deadlocks/reintentos.

**Aceptación:** dos conexiones independientes no duplican cantidades, horas o publicaciones, no pierden cambios y respetan el ciclo de vida. Pruebas únicamente en una base desechable.

## Mejoras de mantenimiento, costo y crecimiento

| ID / prioridad | Evidencia y consecuencia | Trabajo y criterio de cierre |
| --- | --- | --- |
| **A13 / P1 antes de varias instancias** — Estado compartido | `Dockerfile:13` conserva un worker por coherencia de cachés; `app.py:263` y Bicep usan rate limits en memoria. Aumentar workers o réplicas altera límites e invalidaciones. | Inventariar estado local; pasar límites a un almacén compartido cuando se habilite concurrencia de procesos y definir coherencia/TTL de cachés. Probar con dos procesos. Redis para límites no resuelve automáticamente todas las cachés. |
| **A14 / P2** — Consultas proporcionales al catálogo completo | `_warehouse_catalog_rows`, `_dashboard_catalog_summary` y `_production_snapshot` materializan conjuntos completos; algunos listados paginan después de construir el resumen. El catálogo de reportes obtiene todas las OT. Ya existen optimizaciones y paginación en otros caminos. | Medir consultas/tiempos/memoria por endpoint con volumen representativo. Mover filtros, agregaciones y paginación al SQL donde aporten; conservar totales globales y una fórmula única de avance. Cierre: resultados idénticos y presupuesto de tiempo/consultas documentado. |
| **A15 / P2; subir a P1 si se observa contención** — Drive dentro de transacciones bloqueadas | `photo_inbox.py:135` y `:198` realizan operaciones externas tras bloquear filas; `photo_inbox_storage.py` crea carpetas bajo bloqueo transaccional. Una respuesta lenta puede prolongar bloqueos. | Medir y separar reserva, llamada externa y confirmación usando estados/versiones persistentes. Mantener IDs, hash y reintentos seguros existentes. Probar caída o timeout entre pasos sin duplicar ni perder la atribución. |
| **A16 / P2** — Fronteras y tamaño del código | `produccion_controller.py` ronda 2.939 líneas; `api_v1_controller.py`, 2.196; `OrderWorkspacePage.tsx`, 1.040. `production_read_model` y adaptadores Drive importan funciones desde controladores. | Extraer lógica/coordinación por flujo al tocar cada área; ubicar acceso a Drive en un adaptador compartido y cálculos en servicios/modelos de lectura. Cierre: contrato conservado y menor dependencia de controladores. El tamaño es una señal de mantenimiento, no un defecto funcional por sí solo. |
| **A17 / P2** — Peso de la interfaz | Build: módulo autenticado JS 833,53 kB minificado / 208,97 kB gzip; CSS 502,04 kB / 74,36 kB gzip. `AppRoutes.tsx` importa las páginas de forma estática. ExcelJS ya se genera en un paquete separado. | Cargar módulos por ruta cuando aporte y revisar duplicaciones/capas CSS acumuladas. Medir apertura y navegación en equipo/red de planta. Cierre: reducción medida manteniendo flujos, permisos, densidad y estilos; no rediseñar globalmente. |
| **A18 / P2** — Observabilidad operativa y presupuesto de recursos | Hay logs e IDs, pero no se encontró configuración de alertas/SLO ni métricas de antigüedad de cola, fallas Drive, saturación de conexiones o errores por entrega. Cachés de miniaturas, imágenes y reportes consumen memoria. | Definir métricas y alertas accionables, responsable y procedimiento. Medir p95, errores, memoria y conexiones con la carga prevista. Revisar polling y reportes pesados según mediciones. No hace falta adoptar tracing distribuido sin una necesidad concreta. |
| **A19 / P2** — Dependencias y entorno reproducible | Dependabot usa `/` para pip y npm, mientras sus manifiestos principales están en `/backend` y `/frontend`. `pypdf` figura en requirements/constraints y falta en pyproject. `.venv` no arranca aquí. | Corregir directorios; definir una fuente canónica para dependencias y un procedimiento de actualización de pins; reconstruir el entorno de desarrollo de forma reproducible. Cierre: instalación limpia y verificaciones en runtime soportado. No se afirma ninguna CVE sin escaneo actual. |
| **A20 / P2** — Documentación y retención ejecutable | Portal/tabla de capacidades arrastran estados de septiembre ya contradichos por código de octubre. README menciona un enlace a `architecture/IMPLEMENTATION_GAPS.md`, mientras el archivo real tiene prefijo `TSM_CORE_`. Retención documental propone 90 días de logs; Bicep configura 30. El supervisor del agente añade logs a archivos sin rotación en ese código. | Publicar una matriz de capacidades verificada por commit, decisiones vigentes y runbooks. Acordar y alinear retención por tipo de dato; rotar logs locales. Revisar artefactos históricos y JSON operativos antes de versionarlos, sin borrar información automáticamente. Cierre: documentación actual, enlaces válidos y políticas coherentes/ejecutadas. |
| **A21 / P2** — Contratos API y prueba integral de los flujos | Coexisten rutas v1 y legacy realmente consumidas. El cliente común no fija timeout por defecto y construye errores con `details={}`; los tipos TS no validan las respuestas en runtime. No se encontró suite E2E del producto en la configuración revisada. | Definir contratos de errores/paginación y conservar datos útiles del error. Adoptar timeout/cancelación según operación, sin reintentar mutaciones indiscriminadamente. Automatizar unos pocos recorridos reales: login, OT/alcance, avance, tareo/foto, cierre y permisos negativos. Cierre: contratos y recorridos verificados contra servidor real aislado, con mocks limitados a servicios externos. |
| **A22 / P3** — Decisiones antes de ampliar producto | `ReportsPage` muestra reportes futuros; Calidad/Despacho y planificación avanzada tienen decisiones de alcance separadas. Instalación y configuración están orientadas a una organización. | Mantener el backlog de capacidades separado del de confiabilidad. Antes de SaaS compartido decidir aislamiento por organización; antes de otras zonas horarias sustituir el desfase fijo por zona IANA si corresponde; antes de trabajo sin conexión acordar conflictos/sincronización. Cierre: decisión explícita y caso de uso aprobado. No construir estas capacidades por inferencia. |

## Aplicación por módulo

| Módulo actual | Revisión superficial / siguiente foco |
| --- | --- |
| Identidad, usuarios, roles y perfil | Conservación del contrato de sesión/RBAC; A05, A09 y pruebas negativas por rol |
| OT, documento de origen, Sub-OT, estructuras y sites | A03, A06, A10 y A12; preservar referencias y versión de alcance |
| Packing List, rutas, ejecución y avances por lote | A12, A14 y A16; probar invariantes y revisiones sin destruir producción histórica |
| Tareo, intervalos, personal y comparación de horas | A12 y A21; no confundir asistencia, horas declaradas y eventos de producción |
| Asistencia, horarios, justificaciones y aprobación de periodos | Día de planta, recuperación del agente, retención y concurrencia de aprobación/corrección |
| Fotografías de planta, evidencia y documentos Drive | A05, A08, A11 y A15; recuperar estados intermedios y conservar destino/atribución |
| Requerimientos y abastecimiento | A04 y A09; versión de edición, historial y estados de detalle |
| Almacén | A13 y A14; escalar consultas conservando reglas actuales de abastecimiento |
| Dashboard y planificación | A03, A13 y A14; consistencia de indicadores y costos de cálculo |
| Reportes | A01, A17 y A18; probar límites, carga y metadatos antes de ampliar formatos |
| Soporte, notificaciones y recorridos | A01, A18 y A21; listas de módulos y diagnóstico coherentes con permisos |
| Landing, shell y configuración visual | A17 y coherencia de integración; no se realizó auditoría visual/de accesibilidad exhaustiva |
| Infraestructura y operación | A02, A06, A07, A08, A11 y A19 |

## Orden recomendado de ejecución

1. **Entrega verificable:** A01, A02 y configuración de A19. Obtener pruebas confiables y una imagen asociada a verificaciones del mismo commit.
2. **Corrección y conservación:** A03, A04, A05, A09 y A10. Trabajos separados por flujo; cada uno con verificación de su contrato.
3. **Recuperación y esquema:** A06, A07, A08, A11 y A12. Preparar cambios y pruebas locales; la ejecución contra infraestructura requiere autorización y un destino desechable confirmado.
4. **Crecimiento medido:** A13–A18 y A21. Medir primero; priorizar las superficies que realmente dominan tiempos, recursos o fallas.
5. **Gobierno de evolución:** A20 y A22, junto con cada cambio para evitar otra deriva documental.

Hay trabajo suficiente para varias sesiones largas, pero no se puede estimar una duración fiable ni asegurar agotar una ventana de uso. Una entrega debe cerrarse al cumplir su aceptación.

### Primera misión concreta para Opus

Tomar **A01**, las rutas correctas de Dependabot de **A19** y preparar el vínculo CI→imagen de **A02** como una misión de confiabilidad de entrega. Leer este informe y las reglas del repositorio, confirmar las expectativas de navegación, corregir las pruebas y ejecutar la suite completa. Crear cambios revisables en CI con criterios que bloqueen una imagen cuyo commit no pasó las verificaciones. Entregar un resumen de causas, cambios, verificaciones y riesgos, y actualizar un registro de progreso si la sesión se interrumpe.

Límites de esa misión: preservar los cambios locales existentes, no migrar ni modificar bases reales, no desplegar, no publicar imágenes durante la verificación, no modificar roles de usuarios reales y no rediseñar la UI. Si no se dispone de acceso a los checks/configuración remota, dejar la integración preparada y especificar qué queda por verificar.

## Estado final de esta auditoría

- **STATUS:** auditoría superficial completada; implementación del backlog pendiente.
- **ROOT CAUSE:** brechas combinadas de verificación de entregas, coherencia de contratos, cobertura desigual de trazabilidad, operación no demostrada y crecimiento dependiente de estado local. No existe una única causa universal.
- **FILES CHANGED:** solamente este informe como fuente nueva. El build regeneró artefactos ignorados del frontend.
- **TESTS / RESULTS:** consignados en la tabla de verificaciones; backend funcional, migraciones reales y capacidad bajo carga no verificados.
- **MANUAL/BROWSER QA:** no realizada; no necesaria para presentar el diagnóstico superficial, sí para las implementaciones que cambien flujos.
- **RISKS:** conclusiones operativas limitadas a evidencia local; los recursos y procedimientos externos pueden existir sin estar documentados aquí.
- **GIT STATUS:** checkout con modificaciones y artefactos locales preexistentes; no se hicieron commits, pushes, despliegues ni descartes.
- **RECOMMENDED VERDICT:** priorizar confiabilidad y conservación antes de ampliar capacidad o aumentar instancias; revisar los hallazgos y ejecutar por entregas acotadas.
