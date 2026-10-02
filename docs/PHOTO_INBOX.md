# Galería de fotografías por mes y día — prototipo local

## Flujo de planta

1. Mes y día organizan la colección. Se cargan hasta 50 archivos juntos; cada archivo mantiene su propia clave de reintento. Los archivos completados no vuelven a subirse cuando otro falla.
2. Las fotografías se muestran en una galería. La selección de varias permite reemplazar su identificación con uno a doce IDs de trabajadores. No se renombra el archivo ni se pide OT/proceso.
3. El tareo propone el destino usando exactamente un tramo activo por trabajador en la captura, con intervalo `[inicio, fin)`. Todos deben coincidir en OT y proceso. Falta de personas, reloj desconocido, hora futura, destinos distintos o tramos faltantes mantienen la foto pendiente.
4. «Revisar envío» presenta foto, personas, OT y proceso. «Enviar fotos a las OT» autoriza sólo las propuestas completas revisadas. El servidor vuelve a verificar versión, destino y versiones de tramos bajo bloqueos antes de autorizar; si cambia una, no autoriza ninguna de la selección.

Identificar o completar tareo no publica automáticamente nuevas cargas diarias. Las publicaciones individuales antiguas conservan su comportamiento. El envío autorizado puede reintentarse sin duplicar archivos ni publicaciones. Si cambia el destino después de autorizar, incluso durante un envío fallido, se revoca esa autorización y se exige otra revisión. Si ya estaba publicada, la foto vuelve a su día; un retiro manual no se republica.

## Día de carpeta y reloj de captura

`dia_carpeta` es estable y se elige al cargar. La fecha/hora real se obtiene de Timestamp en el nombre o EXIF, o se confirma individualmente. La hora local usa America/Lima, UTC−5. El día elegido y la fecha de subida nunca sustituyen la captura para cruzar con tareo. Una corrección de reloj conserva el día de carpeta.

Una repetición idéntica por SHA conserva el primer día, los IDs de participantes y el archivo existente. La búsqueda mensual agrega conteos por día y publicación. La galería incluye paginación de 200 entradas por página; «Seleccionar esta página» tiene ese alcance y el filtro también trabaja sobre la página actual.

## Drive

Configurar `PHOTO_INBOX_DRIVE_FOLDER_ID` como raíz autorizada. Las cargas diarias crean/usan `YYYY-MM / DD-MM-YYYY` bajo esa raíz. En PostgreSQL la creación de carpetas se serializa mediante bloqueo transaccional por raíz y mes. Drive no admite `/` literal como delimitador de carpeta; la UI muestra fechas locales y Drive usa guiones.

Se reserva y persiste el ID Drive antes de subir bytes. Token y SHA en appProperties acreditan que el archivo pertenece a esta bandeja; no se sobrescriben archivos ajenos. El envío mueve ese mismo ID a la carpeta FOTOGRAFIAS de su OT, mediante la configuración anual existente. La galería por día conserva la referencia aunque el archivo cambie físicamente de carpeta. Una retirada por corrección vuelve a `carpeta_origen_id`. Cambios externos a carpetas no autorizadas requieren revisión del almacenamiento.

## Cola y recuperación

Los cambios de tareo encolan duraderamente las fotografías afectadas dentro de la misma transacción (`revisar_pendiente`). Se revisan hasta tres inmediatamente; el resto lo consume `services/photo_queue.py`:

- **Quién consume.** En producción, un hilo dentro del proceso web que arranca `backend/gunicorn.conf.py` (`PHOTO_QUEUE_WORKER=off` lo apaga; `thread` lo enciende fuera de producción). `backend/scripts/reconcile_photo_inbox.py --watch` es el mismo consumidor como proceso aparte; `--once` hace una pasada. Pueden convivir: un candado consultivo de PostgreSQL deja uno solo activo.
- **Cada cuánto.** Una vuelta cada 30 s, hasta 30 fotos por vuelta.
- **Reintentos.** Un fallo (Drive caído, archivo inaccesible) espera 30 s, luego 1, 2, 4 min… hasta una hora entre intentos. Tras 8 intentos la foto queda **detenida**: deja de consumir llamadas a Drive y su motivo lo dice. Vuelve a la cola al reenviarla o al cambiar el tareo de sus personas.
- **Estado.** `GET /api/v1/production/photo-inbox/queue` responde si el consumidor está activo (última vuelta hace menos de 90 s), cuántas fotos esperan y desde cuándo la más antigua, cuántas reintentan y cuáles están detenidas.
- **Reinicios.** La intención vive en la base. Una vuelta cortada a medias deshace su transacción y la foto sigue pendiente.

Las fotos sin autorización sólo actualizan la propuesta. Los errores de Drive no revierten las horas. Un almacenamiento incompleto requiere volver a enviar los bytes del mismo archivo y la misma clave; el consumidor procesa archivos ya almacenados. Los reintentos y el estado necesitan la revisión `20261002_0084`; sin ella el consumo sigue como antes, sin espera creciente.

La autorización por lote y la identificación usan claves de operación y versiones. La identificación es atómica en base de datos; los movimientos externos son por foto y pueden completar parcialmente. El resultado conserva las autorizaciones fallidas para reintentar. Historial inmutable registra identificación, propuestas, autorización y publicación.

## Datos y activación

Migraciones locales: 0076 (tramos), 0077 (bandeja), 0079 (día, carpeta original, autorización). La revisión 0078 de Comercial se publicó aparte sobre 0075; no activa las capacidades locales. Cadena actual: 0075 → 0078 → 0076 → 0077 → 0079. No se han aplicado estas mejoras a Azure ni Neon; no hay commit/push de esta fase.

`backend/scripts/preview_labor.py` usa SQLite desechable, personas/OT inventadas y `DemoPhotoStorage` en memoria. Las tres imágenes de ejemplo se reutilizan sin modificar desde los assets de IA de landing; no prueban actividad real. Las llamadas reales a Drive y la concurrencia PostgreSQL deben comprobarse al activar la integración. La demo local no publica en Drive.

Validación de esta etapa: 51 pruebas backend distintas (lotes, reintentos, permisos, migraciones, tramos y autoridad de esquema), seis pruebas de galería y 25 de tareo, compilación correcta. La última ejecución de lotes, bandeja y almacenamiento pasó sus 26 pruebas, incluida la regresión de cambio de tareo durante un envío fallido. Se comprueban subida sin personas, identificación sin hora, espera de tareo sin envío, autorización explícita, rechazo de destino obsoleto, reintento sin duplicación, retorno al día y conservación de datos antiguos.

Las fotos no acreditan piezas, cantidades, materiales consumidos ni avance físico del packing list. Ese vínculo sigue siendo una etapa posterior.

## Evidencia de la demo

El navegador confirmó dos envíos a OT distintas tras la revisión. Después, la selección nativa múltiple cargó un PNG de ejemplo y un WEBP repetido: el repetido conservó su publicación y la nueva foto quedó sin identificar y con reloj desconocido. Ese recorrido terminó con cuatro fotos y dos publicadas. La demo se reinició con el código final y sus tres ejemplos iniciales para permitir probar nuevamente el flujo. El PNG sintético preexistente está identificado como ejemplo; no es evidencia fabril.

La revisión visual independiente devolvió `ship` para esta extensión Operate. Las capturas finales están en `.impeccable/review/photo-daily-*.jpg`; son viewports, con dimensiones de raster ligeramente reducidas por el navegador nativo. La captura móvil de galería y la tabla de revisión son suplementos desplazados. No hubo nuevos cambios visuales tras ese veredicto.
