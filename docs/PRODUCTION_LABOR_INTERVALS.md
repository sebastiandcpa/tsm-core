# Tramos de tareo: primera entrega para la vinculación fotográfica

Estado: implementado en código local el 30 de septiembre de 2026. Requiere desplegar la aplicación y aplicar la revisión `20260930_0076` antes de usar los tramos en la instalación real. La segunda entrega incorpora la bandeja y el cruce automático, descritos en [PHOTO_INBOX.md](PHOTO_INBOX.md), con la revisión adicional 0077. Ambas se demuestran localmente con datos inventados.

## Lo disponible en esta entrega

En Tareo se conserva «Cantidad de horas» y se añade «Desde y hasta» cuando la base soporta la nueva revisión. Un tramo declara trabajador, fecha de trabajo, OT y proceso (o centro de costo), inicio y fin. Las horas se calculan a partir del horario; los descansos y cambios de OT/proceso se registran por separado. Se admite terminar al día siguiente con una opción explícita. No se inventan horarios para registros históricos.

Los horarios se interpretan con el desfase de planta configurado en `PLANT_UTC_OFFSET_HOURS` (predeterminado −5) y se almacenan como instantes UTC. La fecha de trabajo de un tramo nocturno es la fecha de inicio. Los extremos usan el intervalo `[inicio, fin)`: 08:00–10:00 y 10:00–12:00 son adyacentes, mientras que 09:00–11:00 se superpone al primero. El límite existente de 16 horas por persona y fecha de trabajo se conserva. La pantalla muestra minutos sin redondear un tramo corto a cero.

Cada tramo tiene imputaciones sobre las filas del tareo oficial. Los totales, costos y desglose por OT siguen sumando exclusivamente `registros_tareo_produccion`; las imputaciones explican esas horas, sin volver a sumarlas. La lista muestra los tramos y el saldo de horas sin horario; tampoco duplica la cifra de la fila agregada.

Se puede corregir o anular un tramo con su versión vigente. La corrección conserva al trabajador; cambiarlo requiere anular y registrar para la persona correcta. Cada cambio guarda antes, después y autor. Al quitar un tramo sólo se restan sus imputaciones; el saldo manual y otros tramos permanecen. Quitar el saldo manual compara el total y saldo que vio el usuario antes de descontarlo. La tarifa de una fila existente se conserva; si una corrección en la misma fecha necesita otra fila, hereda la tarifa anterior del tramo. Cambiar la fecha sigue la política existente del tareo. La pantalla de planta no recibe importes.

## Reintentos y escritura simultánea

Las cargas nuevas pueden usar una clave de operación; los tramos y la retirada de saldo la exigen. La misma clave, autor y contenido devuelve el registro ya creado, sin sumar ni restar de nuevo. Reutilizarla para otro contenido produce conflicto. La pantalla conserva la clave tras un error de respuesta y la descarta al confirmar el guardado. Un fallo al recargar la lista después de guardar se comunica como tal.

Los escritores de tareo bloquean primero al trabajador y después la OT. Este orden serializa el total y la búsqueda de superposiciones en PostgreSQL. Las correcciones además comparan versión. Las pruebas de esta entrega usan SQLite desechable: verifican reintentos, conflictos, superposiciones y contabilidad, pero no constituyen una prueba de carga simultánea sobre PostgreSQL.

## Fotografía publicada y fecha real

La publicación permite agregar y retirar referencias concretas. Agregar una foto desde una galería desactualizada conserva las demás. Reordenar conserva identificador de fila, autor y fecha. Reemplazar la selección desde el selector envía las referencias originalmente vistas y rechaza una selección desactualizada. El contrato antiguo sin esa comparación se mantiene por compatibilidad; los clientes actualizados ya la envían.

Las nuevas publicaciones guardan procedencia de captura: nombre Timestamp válido, EXIF con desfase o EXIF interpretado como reloj de planta. La fecha de creación del archivo en Drive se expone separadamente; no se guarda como hora de captura. Los registros históricos sin procedencia no se reinterpretan. La prioridad visual es Timestamp, captura con procedencia y fecha de publicación. La segunda entrega conecta las nuevas fotos de bandeja a los tramos y admite confirmación manual de captura con prioridad sobre el nombre Timestamp; las fotos históricas quedan conservadas.

Esta protección evita repetir la referencia de un mismo archivo de Drive. El envío de bytes desde la bandeja incorpora su propia protección contra reintentos, descrita en `PHOTO_INBOX.md`; otras cargas históricas de archivos conservan su contrato previo.

## Contratos añadidos

Todos requieren `production.labor.manage`, salvo las consultas que conservan `production.labor.view`.

| Operación | Ruta | Datos principales |
|---|---|---|
| Declarar tramo | `POST /api/v1/production/labor/intervals` | Trabajador, destino, fecha, inicio, fin, opción nocturna y clave de operación |
| Corregir tramo | `PATCH /api/v1/production/labor/intervals/:id` | Declaración completa, versión vigente y nueva clave |
| Anular tramo | `POST /api/v1/production/labor/intervals/:id/void` | Versión vigente y clave |
| Quitar saldo manual | `POST /api/v1/production/labor/:id/unallocated/void` | Total observado, saldo sin tramo y clave |
| Consultar día | `GET /api/v1/production/labor/daily?fecha=AAAA-MM-DD` | Añade `tramos`, mantiene registros y totales |
| Consultar opciones | `GET /api/v1/production/labor/roster` | Añade `supports_intervals` |

Las nuevas tablas son `tramos_tareo_produccion`, `imputaciones_tramo_tareo`, `cambios_tramo_tareo` y `operaciones_tareo_produccion`. La revisión también añade `fotos_seguimiento.origen_captura`. No rellena históricos ni convierte asignaciones en horas o sesiones reales de producción. El historial de cambios es inmutable por el modelo. Revertir la revisión se bloquea si destruiría tramos, operaciones o procedencia de captura.

## Activación y siguiente entrega

Antes de activar en producción: revisar el cambio, respaldar la base de destino, aplicar la revisión mediante el procedimiento de migraciones existente y desplegar servidor/interfaz compatibles. Esta sesión no modificó ni migró la base real y no publicó un despliegue. Si la revisión todavía no existe, se mantiene el formulario histórico y las rutas de tramos devuelven `SCHEMA_REQUIRED`.

La bandeja única, los archivos protegidos frente a reintentos y la comparación con tramos están implementados en la segunda entrega local; su configuración y límites viven en `PHOTO_INBOX.md`. La asociación a elementos del packing list se registra aparte: una foto y un tramo no acreditan por sí solos cantidad producida, piezas terminadas o consumo real.

## Validación local

Pruebas de servidor: tareo diario y costos, desglose por OT, conciliación, galerías y fechas; nuevos casos de tramos, reintentos, corrección/anulación, saldo manual, permisos, superposiciones nocturnas y migración sobre SQLite independiente. Pruebas de interfaz: flujo histórico, cálculo en minutos, reintento con la misma clave, saldo sin duplicación, publicación desde selector y carga/retirada de fotos. Compilación de producción verificada. Capturas locales de escritorio y móvil usan datos sintéticos y conservan la identidad visual existente.
