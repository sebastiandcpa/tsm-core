# Base histórica de tareo desde Excel

La pantalla `/labor/history` recibe archivos `.xlsm` y `.xlsx`, permite elegir cada hoja y relacionar sus columnas, y presenta una revisión antes de importar. El acceso está en **Tareo → Base histórica · Excel**. Admite hasta 25 MB, 60 hojas, 100 columnas y 100 000 filas entre todas las hojas. Cada hoja se revisa y confirma por separado; no se exige copiar la base a una plantilla.

## Flujo

1. Seleccionar el archivo original. Se conserva completo y se identifica por SHA-256; sus macros nunca se ejecutan.
2. Elegir la hoja y una fila de encabezados entre las primeras 30. La sugerencia de columnas es editable.
3. Relacionar fecha, código o nombre del trabajador, OT o centro de costo, y horas o costo. Proceso, tipo de hora y puesto son opcionales; no se deducen del directorio.
4. Si se relaciona costo, confirmar si representa el importe de la fila o una tarifa por hora, y su moneda (PEN o USD). La tarifa histórica se multiplica por las horas de origen, sin recargos ni jornales actuales. Un cero explícito se conserva; una celda vacía sigue sin costo.
5. Revisar filas, período, horas leídas, horas listas, importe conocido y pendientes. Marcar la revisión y confirmar exclusivamente las filas listas.

La importación alimenta un libro histórico separado. No crea horarios, tramos diarios, asistencia, evidencias fotográficas ni costos oficiales. Los reportes actuales del tareo diario siguen consultando su origen actual; todavía no consolidan este libro. Esta separación evita sumar dos veces las horas del histórico y las capturas diarias. La pantalla permite consultar las filas históricas importadas y sus pendientes.

## Coincidencias y corrección

Los códigos se conservan como texto, incluidos ceros iniciales y formatos numéricos de Excel como `000`. Se busca el código exacto; cuando no hay código se requiere un nombre normalizado único. Un código conocido con nombre distinto queda pendiente. Se permite personal inactivo y OTs históricas; no se cambian sus estados.

Fechas inválidas, horas negativas o superiores a 24 por fila, decimales no admitidos, trabajadores o destinos desconocidos y fórmulas con errores o sin resultado guardado quedan pendientes. El servidor lee resultados guardados de fórmulas; no las recalcula. Abrir, recalcular y guardar el archivo en Excel permite aportar esos resultados.

Las filas iguales dentro de la hoja y las coincidencias con otros históricos o con el tareo diario se señalan para revisión. No se eliminan ni se fusionan automáticamente. Reenviar exactamente el mismo archivo abre el original y sus revisiones; la restricción archivo/hoja impide confirmar dos veces esa hoja. Reintentar una confirmación ya completada devuelve la carga existente.

Antes de confirmar pueden cambiarse las columnas y generarse otra revisión. Cada revisión guarda configuración, totales, autor y fecha. La confirmación exige la versión actual y vuelve a comprobar coincidencias bajo bloqueo de los trabajadores. Si cambiaron, se exige revisar nuevamente. Las filas confirmadas son inmutables en esta entrega. Para corregir datos de origen se carga una copia corregida; las coincidencias ya importadas quedan pendientes y solo las filas nuevas válidas se incorporan. Los pendientes de cargas anteriores permanecen visibles y conservan su origen.

## Almacenamiento y despliegue

La migración aditiva `20261009_0093`, posterior a `20261009_0092`, crea `archivos_historico_tareo`, `lotes_historico_tareo` y `filas_historico_tareo`. La capacidad `supports_labor_history` depende de la revisión declarada por Alembic. La API devuelve `SCHEMA_REQUIRED` en esquemas anteriores. Aplicar mediante el procedimiento habitual al entorno elegido; las pruebas y la vista previa usan bases temporales y no migran producción.

El original binario se carga de forma diferida. Cada fila conserva número de origen, todas las celdas originales, fórmulas, resultados disponibles, errores y valores relacionados. Los datos normalizados usan decimales y claves del directorio. Los originales, revisiones y confirmaciones se respaldan junto con la base. Dimensionar su almacenamiento antes de cargas masivas. El retroceso de la migración se rechaza cuando hay datos.

## API y permisos

Base: `/api/v1/production/labor/history`.

Todas las rutas requieren `production.labor.view` y `production.labor_cost.view`, incluidos los originales. Las escrituras también requieren `production.labor.manage`. Se conservan los roles y la protección CSRF existentes.

| Método | Ruta | Resultado |
| --- | --- | --- |
| GET | `/files` | Últimos 50 archivos y estado de sus hojas |
| POST | `/files` | Recepción multipart `file` o coincidencia exacta |
| GET | `/files/{id}` | Hojas, muestras de encabezados y revisiones |
| GET | `/files/{id}/original` | Descarga autenticada del archivo original |
| POST | `/files/{id}/preview` | Relación de columnas, revisión y totales |
| GET | `/batches/{id}?offset=0&pending=1` | Consulta de hasta 100 filas y filtro opcional de pendientes |
| POST | `/batches/{id}/confirm` | Confirmación con `version` y `revisado: true` |

La revisión recibe `hoja`, `encabezado`, `columnas` (campo a índice desde cero), `modo_costo` (`SIN_CONFIRMAR`, `IMPORTE`, `TARIFA`), `moneda` y, para una revisión existente, `version`.

La carga real del usuario aún no se ha recibido. La verificación usa archivos de prueba con fechas de distintos meses, fórmulas, ceros, celdas vacías, duplicados y trabajadores desconocidos.
