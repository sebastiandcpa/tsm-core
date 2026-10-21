# Informes, Comercial y Costos y presupuestos

Política acordada el 20 de octubre de 2026. El catálogo canónico está en
`backend/utils/rbac_catalog.py` y la actualización de instalaciones existentes
en la migración `20261020_0098`.

| Capacidad | Administrador del sistema | Producción Oficina | Comercial | Costos y presupuestos |
| --- | --- | --- | --- | --- |
| Consultar y exportar informes existentes | Sí | Sí | Sí | Sí |
| Generar informes por proceso, de avance y de producción | Sí | Sí | No | No |
| Consultar HH y costos en Dashboard y detalle de OT | Sí | HH de Dashboard, sin costos | No | Sí |
| Abrir el tareo global | Sí | No | No | No |
| Corregir horas y configurar jornales | Sí | No | No | No |

`costos_presupuestos` replica los accesos de Comercial y añade únicamente
`dashboard.labor.view` y `production.labor_cost.view`. No administra usuarios,
no edita jornales, no revaloriza registros anteriores ni corrige tareos. El
alcance amplio de mantenimiento de tarifas planteado inicialmente no forma
parte de este cambio.

`dashboard.labor.view` separa la consulta agregada de HH de la edición del tareo.
La migración conserva esta consulta para los demás roles que ya veían el
Dashboard y la retira de Comercial. Las respuestas sin acceso omiten los
costos, vacían los gráficos de HH y devuelven nulos en las cifras de horas,
personal y días efectivos. La redacción usa una copia para conservar intacta
la caché compartida con los roles autorizados.

Los permisos se suman cuando un usuario tiene varios roles. Comercial junto
con Producción Oficina puede generar informes por el segundo rol; Comercial
junto con Costos y presupuestos puede consultar HH y costos por el segundo.
Los usuarios actuales de Comercial no se reasignan automáticamente al nuevo
rol. Un administrador puede seleccionarlo desde Administración después de
aplicar la migración.

La migración es idempotente. No cambia horas, tarifas ni costos registrados.
Su reversión exige reasignar primero a los usuarios del nuevo rol para evitar
que pierdan silenciosamente sus accesos. Preparar y verificar la migración no
implica que se haya aplicado en producción.
