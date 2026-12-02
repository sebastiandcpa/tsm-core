# 13 — Hallazgos consolidados

Fuente única: [`AUDIT_FINDINGS.json`](AUDIT_FINDINGS.json). Este documento se generó a partir de ese archivo; si difieren, manda el JSON.

Estados de verificación: **CONFIRMADO** (reproducido o leído de la configuración real), **PLAUSIBLE** (deducido, no reproducido), **RIESGO_POTENCIAL** (no es defecto hoy).

## Resumen

| Gravedad | Cantidad |
|---|---|
| P0 | 0 |
| P1 | 3 |
| P2 | 8 |
| P3 | 16 |
| P4 | 7 |
| **Total** | **34** |

## Índice

| ID | Gravedad | Categoría | Título | Estado |
|---|---|---|---|---|
| [TSM-OPS-001](#tsm-ops-001) | P1 | Infraestructura / Continuidad | Producción alojada en una suscripción 'Azure for Students' | CONFIRMADO |
| [TSM-OPS-002](#tsm-ops-002) | P1 | Respaldo y recuperación | Respaldo nunca restaurado: retención de 7 días, sin geo-redundancia, sin RPO/RTO | CONFIRMADO |
| [TSM-SEC-001](#tsm-sec-001) | P1 | Seguridad / Control de acceso / Privacidad | Cualquier usuario autenticado obtiene nombre y DNI de todo el personal de producción | CONFIRMADO |
| [TSM-OPS-003](#tsm-ops-003) | P2 | Infraestructura / Disponibilidad | Puntos únicos de fallo: una réplica, un proceso, PostgreSQL sin alta disponibilidad | CONFIRMADO |
| [TSM-OPS-004](#tsm-ops-004) | P2 | DevOps / Proceso | Sin staging; despliegue y migraciones manuales desde el PC del dueño | CONFIRMADO |
| [TSM-OPS-005](#tsm-ops-005) | P2 | Observabilidad | Sin alertas ni monitoreo activo de errores y disponibilidad | CONFIRMADO |
| [TSM-OPS-006](#tsm-ops-006) | P2 | DevOps / Mantenibilidad | Modelo de ramas confuso: 'main' congelado, producción sale de 'redesign/erp-plant-ui' | CONFIRMADO |
| [TSM-QA-001](#tsm-qa-001) | P2 | Pruebas | No existe una prueba de autorización que recorra todas las rutas | CONFIRMADO |
| [TSM-SEC-002](#tsm-sec-002) | P2 | Seguridad / Control de acceso | Rutas de lectura de producción sin control de permiso (BFLA) | CONFIRMADO |
| [TSM-SEC-003](#tsm-sec-003) | P2 | Seguridad / Autenticación | El bloqueo por usuario permite a un tercero bloquear cuentas a voluntad (DoS dirigido) | CONFIRMADO |
| [TSM-SEC-004](#tsm-sec-004) | P2 | Seguridad / Autenticación | Sin autenticación multifactor en una aplicación expuesta a Internet sin restricción de IP | CONFIRMADO |
| [TSM-CODE-001](#tsm-code-001) | P3 | Calidad de código | Funciones con complejidad ciclomática extrema y controladores de más de 2.500 líneas | CONFIRMADO |
| [TSM-CODE-002](#tsm-code-002) | P3 | Calidad de código | Excepciones amplias, imports sin uso y BOM en archivos Python | CONFIRMADO |
| [TSM-CODE-003](#tsm-code-003) | P3 | Calidad de código | Frontend sin linter configurado | CONFIRMADO |
| [TSM-DB-001](#tsm-db-001) | P3 | Base de datos / Calidad | Fechas mezcladas: 133 columnas DateTime sin zona y 24 con zona; utc_now duplicado en 8 módulos | CONFIRMADO |
| [TSM-DB-002](#tsm-db-002) | P3 | Base de datos / Privacidad | Sin purga ni retención de tablas que crecen sin límite y guardan IP/agente de usuario | CONFIRMADO |
| [TSM-DB-003](#tsm-db-003) | P3 | Base de datos / Migraciones | Migraciones con limpieza de datos y downgrade sin vuelta atrás | CONFIRMADO |
| [TSM-DOC-001](#tsm-doc-001) | P3 | Documentación | Documentación abundante pero contradictoria con el estado real | CONFIRMADO |
| [TSM-FE-001](#tsm-fe-001) | P3 | Frontend / Rendimiento | CSS de 1,07 MB (164 kB gzip); 208 kB sólo en Asistencia | CONFIRMADO |
| [TSM-FE-002](#tsm-fe-002) | P3 | Frontend / Rendimiento | Primer pintado a ~1,4 s en login y landing con ~600 ms sin actividad de red | CONFIRMADO |
| [TSM-OPS-007](#tsm-ops-007) | P3 | Escalabilidad | Límites de intentos y cachés en memoria del proceso | CONFIRMADO |
| [TSM-QA-002](#tsm-qa-002) | P3 | Pruebas | Sin medición de cobertura ni pruebas end-to-end en navegador | CONFIRMADO |
| [TSM-REPO-001](#tsm-repo-001) | P3 | Higiene del repositorio / Cadena de suministro | Artefactos ajenos al producto versionados: perfil completo de Chrome, binario de 14 MB, parches y archivos basura | CONFIRMADO |
| [TSM-SEC-005](#tsm-sec-005) | P3 | Seguridad / Control de acceso | Validación antes de autorización en /catalogo-ot/guardar | CONFIRMADO |
| [TSM-SEC-006](#tsm-sec-006) | P3 | Seguridad / Privacidad | Enlace de invitado a la OT: identificación por nombre de lista y alcance de datos amplio | CONFIRMADO |
| [TSM-SEC-007](#tsm-sec-007) | P3 | Seguridad / Cadena de suministro | Credencial de larga duración de ACR (usuario/contraseña) en GitHub | CONFIRMADO |
| [TSM-SEC-008](#tsm-sec-008) | P3 | Seguridad / Cadena de suministro | Imágenes base sin fijar por digest y sin SBOM/procedencia | CONFIRMADO |
| [TSM-CODE-004](#tsm-code-004) | P4 | Dependencias | Entorno virtual local desalineado con constraints.txt | CONFIRMADO |
| [TSM-FE-003](#tsm-fe-003) | P4 | Frontend / Dependencias | Cuatro paquetes de fuentes declarados y sin uso | CONFIRMADO |
| [TSM-FE-004](#tsm-fe-004) | P4 | Frontend / Escalabilidad | Tablas sin virtualización | RIESGO_POTENCIAL |
| [TSM-MES-001](#tsm-mes-001) | P4 | Lógica de negocio | Porcentajes calculados en Decimal y servidos como float; un read model calcula en float | CONFIRMADO |
| [TSM-OPS-008](#tsm-ops-008) | P4 | DevOps | Etiqueta mutable ':v1' publicada junto a la etiqueta por commit | CONFIRMADO |
| [TSM-PERF-001](#tsm-perf-001) | P4 | Rendimiento | Techo de capacidad por CPU (0,75 vCPU) y login con scrypt | PLAUSIBLE |
| [TSM-SEC-009](#tsm-sec-009) | P4 | Seguridad / Configuración | Divulgación menor: cabecera 'server: gunicorn' y /health público con estado de esquema | CONFIRMADO |

## TSM-OPS-001

**Producción alojada en una suscripción 'Azure for Students'**

- **Categoría:** Infraestructura / Continuidad
- **Gravedad:** P1
- **Estado de verificación:** CONFIRMADO
- **Archivo:** (infraestructura) Container App tsm-core-stg / PostgreSQL tsm-core-pg-2026
- **Líneas:** —
- **Evidencia técnica:** az account show (perfil local): name='Azure for Students', state='Enabled'. El Container App y el servidor PostgreSQL de producción viven en esa suscripción.
- **Descripción:** La operación diaria de una planta depende de una suscripción académica con crédito limitado y ligada a la identidad de una persona.
- **Causa raíz:** Despliegue iniciado como piloto/staging y promovido a producción sin migrar la cuenta.
- **Impacto actual:** Ninguno visible hoy.
- **Impacto potencial:** Suspensión de todos los recursos al agotarse el crédito o vencer la elegibilidad; los términos de este tipo de suscripción pueden no permitir uso comercial (requiere evaluación legal). Recuperar exigiría reconstruir infraestructura y datos.
- **Probabilidad:** Media a 12 meses
- **Solución recomendada:** Migrar a una suscripción de pago a nombre de la empresa (Pay-As-You-Go o CSP) con presupuesto y alertas de costo; mover recursos (az resource move o redespliegue + restore).
- **Complejidad:** Media
- **Esfuerzo estimado:** 1-3 días + decisión de costo
- **Dependencias:** TSM-OPS-002 (tener una restauración probada antes de mover).
- **Riesgo de aplicar la solución:** Medio: ventana de mantenimiento y cambio de DNS/certificados.
- **Cómo verificar la corrección:** az account show de la suscripción de producción ya no es 'Azure for Students'; alertas de presupuesto activas.

## TSM-OPS-002

**Respaldo nunca restaurado: retención de 7 días, sin geo-redundancia, sin RPO/RTO**

- **Categoría:** Respaldo y recuperación
- **Gravedad:** P1
- **Estado de verificación:** CONFIRMADO (documental; configuración de Azure leída el 2026-10-02 por otra sesión, no re-verificada hoy)
- **Archivo:** docs/BACKUP_RESTORE.md
- **Líneas:** 45-66 (RPO/RTO/retención TBD), 70-79 (7 días, sin geo, sin HA), 81-108 (simulacro preparado, no ejecutado)
- **Evidencia técnica:** El propio documento declara que el procedimiento de restauración 'no se ha ejecutado' y que el simulacro está 'preparado, no ejecutado'. No hay recibos de restauración en el repositorio.
- **Descripción:** Existen copias automáticas del proveedor, pero no hay evidencia de que una restauración funcione ni de cuánto tarda. Fotos y documentos viven en Google Drive y no los cubre ningún respaldo propio.
- **Causa raíz:** El simulacro requiere crear un servidor temporal con costo y quedó pendiente de autorización.
- **Impacto actual:** Ninguno hasta el primer incidente.
- **Impacto potencial:** Pérdida de datos de producción superior a lo esperado o recuperación de días; un error lógico detectado después de 7 días es irrecuperable.
- **Probabilidad:** Baja por incidente, impacto muy alto
- **Solución recomendada:** Ejecutar el simulacro documentado (restore a servidor nuevo + verify_restored_database.py), medir RPO/RTO reales, programar un pg_dump mensual cifrado fuera de Azure y definir retención.

  Ejemplo:

  ```
  az postgres flexible-server restore -g rg-tsm-core-stg --name tsm-core-pg-restore-drill --source-server tsm-core-pg-2026 --restore-time <T>
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5-1 día (más costo del servidor temporal por horas)
- **Dependencias:** Autorización del dueño para el servidor temporal.
- **Riesgo de aplicar la solución:** Bajo si se restaura siempre a un servidor nuevo.
- **Cómo verificar la corrección:** Recibos JSON de origen y copia con conteos coincidentes y tiempos medidos, guardados junto a BACKUP_RESTORE.md.

## TSM-SEC-001

**Cualquier usuario autenticado obtiene nombre y DNI de todo el personal de producción**

- **Categoría:** Seguridad / Control de acceso / Privacidad
- **Gravedad:** P1
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/controllers/produccion_controller.py
- **Líneas:** 1004-1016 (listar_personal_produccion); backend/models/produccion.py:455-475 (to_dict)
- **Evidencia técnica:** Prueba con usuario sin ningún permiso (rol inexistente, has_permission('production.view') = False) sobre SQLite desechable: GET /api/produccion/personal -> 200 con claves ['activo','codigo_trabajador','documento_identidad','id','linea','nombre',...]. La ruta sólo lleva @login_required.
- **Descripción:** La lista de personal de producción, con documento de identidad y código de trabajador, se entrega a cualquier sesión válida: RR. HH., comercial, almacén o una cuenta de soporte, aunque su rol no tenga acceso a producción.
- **Causa raíz:** Ruta heredada anterior a /api/v1 protegida sólo por autenticación; la autorización por capacidad se aplicó a las mutaciones (POST lleva permission_required) pero no a la lectura. to_dict() incluye documento_identidad siempre.
- **Impacto actual:** Exposición de datos personales (DNI) de trabajadores a usuarios internos sin necesidad de conocerlos. La aplicación está abierta a Internet, así que una cuenta comprometida de cualquier rol basta para extraer el padrón.
- **Impacto potencial:** Incumplimiento del principio de finalidad y de las medidas de seguridad de la Ley 29733 (evaluación legal pendiente); fuga masiva de DNI.
- **Probabilidad:** Media: requiere una cuenta válida, pero cualquier cuenta sirve.
- **Solución recomendada:** Exigir permiso en la lectura (p. ej. production.personnel.assign o production.order.view) y servir documento_identidad sólo a quien gestiona personal (users.manage / production.personnel.rate.manage).

  Ejemplo:

  ```python
  @produccion_bp.get('/api/produccion/personal')
  @login_required
  @permission_required('production.order.view')
  def listar_personal_produccion():
      include_identity = current_user.has_permission('users.manage')
      return jsonify({'success': True, 'personal': [p.to_dict(include_identity=include_identity) for p in personnel]})
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 2-4 h con pruebas
- **Dependencias:** Confirmar qué pantallas del SPA consumen la ruta (asignación de personal en Producción por OT) y con qué rol.
- **Riesgo de aplicar la solución:** Bajo-medio: un rol que hoy usa la ruta sin el permiso nuevo perdería la lista; cubrir con prueba por rol.
- **Cómo verificar la corrección:** Prueba automatizada: usuario sin permisos -> 403; usuario con production.order.view sin users.manage -> 200 sin documento_identidad.

## TSM-OPS-003

**Puntos únicos de fallo: una réplica, un proceso, PostgreSQL sin alta disponibilidad**

- **Categoría:** Infraestructura / Disponibilidad
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** (infraestructura) Container App tsm-core-stg
- **Líneas:** —
- **Evidencia técnica:** az containerapp show: minReplicas=1, maxReplicas=1, cpu=0.75, memory=1.5Gi, WEB_CONCURRENCY=1. Documentación: PostgreSQL sin HA.
- **Descripción:** Cualquier reinicio, OOM o fallo de zona deja la planta sin sistema hasta que la réplica vuelva. El techo de capacidad medido en septiembre es la CPU (30 usuarios agresivos: p95 2,6 s).
- **Causa raíz:** Dimensionamiento de piloto; cachés y límites en memoria impiden escalar a 2 procesos (documentado en CONCURRENCY.md).
- **Impacto actual:** Aceptable para ~10 usuarios.
- **Impacto potencial:** Indisponibilidad durante un turno.
- **Probabilidad:** Media
- **Solución recomendada:** Corto plazo: alertas de disponibilidad y reinicios. Medio plazo: mover cachés de fotos y rate limit a Redis o reducir TTL, y permitir 2 réplicas.
- **Complejidad:** Media
- **Esfuerzo estimado:** 2-4 días
- **Dependencias:** TSM-OPS-005 (alertas).
- **Riesgo de aplicar la solución:** Medio
- **Cómo verificar la corrección:** Prueba de carga controlada con 2 réplicas sin inconsistencias de fotos.

## TSM-OPS-004

**Sin staging; despliegue y migraciones manuales desde el PC del dueño**

- **Categoría:** DevOps / Proceso
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .github/workflows/deploy-azure.yml; docs/operations/DEPLOYMENT.md
- **Líneas:** deploy-azure.yml:1-20 (esqueleto sin secretos)
- **Evidencia técnica:** deploy-azure.yml es workflow_dispatch sin credenciales configuradas. El contenedor no migra al arrancar; flask db upgrade se ejecuta desde un PC con la credencial de propietario y una regla de firewall a la IP de casa (procedimiento operativo registrado).
- **Descripción:** El primer entorno donde se prueba un cambio real es producción, y desplegar o migrar depende de una persona y una máquina.
- **Causa raíz:** Costo y tamaño del equipo.
- **Impacto actual:** Riesgo de error humano en cada despliegue; bus factor = 1.
- **Impacto potencial:** Migración aplicada a la base equivocada o despliegue imposible si esa persona o PC no están disponibles.
- **Probabilidad:** Media
- **Solución recomendada:** Conectar deploy-azure.yml con OIDC y entorno 'production' con aprobación; añadir un paso de migración en el pipeline (job previo con backup); crear un staging mínimo con escala a cero.
- **Complejidad:** Media
- **Esfuerzo estimado:** 2-3 días
- **Dependencias:** TSM-OPS-001, TSM-SEC-007.
- **Riesgo de aplicar la solución:** Medio
- **Cómo verificar la corrección:** Un despliegue completo (imagen + migración) ejecutado desde GitHub con aprobación, sin PC local.

## TSM-OPS-005

**Sin alertas ni monitoreo activo de errores y disponibilidad**

- **Categoría:** Observabilidad
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO (reglas de métricas) / PLAUSIBLE (alertas de logs y monitoreo externo)
- **Archivo:** docs/operations/OBSERVABILITY.md; backend/utils/logging_config.py
- **Líneas:** —
- **Evidencia técnica:** az monitor metrics alert list -g rg-tsm-core-stg devolvió una lista vacía. No hay configuración de Application Insights ni de monitoreo externo en el repositorio. Sí existen logs JSON con request_id.
- **Descripción:** Un 5xx sostenido, una réplica reiniciándose o la base caída sólo se conocen cuando un usuario avisa.
- **Causa raíz:** Se priorizó el log estructurado y se pospusieron las alertas.
- **Impacto actual:** Tiempo de detección dependiente de los usuarios.
- **Impacto potencial:** Horas de indisponibilidad no detectadas fuera de oficina.
- **Probabilidad:** Alta (de que ocurra un incidente no detectado)
- **Solución recomendada:** Alertas de Azure Monitor: reinicios de réplica, 5xx > umbral, CPU > 80 % sostenido, PostgreSQL almacenamiento/conexiones; un ping externo gratuito a /health/ready.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5-1 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Alerta de prueba recibida por correo/WhatsApp del responsable.

## TSM-OPS-006

**Modelo de ramas confuso: 'main' congelado, producción sale de 'redesign/erp-plant-ui'**

- **Categoría:** DevOps / Mantenibilidad
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .github/workflows/build-azure-staging.yml; .github/workflows/ci.yml
- **Líneas:** build-azure-staging.yml:12-14; ci.yml:3-6
- **Evidencia técnica:** main = 4eaf81ec (28/08, base Flask/Jinja, 420 commits detrás). La rama local codex/produccion-release empuja a origin/redesign/erp-plant-ui, que dispara build y publicación. La rama local redesign/erp-plant-ui está 46 commits detrás y con cambios sin commit. Hay más de 30 ramas locales y 10 worktrees.
- **Descripción:** Un desarrollador nuevo que clone 'main' obtiene un sistema que ya no existe; los PR de Dependabot apuntan a main y no prueban el código vivo.
- **Causa raíz:** Evolución por ramas de rediseño sin fusionar a main.
- **Impacto actual:** Riesgo de auditar, parchear o desplegar la rama equivocada (esta auditoría lo encontró al iniciar).
- **Impacto potencial:** Pérdida de trabajo o despliegue de código no revisado.
- **Probabilidad:** Alta
- **Solución recomendada:** Fusionar el estado de producción en main, hacer de main la rama de publicación (o renombrar la rama de producción) y proteger la rama con CI obligatorio.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5 día
- **Dependencias:** Coordinar ramas y worktrees abiertos.
- **Riesgo de aplicar la solución:** Bajo-medio (conflictos con ramas vivas).
- **Cómo verificar la corrección:** git log main == commit desplegado; regla de protección activa.

## TSM-QA-001

**No existe una prueba de autorización que recorra todas las rutas**

- **Categoría:** Pruebas
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/tests/
- **Líneas:** —
- **Evidencia técnica:** Hay pruebas de permisos por funcionalidad (p. ej. test_production_personnel_period.py usa /api/produccion/personal, pero sólo con roles que sí tienen acceso). Un sondeo de 284 rutas con un usuario sin permisos encontró 5 rutas abiertas que ninguna prueba detectó.
- **Descripción:** Cada ruta nueva puede olvidar su permiso sin que la suite falle.
- **Causa raíz:** Pruebas escritas por caso de uso, no como invariante global.
- **Impacto actual:** Causa de TSM-SEC-001/002.
- **Impacto potencial:** Nuevas fugas de autorización.
- **Probabilidad:** Alta
- **Solución recomendada:** Prueba parametrizada sobre app.url_map: anónimo -> 401/403 salvo lista blanca explícita; usuario sin permisos -> 403 salvo lista blanca (perfil, notificaciones propias, soporte propio, logout).

  Ejemplo:

  ```python
  @pytest.mark.parametrize('rule', business_rules(app.url_map))
  def test_route_requires_permission(rule, no_perm_client): ...
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** La prueba existe en CI y falla si se quita un permission_required.

## TSM-SEC-002

**Rutas de lectura de producción sin control de permiso (BFLA)**

- **Categoría:** Seguridad / Control de acceso
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/controllers/produccion_controller.py
- **Líneas:** 1528 (/api/produccion/rutas), 2302 (/api/produccion/componentes/<id>/ejecucion), 2463 (/api/produccion/componentes/<pl_id>), 2948 (/api/produccion/buscar_codigo/<codigo>)
- **Evidencia técnica:** Sondeo dinámico de las 284 rutas con usuario sin permisos: componentes/<pl_id> -> 200, rutas -> 200, ejecucion -> 409 (pasó la autenticación y falló por capacidad de esquema), buscar_codigo -> 400 (validación, es decir, pasó la autorización). Las demás rutas de negocio devolvieron 401/403.
- **Descripción:** Cualquier usuario autenticado puede leer los componentes de cualquier packing list, buscar marcas en todas las OT, leer la ejecución de un componente y el catálogo de rutas.
- **Causa raíz:** Mismo patrón que TSM-SEC-001: blueprints heredados con @login_required sin permission_required en los GET; no existe una prueba que recorra todas las rutas con un usuario sin permisos.
- **Impacto actual:** Lectura de información operativa (cantidades, pesos, estados, marcas) por roles que no deberían verla (p. ej. asistencia/RR. HH.).
- **Impacto potencial:** Rompe el modelo de mínimo privilegio de la matriz de roles confirmada.
- **Probabilidad:** Media
- **Solución recomendada:** Añadir permission_required('production.order.view' o 'production.progress.view') a las cuatro rutas y agregar una prueba de matriz que recorra url_map con un usuario sin permisos.

  Ejemplo:

  ```python
  @produccion_bp.get('/api/produccion/componentes/<int:pl_id>')
  @login_required
  @permission_required('production.order.view')
  def obtener_componentes(pl_id): ...
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 3-5 h con prueba de matriz
- **Dependencias:** TSM-QA-001 (prueba de matriz de rutas).
- **Riesgo de aplicar la solución:** Bajo, con la prueba por rol.
- **Cómo verificar la corrección:** La prueba de matriz falla hoy en estas 4 rutas y pasa tras el cambio.

## TSM-SEC-003

**El bloqueo por usuario permite a un tercero bloquear cuentas a voluntad (DoS dirigido)**

- **Categoría:** Seguridad / Autenticación
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/services/auth_security_service.py
- **Líneas:** 24-25 (LOCK_THRESHOLD = 3, LOCK_DURATION = 15 min), 127-178 (authenticate)
- **Evidencia técnica:** Prueba: tres POST /api/v1/auth/login con contraseña errónea desde un cliente 'atacante' -> 401, 401, 429. Inmediatamente el usuario legítimo con la contraseña correcta desde otro cliente -> 429 LOGIN_LOCKED. El contador es por nombre de usuario, sin considerar IP.
- **Descripción:** Quien conozca o adivine un usuario (p. ej. 'admin' o un nombre propio) puede mantenerlo bloqueado indefinidamente con 3 intentos cada 15 minutos, desde Internet y sin restricción de IP.
- **Causa raíz:** Umbral muy bajo aplicado sólo a la clave 'usuario', diseñado contra fuerza bruta pero sin considerar el abuso inverso.
- **Impacto actual:** Un tercero puede impedir el acceso del administrador o de un supervisor durante la jornada de planta.
- **Impacto potencial:** Interrupción operativa dirigida, sin forma de desbloqueo inmediato salvo esperar.
- **Probabilidad:** Baja-media (requiere intención, coste nulo).
- **Solución recomendada:** Contar fallos por (usuario, IP) para el bloqueo duro y mantener por usuario sólo un retardo progresivo; subir el umbral por usuario (p. ej. 10); permitir desbloqueo por un administrador; registrar alerta.

  Ejemplo:

  ```python
  key = f'{normalized_username}|{ip_address}'  # bloqueo duro por par
  # por usuario: retardo exponencial min(2**fallos, 30) s, sin bloqueo total
  ```

- **Complejidad:** Media
- **Esfuerzo estimado:** 1 día con pruebas
- **Dependencias:** Ninguna; Redis no es necesario con 1 réplica.
- **Riesgo de aplicar la solución:** Medio: no debilitar la protección contra fuerza bruta; mantener el límite por IP de Flask-Limiter.
- **Cómo verificar la corrección:** Prueba: 3 fallos desde IP A no bloquean el login correcto desde IP B; 10 fallos desde IP A sí bloquean IP A.

## TSM-SEC-004

**Sin autenticación multifactor en una aplicación expuesta a Internet sin restricción de IP**

- **Categoría:** Seguridad / Autenticación
- **Gravedad:** P2
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/controllers/api_v1_controller.py
- **Líneas:** 989-1063 (api_login)
- **Evidencia técnica:** grep de mfa/totp/2fa en backend: 0 coincidencias. az containerapp show: ingress external=true, ipSecurityRestrictions=null.
- **Descripción:** Las cuentas con users.manage, roles.manage o production.lot.correct entran con usuario y contraseña (mínimo 8 caracteres, sin lista de contraseñas comprometidas) desde cualquier lugar.
- **Causa raíz:** Decisión de alcance: el login fue endurecido (scrypt, sesiones revocables, límites) pero no se añadió un segundo factor.
- **Impacto actual:** Una contraseña filtrada o reutilizada de un administrador da control total del sistema.
- **Impacto potencial:** Alteración de avances, usuarios y permisos; borrado lógico de datos.
- **Probabilidad:** Baja-media
- **Solución recomendada:** TOTP obligatorio para roles administrativos (pyotp, sin servicio externo) o, como alternativa inmediata, restringir el ingress a IPs conocidas para las rutas administrativas.
- **Complejidad:** Media
- **Esfuerzo estimado:** 3-5 días
- **Dependencias:** Decisión del dueño (TOTP para todos o sólo administradores).
- **Riesgo de aplicar la solución:** Medio: procedimiento de recuperación si se pierde el dispositivo.
- **Cómo verificar la corrección:** Un administrador no obtiene sesión sin el segundo factor; prueba automatizada.

## TSM-CODE-001

**Funciones con complejidad ciclomática extrema y controladores de más de 2.500 líneas**

- **Categoría:** Calidad de código
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/controllers/produccion_controller.py; backend/controllers/api_v1_controller.py; backend/services/packing_progress_service.py
- **Líneas:** produccion_controller.py:1792 (_importar_excel, CC 99); api_v1_controller.py:2035 (_build_photo_report, CC 89); packing_progress_service.py:227 (execute, CC 85); attendance_reporting.py:121 (CC 84); gestion_ot_controller.py:997 (CC 74)
- **Evidencia técnica:** radon cc: 1.846 bloques, media B (6,05), 20 funciones grado F (>40). ruff: 65 C901 (>15), 55 PLR0915. produccion_controller.py 3.030 líneas, api_v1_controller.py 2.547.
- **Descripción:** Las funciones que importan Excel, construyen reportes y registran avances son las más críticas del MES y las más difíciles de modificar sin regresiones.
- **Causa raíz:** Crecimiento por acumulación de reglas en la misma función.
- **Impacto actual:** Cambios lentos y riesgo de regresión; mitigado por ~2.000 pruebas.
- **Impacto potencial:** Errores de cálculo al modificar la importación o el registro de avance.
- **Probabilidad:** Media
- **Solución recomendada:** Refactor progresivo por extracción (parseo -> validación -> persistencia) cuando se toque cada función, con pruebas de caracterización previas. No reescribir.
- **Complejidad:** Alta
- **Esfuerzo estimado:** 2-4 semanas repartidas
- **Dependencias:** Pruebas de caracterización.
- **Riesgo de aplicar la solución:** Medio
- **Cómo verificar la corrección:** radon: ninguna función > 30 en los 5 archivos; suite verde.

## TSM-CODE-002

**Excepciones amplias, imports sin uso y BOM en archivos Python**

- **Categoría:** Calidad de código
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/ (varios)
- **Líneas:** documentos_seguimiento_controller.py:1 y models/documento_seguimiento.py:1 (BOM)
- **Evidencia técnica:** ruff --isolated: 65 F401, 1 F841, 0 nombres indefinidos; 50 BLE001 (except Exception), 7 B904, 5 B023. radon no puede parsear 2 archivos por U+FEFF.
- **Descripción:** La mayoría de los except amplios registran y devuelven 500 (patrón aceptable), pero ocultan la clase del error en el flujo. No hay linter en CI.
- **Causa raíz:** Sin ruff/flake8 configurado en el proyecto.
- **Impacto actual:** Bajo
- **Impacto potencial:** Errores silenciados; B023 puede capturar la variable de bucle equivocada.
- **Probabilidad:** Baja
- **Solución recomendada:** Añadir ruff (F, E9, B) al CI con base inicial; revisar los 5 B023.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** ruff check en CI en verde.

## TSM-CODE-003

**Frontend sin linter configurado**

- **Categoría:** Calidad de código
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** frontend/package.json
- **Líneas:** —
- **Evidencia técnica:** Sin eslint/biome en devDependencies; 5 comentarios eslint-disable huérfanos. TypeScript estricto: 0 'any', 0 @ts-ignore, typecheck en verde.
- **Descripción:** Las reglas de hooks de React (dependencias de efectos) no se verifican automáticamente.
- **Causa raíz:** Se confió en tsc y en las pruebas.
- **Impacto actual:** Bajo
- **Impacto potencial:** Efectos con dependencias incorrectas: datos obsoletos o bucles de peticiones.
- **Probabilidad:** Baja
- **Solución recomendada:** eslint con react-hooks (sólo reglas de hooks) en CI.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** npm run lint en CI.

## TSM-DB-001

**Fechas mezcladas: 133 columnas DateTime sin zona y 24 con zona; utc_now duplicado en 8 módulos**

- **Categoría:** Base de datos / Calidad
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/models/*.py; backend/services/auth_security_service.py; backend/services/auth_sessions.py
- **Líneas:** models/produccion.py:9-11 y equivalentes en asistencia, catalogo_ot, documento_seguimiento, notificacion, requerimiento
- **Evidencia técnica:** grep: 133 db.DateTime sin timezone=True, 24 con timezone=True; 8 definiciones de utc_now (unas devuelven UTC sin zona, otras con zona).
- **Descripción:** Dos convenciones conviven; el código compensa con _aware_utc y PLANT_UTC_OFFSET. El incidente histórico de las marcaciones corridas 13 horas muestra el costo de este tipo de mezcla.
- **Causa raíz:** Crecimiento incremental del esquema.
- **Impacto actual:** Ninguno conocido; riesgo de comparaciones naive/aware en código nuevo.
- **Impacto potencial:** Horas de tareo o asistencia desplazadas.
- **Probabilidad:** Baja-media en cambios futuros
- **Solución recomendada:** Un único utils/clock.py; documentar la convención (UTC sin zona en BD, conversión a hora de planta sólo en presentación) y una prueba que impida nuevas columnas fuera de la convención.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5 día (sin migrar columnas)
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** grep de 'def utc_now' = 1.

## TSM-DB-002

**Sin purga ni retención de tablas que crecen sin límite y guardan IP/agente de usuario**

- **Categoría:** Base de datos / Privacidad
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/models/auth_security.py; backend/models/order_progress_access.py; docs/DATA_RETENTION.md
- **Líneas:** —
- **Evidencia técnica:** grep de purge/prune/retention sobre auth_security_events, auth_sessions, order_progress_sessions y notificaciones: sin coincidencias. DATA_RETENTION.md propone plazos que no están implementados.
- **Descripción:** Eventos de login con IP y user-agent, sesiones revocadas y sesiones de invitado se acumulan indefinidamente.
- **Causa raíz:** No existe un proceso programado de mantenimiento.
- **Impacto actual:** Volumen bajo hoy.
- **Impacto potencial:** Retención de datos personales sin plazo (Ley 29733: evaluación legal) y crecimiento de tablas e índices.
- **Probabilidad:** Alta a largo plazo
- **Solución recomendada:** Script idempotente de purga (p. ej. eventos > 12 meses, sesiones revocadas > 30 días) ejecutado por un Container Apps Job o cron.

  Ejemplo:

  ```
  DELETE FROM auth_sessions WHERE revoked_at < now() - interval '30 days';
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 día
- **Dependencias:** Decisión de plazos por el dueño.
- **Riesgo de aplicar la solución:** Bajo con dry-run y respaldo.
- **Cómo verificar la corrección:** Conteos antes/después en una copia restaurada.

## TSM-DB-003

**Migraciones con limpieza de datos y downgrade sin vuelta atrás**

- **Categoría:** Base de datos / Migraciones
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/migrations/versions/20261201_0104_reportes_category.py
- **Líneas:** 26-39 (DELETE de duplicados), 55-60 (downgrade declarado irreversible)
- **Evidencia técnica:** upgrade() borra documentos 'planos' duplicados en 'otros'; el downgrade no puede separarlos. Otras con DELETE en upgrade: 0027, 0078, 0098 (permisos).
- **Descripción:** El rollback de esquema no devuelve los datos; la única vuelta atrás real es el respaldo.
- **Causa raíz:** Migraciones de datos de negocio mezcladas con DDL.
- **Impacto actual:** Bajo (afecta duplicados y permisos).
- **Impacto potencial:** Rollback fallido tras un despliegue malo sin respaldo previo.
- **Probabilidad:** Baja
- **Solución recomendada:** Exigir respaldo verificado antes de toda migración con DELETE (ya es práctica manual) y automatizarlo en el pipeline.
- **Complejidad:** Baja
- **Esfuerzo estimado:** Incluido en TSM-OPS-004
- **Dependencias:** TSM-OPS-004
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** El pipeline de migración falla si no existe respaldo de los últimos 30 minutos.

## TSM-DOC-001

**Documentación abundante pero contradictoria con el estado real**

- **Categoría:** Documentación
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** CLAUDE.md; infra/azure/main.bicep; docs/operations/CLOUD_READINESS_GAPS.md
- **Líneas:** main.bicep:1-5; CLOUD_READINESS_GAPS.md (fila de '20 pruebas fallando')
- **Evidencia técnica:** main.bicep dice 'TEMPLATE, NOT DEPLOYED' y producción está desplegada; CLAUDE.md fija como misión 'no implementar Tareo' cuando Tareo y Asistencia están en producción; CLOUD_READINESS_GAPS cita 20 pruebas fallando y la CI está en verde. Hay ~45 documentos en docs/ y 6 auditorías previas.
- **Descripción:** Un desarrollador nuevo no puede distinguir qué documento manda.
- **Causa raíz:** Documentos de fecha que no se archivan.
- **Impacto actual:** Dependencia del creador original para saber qué es vigente.
- **Impacto potencial:** Decisiones tomadas sobre información obsoleta.
- **Probabilidad:** Alta
- **Solución recomendada:** Un docs/README con 'vigente' vs 'histórico', mover auditorías antiguas a docs/history y una página de arquitectura actual con el despliegue real.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Revisión por un tercero que despliega en local sólo con la documentación.

## TSM-FE-001

**CSS de 1,07 MB (164 kB gzip); 208 kB sólo en Asistencia**

- **Categoría:** Frontend / Rendimiento
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO (tamaños) / PLAUSIBLE (CSS muerto o duplicado)
- **Archivo:** frontend/src/features/attendance/attendance.css (1.949 líneas), attendance-brand.css (1.251), orders.css (1.486)
- **Líneas:** —
- **Evidencia técnica:** vite build: AttendancePage.css 208 kB (29 kB gz), orders.css 96 kB, OrderDomainPage.css 82 kB, index.css 68 kB. CSS total 1.072.530 bytes.
- **Descripción:** Las hojas por módulo son grandes para lo que pintan; dos hojas de asistencia sugieren capas superpuestas de rediseños.
- **Causa raíz:** Rediseños sucesivos añadiendo reglas sin retirar las anteriores.
- **Impacto actual:** Bajo en escritorio; perceptible en celulares de planta con red móvil al abrir Asistencia.
- **Impacto potencial:** Mantenimiento visual difícil e inconsistencias.
- **Probabilidad:** Media
- **Solución recomendada:** Medir cobertura CSS en DevTools por pantalla y retirar reglas no usadas módulo a módulo.
- **Complejidad:** Media
- **Esfuerzo estimado:** 1-2 días por módulo
- **Dependencias:** Capturas de referencia para no romper el diseño aprobado.
- **Riesgo de aplicar la solución:** Medio (regresión visual).
- **Cómo verificar la corrección:** AttendancePage.css < 100 kB sin cambios visuales en capturas.

## TSM-FE-002

**Primer pintado a ~1,4 s en login y landing con ~600 ms sin actividad de red**

- **Categoría:** Frontend / Rendimiento
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO (medición) / PLAUSIBLE (causa)
- **Archivo:** frontend/src/features/auth/LoginPage.tsx; frontend/src/features/landing/LandingPage.tsx
- **Líneas:** —
- **Evidencia técnica:** Producción, carga en frío: landing TTFB 177 ms, DCL 420 ms, FCP=LCP 1.368 ms, CLS 0, 13 peticiones, 461 kB. Login: TTFB 221 ms, DCL 463 ms, FCP=LCP 1.396 ms, CLS 0. Todos los recursos del login terminan a los 807 ms; el primer pintado llega 590 ms después.
- **Descripción:** El pintado espera algo que no es red: probablemente una animación de entrada que arranca con opacidad 0, o un render diferido hasta /auth/me más el chunk perezoso.
- **Causa raíz:** Por confirmar con un perfil de rendimiento.
- **Impacto actual:** LCP dentro de 'bueno' (< 2,5 s) en escritorio; margen menor en celulares.
- **Impacto potencial:** LCP > 2,5 s en red móvil de planta.
- **Probabilidad:** Media
- **Solución recomendada:** Perfilar; si es la animación, pintar el contenido final visible y animar sólo elementos secundarios (respetando la preferencia de mantener animaciones).
- **Complejidad:** Baja
- **Esfuerzo estimado:** 0,5 día
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** FCP < 900 ms en la misma medición.

## TSM-OPS-007

**Límites de intentos y cachés en memoria del proceso**

- **Categoría:** Escalabilidad
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/app.py; docs/operations/CONCURRENCY.md
- **Líneas:** app.py:265-276, 314-315
- **Evidencia técnica:** RATELIMIT_STORAGE_URI=memory:// por defecto; CONCURRENCY.md enumera 7 cachés por proceso.
- **Descripción:** Correcto con un proceso; bloquea el escalado horizontal.
- **Causa raíz:** Simplicidad para un despliegue pequeño (decisión documentada).
- **Impacto actual:** Ninguno.
- **Impacto potencial:** Al escalar: límites multiplicados y fotos que tardan hasta 5 min en verse.
- **Probabilidad:** Sólo al escalar
- **Solución recomendada:** Redis compartido antes de subir réplicas (la readiness ya lo exige).
- **Complejidad:** Media
- **Esfuerzo estimado:** 1-2 días
- **Dependencias:** TSM-OPS-003
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** /health/ready sano con 2 réplicas y Redis.

## TSM-QA-002

**Sin medición de cobertura ni pruebas end-to-end en navegador**

- **Categoría:** Pruebas
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/requirements-dev.txt; frontend/package.json
- **Líneas:** —
- **Evidencia técnica:** Sin pytest-cov ni coverage de vitest; sin Playwright/Cypress. La CI ejecuta ~2.000 pruebas backend en PostgreSQL y 966 de frontend (jsdom).
- **Descripción:** No se sabe qué porcentaje de las rutas críticas está ejercitado y ningún flujo se prueba contra el build real en un navegador.
- **Causa raíz:** Prioridad en volumen de pruebas unitarias/integración.
- **Impacto actual:** Moderado: la suite es amplia.
- **Impacto potencial:** Regresiones de integración SPA-API no detectadas (contratos JSON).
- **Probabilidad:** Media
- **Solución recomendada:** Activar cobertura informativa (sin umbral al inicio) y 3-5 flujos Playwright: login, crear OT, importar PL, registrar avance, generar reporte.
- **Complejidad:** Media
- **Esfuerzo estimado:** 2-3 días
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Informe de cobertura en el run; job e2e verde.

## TSM-REPO-001

**Artefactos ajenos al producto versionados: perfil completo de Chrome, binario de 14 MB, parches y archivos basura**

- **Categoría:** Higiene del repositorio / Cadena de suministro
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .impeccable/review/chrome-qa-profile/ (246 archivos); .agents/skills/impeccable/scripts/bin/windows-x64/impeccable.exe; antigravity-claude-wip-before-recovery.patch; 'pace and navigation"'; test-diagram.png; output/
- **Líneas:** —
- **Evidencia técnica:** git ls-files: 3.066 archivos, de los cuales 1.317 en .impeccable/review y 399 en skills de agentes. El perfil incluye 'Login Data', 'Network/Cookies' e 'History'; se verificó (sólo conteo de filas, sin valores) que las tablas cookies y logins están vacías.
- **Descripción:** Más de la mitad del repositorio no es el producto. Un perfil de navegador versionado puede, en una próxima captura, contener sesiones de tsmcore.com.
- **Causa raíz:** Herramientas de diseño/QA escribiendo dentro del repositorio sin .gitignore.
- **Impacto actual:** Repositorio pesado y ruido en revisiones; sin secretos hoy.
- **Impacto potencial:** Fuga de cookies de sesión o credenciales en el historial.
- **Probabilidad:** Media
- **Solución recomendada:** Ignorar .impeccable/review/chrome-qa-profile/, output/ y binarios; retirar del índice (git rm --cached) con autorización; no reescribir historial salvo que aparezca un secreto.

  Ejemplo:

  ```
  .impeccable/review/chrome-qa-profile/
  output/
  *.exe
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 h
- **Dependencias:** Autorización del dueño.
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** git ls-files | grep chrome-qa-profile vacío.

## TSM-SEC-005

**Validación antes de autorización en /catalogo-ot/guardar**

- **Categoría:** Seguridad / Control de acceso
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/controllers/gestion_ot_controller.py
- **Líneas:** 64-74
- **Evidencia técnica:** Usuario sin permisos -> 400 (mensaje de validación) en lugar de 403. El permiso ot.create/ot.edit se comprueba después de validar el cuerpo.
- **Descripción:** Un usuario sin permiso recibe mensajes de validación de dominio; no puede guardar, pero conoce reglas internas.
- **Causa raíz:** El permiso depende de 'modo' (create/edit) que se extrae del cuerpo validado.
- **Impacto actual:** Divulgación menor; sin escritura.
- **Impacto potencial:** Bajo.
- **Probabilidad:** Baja
- **Solución recomendada:** Comprobar has_permission('ot.create') or has_permission('ot.edit') antes de validar; repetir la comprobación específica después.

  Ejemplo:

  ```
  if not (current_user.has_permission('ot.create') or current_user.has_permission('ot.edit')):
      return _validation_error('No tienes permiso para guardar esta OT.', 403)
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 h
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Usuario sin permisos -> 403 con cuerpo vacío o inválido.

## TSM-SEC-006

**Enlace de invitado a la OT: identificación por nombre de lista y alcance de datos amplio**

- **Categoría:** Seguridad / Privacidad
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/services/order_progress_access.py
- **Líneas:** 79-87 (settings devuelve el token), 112-118 (nonce en claro), 139-171 (start), 209-265 (detail)
- **Evidencia técnica:** Lectura de código: el acceso exige el enlace (token de 192 bits) y escribir un nombre que esté en la lista autorizada; el nombre no es secreto. El token se guarda en claro y la vista expone personal asignado, horas hombre, mensajes internos, historial e incidencias.
- **Descripción:** La seguridad real del enlace es el token; el nombre es identificación, no autenticación. Si el enlace se reenvía, quien lo recibe sólo necesita adivinar un nombre de la lista.
- **Causa raíz:** Diseño orientado a la comodidad del personal en campo (sin cuentas).
- **Impacto actual:** Aceptable para uso interno con vencimiento de 3 días y revocación; riesgo si se usa con clientes.
- **Impacto potencial:** Exposición de horas hombre, nombres y mensajes internos a terceros.
- **Probabilidad:** Baja
- **Solución recomendada:** Guardar sólo el hash del nonce (como ya se hace con las sesiones de invitado); limitar 'detail' a lo necesario o separar un perfil 'cliente' sin horas ni mensajes internos.
- **Complejidad:** Media
- **Esfuerzo estimado:** 1 día
- **Dependencias:** Decisión del dueño sobre quién recibe estos enlaces.
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** La tabla order_progress_links no contiene el nonce en claro; prueba del payload de detail por perfil.

## TSM-SEC-007

**Credencial de larga duración de ACR (usuario/contraseña) en GitHub**

- **Categoría:** Seguridad / Cadena de suministro
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .github/workflows/build-azure-staging.yml
- **Líneas:** 69-74
- **Evidencia técnica:** docker/login-action con secrets.ACR_USERNAME / ACR_PASSWORD.
- **Descripción:** La publicación de imágenes usa el usuario administrador del registro en lugar de identidad federada (OIDC).
- **Causa raíz:** Atajo inicial de despliegue.
- **Impacto actual:** Quien obtenga el secreto puede publicar una imagen ':v1' o con cualquier etiqueta.
- **Impacto potencial:** Imagen maliciosa en el registro (mitigado porque producción despliega por digest).
- **Probabilidad:** Baja
- **Solución recomendada:** azure/login con OIDC + az acr login, rol AcrPush; deshabilitar el usuario admin del ACR.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 2-4 h
- **Dependencias:** Permiso para crear la credencial federada en Azure.
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** El workflow publica sin ACR_PASSWORD; 'az acr show --query adminUserEnabled' = false.

## TSM-SEC-008

**Imágenes base sin fijar por digest y sin SBOM/procedencia**

- **Categoría:** Seguridad / Cadena de suministro
- **Gravedad:** P3
- **Estado de verificación:** CONFIRMADO
- **Archivo:** Dockerfile; .github/workflows/build-azure-staging.yml
- **Líneas:** Dockerfile:1,12; build-azure-staging.yml:89-90 (provenance: false, sbom: false)
- **Evidencia técnica:** FROM node:24-slim / FROM python:3.12-slim por etiqueta.
- **Descripción:** Cada build puede tomar una imagen base distinta; no queda inventario de componentes.
- **Causa raíz:** Ahorro de espacio en el ACR Basic (documentado en el workflow).
- **Impacto actual:** Builds no reproducibles a nivel de sistema operativo.
- **Impacto potencial:** Cambio silencioso de la base; dificultad para responder a un CVE del sistema base.
- **Probabilidad:** Baja
- **Solución recomendada:** Fijar FROM ...@sha256 (Dependabot ya actualiza Docker) y generar SBOM como artefacto del run (no en el registro).

  Ejemplo:

  ```python
  FROM python:3.12-slim@sha256:<digest>
  ```

- **Complejidad:** Baja
- **Esfuerzo estimado:** 1-2 h
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** docker build reproduce la misma base; artefacto sbom.json en el run.

## TSM-CODE-004

**Entorno virtual local desalineado con constraints.txt**

- **Categoría:** Dependencias
- **Gravedad:** P4
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .venv (raíz del repositorio principal)
- **Líneas:** —
- **Evidencia técnica:** pip freeze: psycopg2-binary 2.9.9 (fijado 2.9.13), SQLAlchemy 2.0.52 (2.0.54), Werkzeug 3.1.8 (3.1.9).
- **Descripción:** Las pruebas locales no corren con las mismas versiones que la imagen.
- **Causa raíz:** Actualizaciones de constraints sin reinstalar el venv.
- **Impacto actual:** Bajo
- **Impacto potencial:** Diferencias local/producción como la de SQLAlchemy 2.1 del 24/09.
- **Probabilidad:** Baja
- **Solución recomendada:** pip install -r requirements-dev.txt -c constraints.txt en el venv local.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 5 min
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** pip freeze coincide con constraints.

## TSM-FE-003

**Cuatro paquetes de fuentes declarados y sin uso**

- **Categoría:** Frontend / Dependencias
- **Gravedad:** P4
- **Estado de verificación:** CONFIRMADO
- **Archivo:** frontend/package.json
- **Líneas:** 15-21
- **Evidencia técnica:** @fontsource/archivo, dm-mono, outfit y space-grotesk no se importan en src (fuera de previews). En uso: figtree, manrope, barlow-condensed.
- **Descripción:** Dependencias muertas que se instalan en cada build.
- **Causa raíz:** Exploraciones de diseño.
- **Impacto actual:** Mínimo (no entran en el bundle).
- **Impacto potencial:** Ruido en auditorías de dependencias.
- **Probabilidad:** -
- **Solución recomendada:** Retirar los cuatro paquetes.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 15 min
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** npm run build igual.

## TSM-FE-004

**Tablas sin virtualización**

- **Categoría:** Frontend / Escalabilidad
- **Gravedad:** P4
- **Estado de verificación:** RIESGO_POTENCIAL
- **Archivo:** frontend/src/features/orders/OrdersPage.tsx; production/components/*
- **Líneas:** —
- **Evidencia técnica:** grep de virtualización: 0. Las listas se renderizan completas.
- **Descripción:** Con cientos de filas es adecuado; con miles (historial de varios años) el render y la memoria crecerán linealmente.
- **Causa raíz:** Volumen actual bajo.
- **Impacto actual:** Ninguno medido.
- **Impacto potencial:** Lentitud en celulares con listas > 2.000 filas.
- **Probabilidad:** Baja a 12 meses
- **Solución recomendada:** Paginación en servidor primero; virtualizar sólo la lista que lo necesite.
- **Complejidad:** Media
- **Esfuerzo estimado:** Según pantalla
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Prueba con 5.000 OT sintéticas en local.

## TSM-MES-001

**Porcentajes calculados en Decimal y servidos como float; un read model calcula en float**

- **Categoría:** Lógica de negocio
- **Gravedad:** P4
- **Estado de verificación:** CONFIRMADO (código) / sin discrepancia observada
- **Archivo:** backend/read_models/production_order_read_model.py; backend/services/packing_progress_service.py
- **Líneas:** production_order_read_model.py:47-53; packing_progress_service.py:71-82
- **Evidencia técnica:** production_progress y packing_progress calculan en Decimal y convierten a float al serializar; production_order_read_model usa float(completed)/float(quantity) con round(...,1).
- **Descripción:** Dos caminos de cálculo pueden diferir en el último decimal mostrado para el mismo avance.
- **Causa raíz:** Read model escrito antes de la utilidad común.
- **Impacto actual:** No observado.
- **Impacto potencial:** Un 99,95 % mostrado como 100,0 % en una pantalla y 99,9 % en otra.
- **Probabilidad:** Baja
- **Solución recomendada:** Reusar la utilidad Decimal común y redondear sólo en presentación con ROUND_HALF_UP explícito.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 2 h
- **Dependencias:** —
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** Prueba con cantidades 1999/2000 en ambos caminos.

## TSM-OPS-008

**Etiqueta mutable ':v1' publicada junto a la etiqueta por commit**

- **Categoría:** DevOps
- **Gravedad:** P4
- **Estado de verificación:** CONFIRMADO
- **Archivo:** .github/workflows/build-azure-staging.yml
- **Líneas:** 91-93
- **Evidencia técnica:** tags: sha-<commit> y v1.
- **Descripción:** Mitigado: producción despliega por digest. ':v1' sólo sirve para confundir.
- **Causa raíz:** Compatibilidad con el procedimiento anterior.
- **Impacto actual:** Mínimo
- **Impacto potencial:** Desplegar por error la imagen equivocada si alguien usa la etiqueta.
- **Probabilidad:** Baja
- **Solución recomendada:** Retirar ':v1' cuando el despliegue por pipeline (TSM-OPS-004) esté activo.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 15 min
- **Dependencias:** TSM-OPS-004
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** El registro sólo recibe etiquetas sha-*.

## TSM-PERF-001

**Techo de capacidad por CPU (0,75 vCPU) y login con scrypt**

- **Categoría:** Rendimiento
- **Gravedad:** P4
- **Estado de verificación:** PLAUSIBLE (evidencia histórica del 2026-09-26, no re-medida)
- **Archivo:** (infraestructura) Container App
- **Líneas:** —
- **Evidencia técnica:** Prueba de carga local con la imagen de producción y límites de Azure (registro operativo del 26/09/2026): 10 usuarios p50 20 ms, p95 0,22 s; 30 usuarios agresivos p95 2,6 s con CPU al tope; 10 logins simultáneos ~5 s.
- **Descripción:** Holgado para el uso actual (~10 usuarios); un cambio de turno con muchos logins simultáneos es el escenario más lento.
- **Causa raíz:** CPU fraccional y un proceso.
- **Impacto actual:** Aceptable
- **Impacto potencial:** Lentitud con > 25 usuarios activos.
- **Probabilidad:** Baja hoy
- **Solución recomendada:** Subir a 1-2 vCPU antes de crecer; repetir la prueba de carga en staging.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 h + prueba
- **Dependencias:** TSM-OPS-001
- **Riesgo de aplicar la solución:** Bajo (costo).
- **Cómo verificar la corrección:** p95 < 1 s con 30 usuarios en prueba controlada.

## TSM-SEC-009

**Divulgación menor: cabecera 'server: gunicorn' y /health público con estado de esquema**

- **Categoría:** Seguridad / Configuración
- **Gravedad:** P4
- **Estado de verificación:** CONFIRMADO
- **Archivo:** backend/app.py
- **Líneas:** 439-490
- **Evidencia técnica:** curl a producción: 'server: gunicorn'. /health responde schema y, en fallo, un código de razón de BD.
- **Descripción:** Información de huella del servidor y del estado interno accesible sin sesión.
- **Causa raíz:** Valores por defecto de gunicorn; sonda pública necesaria para Azure.
- **Impacto actual:** Mínimo.
- **Impacto potencial:** Facilita reconocimiento.
- **Probabilidad:** Baja
- **Solución recomendada:** Ocultar 'server' en gunicorn.conf.py; dejar /health/ready con cuerpo mínimo para usuarios no autenticados.
- **Complejidad:** Baja
- **Esfuerzo estimado:** 1 h
- **Dependencias:** No romper las sondas de Azure.
- **Riesgo de aplicar la solución:** Bajo
- **Cómo verificar la corrección:** curl -I sin cabecera server.
