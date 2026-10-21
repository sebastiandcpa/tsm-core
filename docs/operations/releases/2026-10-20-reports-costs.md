# Preparación de informes y accesos — 20 de octubre de 2026

Este registro prepara el commit y el despliegue. No registra un despliegue
real ni una migración aplicada en Azure o en la base del Docker habitual.

El despliegue posterior quedó registrado en
[el acta del 21 de octubre](2026-10-21-reports-costs.md).

## Contenido

- Tres familias de informes: fabricación por proceso, avance fotográfico y
  producción sin fotos. Los formatos existentes conservan su URL.
- Correcciones de encabezados, selecciones fotográficas y edición compacta.
- Generación limitada a Administrador del sistema y Producción Oficina.
- Comercial sin consulta de HH ni costos. Nuevo rol `costos_presupuestos`
  con los accesos de Comercial más HH/costos en Dashboard y detalle de OT,
  sin corregir tareo ni editar jornales. Alcance en
  [report-cost-access.md](../../report-cost-access.md).
- Migración `20261020_0098`, posterior a `20261019_0097`. Actualiza los roles
  existentes y crea el nuevo rol; no reasigna usuarios ni cambia datos de
  producción, tarifas o costos registrados.

## Preparación comprobada

La evidencia local está en `output/release-readiness-2026-10-20/` y queda fuera
del commit. La imagen se construye desde una copia del índice Git, sin la demo,
archivos temporales, secretos ni cambios ajenos pendientes.

- Migración completa desde una base vacía de PostgreSQL hasta `0098`.
- Actualización con datos sintéticos desde `0078`, pasando por `0097`, hasta
  `0098`; hashes de diez tablas de negocio y asignaciones de usuarios iguales
  antes y después de `0098`. Repetir `upgrade` conserva esos datos.
- Verificación del esquema migrado: 106 tablas y 51 lecturas de API tanto en
  la base vacía como en la actualizada.
- Imagen Docker final con PostgreSQL 16: migración, salud `current`, rutas de
  las tres familias, cuatro fuentes del documento, usuario sin privilegios
  y consumidor de la cola fotográfica iniciados correctamente.
- Frontend completo: 915 casos cubiertos; cinco agotaron inicialmente el
  límite de cinco segundos y pasaron en el reintento dirigido con 15 segundos.
  CI conserva sus aserciones y usa ese margen con dos workers.
- Backend: 1.873 casos distintos verificados entre la ejecución general en
  SQLite sobre Linux y los reintentos. Las 15 incidencias iniciales quedaron
  resueltas y comprobadas: 14 en PostgreSQL y la protección de migraciones
  antiguas en el repositorio con Git disponible.
- PostgreSQL 16: 330 pruebas dirigidas aprobadas, incluidas las 17 que
  requieren ese motor para bloqueos y concurrencia. Docker Desktop se cerró
  durante una corrida; se recuperó el XML del grupo terminado y el grupo
  interrumpido se repitió completo en una base desechable nueva.
- Los 62 pins del contenedor coinciden con `constraints.txt`.
- Auditorías de dependencias Python y npm sin vulnerabilidades conocidas y
  análisis del diff preparado sin secretos detectados.
- Bicep compila; conserva el aviso previo sobre el valor no confidencial
  `memory://` del parámetro seguro de límites. No se aprovisionó infraestructura.

El resumen comprobable está en `validation-summary.json`; los archivos de
ese directorio conservan los resultados de cada ejecución y reintento. Las
comprobaciones interrumpidas o anteriores a la actualización de dependencias
no acreditan la imagen final.

La prueba opcional sobre una restauración histórica V4 no se ejecutó: requiere
su propia `V4_COMPAT_DATABASE_URL`. La suite general de 1.874 casos dejó solo
esa comprobación sin cubrir después de los reintentos y las pruebas de
PostgreSQL. La suite completa en PostgreSQL se ejecutará en CI al publicar
el commit; las 330 pruebas dirigidas locales no sustituyen esa verificación.

## Dependencias actualizadas para publicar

Se actualizan Pillow a `13.0.0`, certifi a `2026.10.19` y Vite mediante su
lockfile. ExcelJS mantiene su versión; un override acotado fija uuid en
`11.1.1`. Se comprobó la escritura y lectura de un archivo XLSX con el cambio.

Referencias de mantenimiento:
[Pillow 13.0.0](https://pillow.readthedocs.io/en/stable/releasenotes/13.0.0.html),
[certifi](https://github.com/certifi/python-certifi/security/advisories/GHSA-6q48-6c7w-9gw2),
[herramientas de Vite](https://github.com/advisories/GHSA-587h-7wmj-h5pm).

## Estado previo de los destinos — consulta de solo lectura

Azure (`tsm-core-stg`, grupo `rg-tsm-core-stg`) y Docker local están en
`20261019_0097`; ambos necesitan `0098`. En los dos destinos se comprobó que
la configuración de migración apunta a la misma base que la aplicación.
Los accesos nuevos todavía no están activos allí.

La imagen anterior de Azure quedó registrada como referencia de rollback:

```text
tsmcoreac2026.azurecr.io/tsm-core@sha256:8eda1fd1cf404d6a57d45cbcb0131141db8448f4aab91d0c1f97fc55b7a9c706
```

## Orden de despliegue

1. Confirmar el commit y ejecutar el workflow de construcción sobre ese mismo
   commit. La rama actual `redesign/erp-plant-ui` ya activa
   `build-azure-staging.yml` al hacer push. La publicación exige las
   verificaciones de `ci.yml`; el despliegue de Azure sigue siendo manual.
2. Conservar la imagen activa y obtener un respaldo verificado de cada base.
   No sustituir la base ni restaurar una copia de prueba sobre producción.
3. Ejecutar `python -m flask db upgrade` desde `/app/backend` **con la nueva
   imagen**, una vez por base: Azure y Docker local. Usar los secretos
   existentes del destino correcto y verificar la conexión antes de migrar.
   La imagen anterior no contiene `0098`.
4. Confirmar `alembic_version = 20261020_0098`, que los únicos roles con
   `reports.generate` son `administrador_sistema` y `produccion_oficina`, y
   que Comercial carece de HH/costos. No activar la imagen nueva si falta
   alguna de estas comprobaciones.
5. Activar en Azure el digest publicado del commit verificado; para Docker
   local, recrear únicamente el servicio web con la imagen nueva y conservar
   la base existente. Los comandos del flujo están en
   [IMAGE_RELEASES.md](../IMAGE_RELEASES.md).
6. Comprobar `/health/live` y `/health` con `schema: current`; iniciar una
   sesión nueva y revisar generación de informes y HH con los roles afectados.
   Asignar el nuevo rol solo a las personas que corresponda desde Administración.

La imagen local de validación se llama `tsm-core:reports-ready-20261020`.
No está publicada en el registro de Azure ni representa un commit todavía.
El identificador local de la imagen y sus resultados están en `docker-smoke.json`.

Para volver atrás, restaurar la imagen anterior manteniendo la base migrada.
No ejecutar `downgrade` como parte de un rollback de imagen: devolvería a
Comercial permisos retirados y el nuevo rol podría tener usuarios asignados.
