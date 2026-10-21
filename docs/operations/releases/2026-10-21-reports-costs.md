# Despliegue de informes y accesos - 21 de octubre de 2026

Despliegue terminado a las 10:06 de Lima. Azure y Docker local ejecutan la
imagen del commit `557ea953c88e47b745d8c35e6e286555aa8c20ac` y ambas bases
quedaron en `20261020_0098`.

## Imagen y verificaciones

- [CI y publicación aprobados](https://github.com/sebastiandcpa/tsm-core/actions/runs/39618731399).
- Frontend: 97 archivos, 915 pruebas aprobadas, tipos y compilación correctos.
- Backend sobre PostgreSQL 16: 1.873 pruebas aprobadas; una prueba opcional
  de restauración histórica V4 omitida por no disponer de su base específica.
- Migraciones desde una base vacía y desde datos sembrados, auditorías de
  dependencias, detección de secretos y arranque del contenedor aprobados en CI.
- Imagen publicada y descargada por digest; se comprobaron las etiquetas
  de commit, revisión de esquema y ejecución de verificación.

```text
tsmcoreac2026.azurecr.io/tsm-core@sha256:ef9b0113542067355c04b15371ab09750d57880cfd61cabead1ed7f1136c1a52
```

## Bases y permisos

Antes de migrar se obtuvieron respaldos consistentes de las dos bases,
usando una instantánea de PostgreSQL. Ambos se restauraron en bases
desechables y coincidieron los hashes de los datos comprobados. Se ensayó
la migración sobre esas restauraciones y se verificó la matriz de permisos.

Los respaldos quedaron cifrados con Windows DPAPI para el usuario local en
`backups/release-reports-2026-10-21/`. No se publicaron volcados ni secretos.
Las bases desechables del ensayo se eliminaron al completar la verificación.

La actualización real de `0097` a `0098` terminó correctamente en ambos
destinos. Los hashes de las tablas de negocio comprobadas y las asignaciones
de usuarios conservaron sus valores entre la lectura anterior y posterior a
la migración. El cambio modifica el catálogo de roles y permisos.

Se comprobó en cada base:

- Solo `administrador_sistema` y `produccion_oficina` tienen generación de informes.
- Comercial carece de permisos de HH y costos.
- `costos_presupuestos` tiene los accesos de Comercial más la consulta de HH
  en Dashboard y costos/HH en el detalle de OT.
- El nuevo rol no configura jornales ni corrige horas. No se reasignaron
  usuarios automáticamente; su asignación corresponde a Administración.

La política completa está en [report-cost-access.md](../../report-cost-access.md).

## Activación y comprobación pública

Azure quedó en la revisión `tsm-core-stg--r557ea95`, saludable, con el 100 %
del tráfico. Docker local recreó únicamente el servicio web usando la misma
imagen publicada y conservó su base y configuración.

En [app.tsmcore.com](https://app.tsmcore.com) y `http://127.0.0.1:8000`:

- `/health/live` y `/health` responden correctamente; el esquema es `current`.
- El selector de informes y las rutas de avance fotográfico, producción y
  el reporte por proceso responden 200 para la OT `2026-0138`.
- Se verificaron por hash 17 archivos publicados del frontend en cada destino,
  incluidos los módulos nuevos de informes y Dashboard.
- La consulta de OTs requiere autenticación; una sesión anónima no recibe datos.

Los registros privados de ejecución y el recibo final se conservan en
`output/release-reports-2026-10-21/`, fuera de este commit.

## Referencias de recuperación

La imagen anterior de Azure es:

```text
tsmcoreac2026.azurecr.io/tsm-core@sha256:8eda1fd1cf404d6a57d45cbcb0131141db8448f4aab91d0c1f97fc55b7a9c706
```

En Docker se conservó también la etiqueta local
`tsm-core:rollback-reports-20261021`. Un rollback de imagen conserva la base
migrada; no se ejecuta `downgrade` como parte de ese procedimiento. La imagen
anterior recupera el comportamiento anterior de la aplicación, por lo que
también requiere revisar los accesos funcionales correspondientes.

Preparación previa: [registro del 20 de octubre](2026-10-20-reports-costs.md).
