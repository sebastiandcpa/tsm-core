# Entrega del MES operativo — 14 de octubre de 2026

El propietario autorizó commit, push y despliegue en Azure y Docker después de
las revisiones del [backend](BACKEND_PILOT_REVIEW_2026-10-14.md) y del
[MES general](MES_BACKEND_REVIEW_2026-10-14.md). Esas revisiones describen su
momento de comprobación local; esta entrega continúa la integración y publicación.

Se incluyen los cambios de aplicación existentes en la rama
`redesign/erp-plant-ui`: navegación y formularios, tareo por hojas e historial,
interfaz de planta, documentación y las correcciones revisadas del backend.
Los respaldos privados, credenciales, capturas y archivos temporales se conservan
fuera del commit y del contexto Docker.

## Alcance confirmado

Calidad, planeamiento y almacén siguen como bases futuras. No condicionan el
MES actual. El despacho manual se ofrece en OT → Fechas, sólo a quienes tengan
`ot.dispatch` (Producción Oficina y administración). Con PL activo se exige el
100% de fabricación; sin PL se admite una fecha histórica sin generar avances.
Las correcciones exigen motivo y conservan auditoría. La fecha real no admite
futuro; la planificación de despacho conserva su campo independiente.

## Verificación y publicación

- Pruebas del formulario: siete aprobadas, incluyendo rechazo por permisos y
  fabricación incompleta, conflictos de versión, corrección, doble envío y
  recuperación sin perder el borrador. Detalle de OT: 75 aprobadas.
- Revisión visual del formulario con datos sintéticos en escritorio y móvil.
- El push dispara `build-azure-staging.yml`: suite frontend, cuatro grupos
  PostgreSQL, migraciones desde vacío y desde el esquema previo, auditoría de
  dependencias, búsqueda de secretos y arranque Linux/Gunicorn. Una imagen sólo
  se publica si estos controles pasan sobre ese commit.
- Imagen de ACR por digest inmutable; la misma imagen se usa en Azure y Docker.
- Respaldo PostgreSQL privado y restauración aislada antes de migrar el destino.
  Azure Burstable no admite respaldo manual bajo demanda; se utiliza un volcado
  lógico además de la retención automática de siete días existente.
- Migraciones pendientes 0092–0095 aditivas; sin reconstruir tablas existentes
  ni eliminar datos. 0094 exige que los usuarios vuelvan a iniciar sesión.
- Comprobación final de readiness, esquema 0095, revisión activa y archivos web
  idénticos a los de la imagen. Rollback por imagen anterior, sin downgrade SQL.

La instalación existente mantiene una réplica y un proceso. El backend incorpora
las protecciones de escalado; aumentar procesos o réplicas requiere Redis
compartido, presupuesto de conexiones y medición de carga. Esta entrega no
declara capacidad ilimitada ni provisiona servicios adicionales por suposición.

El estado de cada publicación, su digest y el commit se registran en el
artefacto `image-record` del run de GitHub. El recibo local de despliegue y los
datos agregados de respaldo/restauración quedan en
`output/mes-release-2026-10-14/`; nunca contienen contraseñas ni filas de negocio.
Una preparación documentada no equivale a un despliegue aprobado: el resultado
final se informa después de comprobar la revisión realmente activa.

## Evidencia de integración de esta entrega

La primera ejecución remota `38638393129` aprobó frontend y tres grupos del
backend; el cuarto detectó un lote con 501 parámetros en la lectura de rutas
congeladas. Se corrigieron las lecturas de componentes, pesos y propiedad de
rutas para usar lotes de hasta 500, conservando el alcance de la consulta y
la caché de la petición. La regresión explícita conserva 1.001 identificadores
sin depender de la recolección de objetos del ORM. Las pruebas de rendimiento,
avance y alcance de consultas aprobaron **34 casos** después de la corrección.
La entrega requiere una nueva ejecución completa sobre el commit corregido.

Comprobaciones reales completadas antes de publicar:

- Respaldo privado de Azure restaurado en una base aislada: 96 tablas y 7.703
  filas. Upgrade 0091→0095 con la imagen Linux, sin cambios en las filas de
  negocio por comparación de hash; sólo cambian revisión y permisos previstos.
  Preflight de solo lectura: siete conteos de defectos en cero.
