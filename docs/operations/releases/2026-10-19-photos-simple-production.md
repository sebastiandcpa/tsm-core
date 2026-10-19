# Publicación verificada — 19 de octubre de 2026

Se publicaron Producción simple, el espacio de Fotografías de planta con destino manual y paginación de ocho fotos, y las mejoras de Reporte fotográfico, incluidos los seis datos editables y el controlador de impresión de Guardar PDF.

## Versión y validación

- Rama: `redesign/erp-plant-ui`.
- Commit de aplicación desplegado: `2c7bfb37cb960ac8bac74e149ca487fe4f37f570`.
- Imagen inmutable: `tsmcoreac2026.azurecr.io/tsm-core@sha256:8eda1fd1cf404d6a57d45cbcb0131141db8448f4aab91d0c1f97fc55b7a9c706`.
- [Validación y publicación de GitHub](https://github.com/sebastiandcpa/tsm-core/actions/runs/39316526767): 900 pruebas frontend y 1.828 backend correctas; compilación, migraciones desde cero y con datos previos, auditorías, detección de secretos y arranque del contenedor correctos.
- Durante la validación se corrigieron la animación del historial contraria a la política del proyecto, el límite de la prueba integral del editor y expectativas antiguas del contrato de OT y de la revisión actual del esquema.

## Bases de datos

Ambas bases, Azure y Docker local, pasaron de `20261014_0095` a `20261019_0097` mediante Alembic ejecutado dentro de la imagen aprobada. Las migraciones `0096` y `0097` añaden las tablas de producción simple y de destinos manuales de fotografías. Los conteos comprobados de los datos existentes se conservaron.

Se generaron respaldos custom de PostgreSQL antes de migrar, se verificaron sus índices y se cifraron con Windows DPAPI para el usuario local. La copia de Azure se restauró y migró primero en una base local temporal; sus conteos y revisión coincidieron con el origen. La base temporal se eliminó tras la comprobación. Los respaldos cifrados permanecen en `backups/release-photo-report-2026-10-19/`, fuera de Git.

## Despliegue comprobado

| Destino | Resultado |
| --- | --- |
| [Azure](https://app.tsmcore.com) | Revisión `tsm-core-stg--r2c7bfb3` saludable y lista, con el 100 % del tráfico en la revisión más reciente |
| [Docker local](http://127.0.0.1:8000) | `tsm-core-repo-web-1` recreado con la misma imagen y estado healthy |

En ambos destinos respondieron correctamente `/health/live`, `/health`, `/login`, `/labor/photos` y la ruta SPA de reporte. `/health` devolvió `schema: current`. Se compararon por SHA-256 veinte recursos del frontend servido con los extraídos de la imagen aprobada, incluidos los módulos de fotos, reportes, producción y el script externo de impresión. Se preservaron la configuración existente, secretos y escala.

El diálogo nativo de impresión y el acabado visual final no se comprobaron en navegador: el acceso CUA estaba desactivado en Work. La verificación HTTP, de esquema e integridad de recursos no sustituye esa comprobación visual.

## Retorno a la aplicación anterior

Imagen Azure anterior: `tsmcoreac2026.azurecr.io/tsm-core@sha256:e3e87348a6c93a4623ef2daa2dd8092d9639de77225429dbecbaccadfa752a98`.

Docker conserva la imagen anterior como `tsm-core-api:before-photo-20261019`. Un retorno de aplicación debe conservar las migraciones aditivas; no se ejecutó ni se automatizó un downgrade de base de datos.

Los recibos operativos locales están en `output/release-photo-report-2026-10-19/`; no contienen un cambio de configuración de producción y no se incluyen en Git. Las vistas locales simuladas se mantienen fuera de los commits de producto.
