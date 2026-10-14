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
