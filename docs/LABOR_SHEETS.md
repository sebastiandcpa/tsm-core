# Hojas fotografiadas de tareo

## Alcance de la primera entrega

El tareo incorpora **Hojas de tareo**, una bandeja por jornada con carga directa de fotografías y transcripción manual revisable. Cada hoja conserva su archivo original, fecha elegida, remitente, borrador e historial de revisiones. El remitente es el usuario que carga el archivo; el trabajador se identifica por separado en el borrador.

Esta entrega prepara la recepción y revisión. No incluye lectura automática, bot de Telegram, cuadro mensual ni validación de los borradores al tareo oficial. La importación de Excel dispone de un flujo separado en [Base histórica](LABOR_HISTORY.md). No se registran horas, valorizaciones, tramos oficiales, avances físicos ni fotografías de fabricación al recibir o corregir una hoja. El tareo manual actual continúa disponible.

## Uso

1. Seleccionar la jornada en Tareo de producción. Puede ser una fecha anterior al envío.
2. Abrir **Hojas de tareo** y cargar una fotografía JPG, PNG o WebP de hasta 8 MB y 40 megapíxeles.
3. Abrir **Revisar**. Contrastar la imagen original, identificar al trabajador y transcribir únicamente la jornada elegida. Conservar el código tal como está escrito, incluidos sus ceros iniciales.
4. Agregar los tramos conocidos, con OT y proceso o centro de costo. Separar los descansos y los cambios de destino. Las incógnitas pueden quedar vacías; no se completan ocho horas ni se deduce el proceso desde el puesto.
5. Escribir un motivo y pulsar **Guardar borrador**. Los pendientes mostrados corresponden a la última revisión guardada.
6. Consultar **Ver historial** para ver autor, fecha y motivo de las revisiones. La API también conserva los valores anteriores y posteriores.

**Recibida** identifica una hoja aún sin transcribir. **Con observaciones** indica campos pendientes, incompatibilidades de transcripción u observaciones del revisor. **Borrador revisado** significa que los controles de transcripción no detectaron observaciones; no representa una aprobación operativa o de asistencia.

Si otra persona guardó antes, la edición devuelve conflicto y conserva los cambios locales. Volver a la bandeja permite recargar; si hay cambios sin guardar se solicita confirmar su descarte. Reenviar el mismo archivo para la misma fecha abre la hoja existente sin sobrescribir sus correcciones. El mismo archivo semanal puede recibirse para otra jornada. La detección compara bytes exactos; otra fotografía o una versión recomprimida necesita comparación posterior, no se considera automáticamente una nueva jornada válida.

## Instalación y almacenamiento

La migración aditiva `20261009_0092` crea `hojas_tareo` y `revisiones_hoja_tareo`. La capacidad `supports_labor_sheets` solo se habilita cuando Alembic declara esta revisión o una posterior. En bases anteriores, el botón no aparece y la API devuelve `SCHEMA_REQUIRED`. Aplicar mediante el procedimiento habitual de migraciones al entorno elegido; esta entrega no migra la base de producción.

En esta primera entrega los originales se almacenan como binarios en la misma base de datos, dentro de la transacción de recepción. Esto evita depender de una integración de Drive aún sin acordar y permite respaldar originales e historial juntos. El binario se carga de forma diferida; los listados no lo leen. El crecimiento de la base debe dimensionarse antes del piloto masivo. Una futura migración a almacenamiento de objetos deberá conservar el hash y la relación con cada revisión.

El retroceso de la migración se rechaza si existen originales o revisiones. No elimina historia para volver al esquema anterior.

## API y acceso

Base: `/api/v1/production/labor/sheets`.

| Método | Ruta | Permiso | Resultado |
| --- | --- | --- | --- |
| GET | `?fecha=YYYY-MM-DD&offset=0` | `production.labor.view` | Hasta 50 hojas, total y siguiente posición |
| POST | raíz, multipart `file` y `fecha_trabajo` | `production.labor.manage` | Recepción o coincidencia del archivo y jornada |
| PATCH | `/{id}` | `production.labor.manage` | Borrador, versión esperada y motivo obligatorio |
| GET | `/{id}/original` | `production.labor.view` | Original autenticado, sin caché pública |
| GET | `/{id}/revisions` | `production.labor.view` | Historial de valores, autor y motivo |

Se reutilizan sesión, protección CSRF y permisos vigentes. No se crean permisos ni roles nuevos. Los campos monetarios no forman parte del contrato del borrador y se rechazan. Las revisiones usan control de versión optimista y bloqueo de fila cuando el motor lo admite. El hash y la jornada tienen una restricción única para impedir duplicados incluso con recepciones concurrentes; una colisión concurrente devuelve conflicto y el reintento abre la hoja existente.

## Verificación y siguiente etapa

Las pruebas cubren repetición del archivo, fecha seleccionada distinta, preservación del original y del código, campos desconocidos, descanso, solapamientos internos, horas inconsistentes, versiones obsoletas, permisos, límites de carga, detección real del tipo de imagen y retroceso protegido de la migración. También comprueban que los borradores no generan horas ni tramos oficiales.

Antes de automatizar se necesitan el Excel con fórmulas y muestras manuscritas reales. Hay que acordar el significado de los costos, las reglas de clasificación de horas, el rol validador, las excepciones de asistencia y el proveedor de lectura. La siguiente etapa debe enlazar la validación con el tareo existente de forma transaccional, comprobar conflictos contra los tramos oficiales y mantener la procedencia HOJA. La comparación de asistencia y la conciliación fotográfica no deben ejecutarse para borradores.