- PostgreSQL de Docker local recuperado conservando su volumen; su respaldo
  independiente también se restauró correctamente. No se mezcla con Azure.
- Dos contenedores Linux/Gunicorn, dos procesos cada uno, Redis compartido y
  PostgreSQL sintético: cookies entre réplicas, visibilidad de despacho,
  conflicto de versión, revocación de logout y presupuesto de login compartido
  aprobados. Es una prueba de integración, no una medición de capacidad.
- Las cuatro carpetas Drive configuradas son accesibles y permiten añadir
  contenido. La comprobación consultó metadatos sin crear ni modificar archivos.
- Plantilla Bicep compilada. El linter advierte sobre el valor predeterminado
  `memory://` de un parámetro seguro; ese valor no contiene credenciales.

La imagen de estas comprobaciones procede de un archivo Git del commit,
sin archivos privados ni trabajo temporal en el contexto de construcción.
Los registros agregados seleccionados se incluyen en `output/mes-release-2026-10-14/`.

## Entrega activada y verificada

Verificación final: **2026-10-14 21:47 UTC** (16:47, Lima).

- Código de aplicación: [`be6663781b0566af2638b64a29ba97234bc39a3a`](https://github.com/sebastiandcpa/tsm-core/commit/be6663781b0566af2638b64a29ba97234bc39a3a).
- [Validación completa y publicación aprobadas](https://github.com/sebastiandcpa/tsm-core/actions/runs/38640244444):
  **860 pruebas frontend y 1.779 backend aprobadas**. Una prueba de compatibilidad
  histórica V4 se omite al no disponer de su base específica. Las migraciones
  desde vacío, upgrade sembrado, auditorías de dependencias/secretos y arranque
  Linux/Gunicorn también aprobaron.
- Imagen inmutable, idéntica en Azure y Docker:
  `tsmcoreac2026.azurecr.io/tsm-core@sha256:daacd72cdd43c752cb2ea1e75698bf488d54e6ac0afb0aac057f2f7f772c0bbd`.
- Azure: [`https://app.tsmcore.com`](https://app.tsmcore.com), revisión
  `tsm-core-stg--rbe66637`, saludable, una réplica y 100% del tráfico.
- Docker local: [`http://127.0.0.1:8000`](http://127.0.0.1:8000), misma imagen,
  con su PostgreSQL independiente. Conserva el laboratorio existente, sin OT
  cargadas ni credenciales Drive de producción; no comparte los datos de Azure.
- Ambas bases actualizadas a `20261014_0095`. Preflight de solo lectura en cada
  destino: esquema completo y siete conteos de defectos en cero.
- Respaldo reciente de Azure restaurado y actualizado **con la imagen publicada**:
  96 tablas y 7.703 filas previas, sin alteración de filas de negocio por hash.
  El respaldo local Docker también se restauró. Los archivos privados permanecen
  en `backups/`, excluidos de Git y del contexto Docker.
- `/health/live`, `/health/ready`, página de login y rechazo de OT sin sesión
  comprobados en ambos destinos. HTML y archivos de aplicación/despacho
  coinciden por SHA-256 con la imagen. Consumidor de fotografías de la nueva
  revisión Azure activo, último ciclo sin errores.
- Regla temporal de acceso PostgreSQL retirada; contenedores de prueba
  eliminados y clúster aislado de restauración detenido. Los servicios de
  aplicación y su PostgreSQL local siguen funcionando.

**Los usuarios deben volver a iniciar sesión**: los cookies anteriores no
tienen la nueva vinculación revocable de seguridad.

El recibo de despliegue, la imagen aprobada, el ensayo final y los resúmenes
agregados quedan versionados en `output/mes-release-2026-10-14/`. El commit de
cierre sólo añade documentación y recibos; el código desplegado y probado sigue
siendo `be66637`. La instalación mantiene una réplica; la prueba con Redis y
varios procesos acredita coordinación, no sustituye una medición de carga ni
activa autoscaling adicional. Las pruebas funcionales de escritura usan datos
sintéticos. No se inventaron avances o fechas históricas ni se enviaron archivos
de negocio a Drive como parte de la verificación.
