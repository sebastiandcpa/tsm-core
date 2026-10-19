# Fotografías de planta — bandeja Drive e identificación por tareo

## Páginas de ocho fotografías — 19/10/2026

La galería carga un máximo de **8 fotografías por página**. El límite también se aplica en el servidor: cada consulta devuelve hasta ocho fotos, el total del día y el siguiente desplazamiento. El pie muestra **Página X de Y** con **Anterior** y **Siguiente**, deshabilitados al llegar al extremo correspondiente o durante una carga o edición. La última página muestra sólo las fotografías restantes.

Cambiar de página limpia la selección anterior y lleva el foco al inicio de la galería. Los cambios sin guardar impiden navegar. La selección y los filtros conservan su alcance sobre la página actual; cambiar de día vuelve a la primera página.

Se elimina la línea de disponibilidad de carpeta y cantidad de fotos bajo la fecha. Los indicadores verdes y conteos por día permanecen dentro del calendario; el acceso para abrir o crear la carpeta seleccionada se ofrece allí al desplegarlo. La fecha conserva su estilo sencillo.

Validación local: 59 pruebas de interfaz y 42 pruebas backend distintas correctas, incluidas páginas de 8 + 8 + 2 sin repeticiones. Compilación y detector correctos. Evidencia en `.impeccable/review/photo-pagination-2026-10-19/`. No requiere migración adicional ni se ha publicado esta entrega.

## Fecha única y archivo compacto — 19/10/2026

El mes y el listado vertical de carpetas se sustituyen por una sola fecha: **Día de la carpeta**, centrada en formato `dd/mm/aaaa`, con flechas para el día anterior y siguiente. Conserva el aspecto sencillo sin marco ni iconos en la fecha. El día inicial es hoy en Perú; los enlaces que vienen del tareo mantienen su fecha explícita.

Pulsar la fecha abre un calendario compacto con navegación por meses y **Ir a hoy**. Los días cuya carpeta devuelve Drive se muestran en verde con un icono de carpeta. Cada día muestra el conteo de fotografías importadas cuando está disponible. Una carpeta sin fotografías importadas se identifica como pendiente de sincronizar; tener fotos guardadas no se interpreta como prueba de que la carpeta siga existiendo.

Debajo de la fecha se muestran el acceso verde a la carpeta seleccionada y el total de fotos de la galería de ese día. Si no existe carpeta y Drive está conectado, se ofrece crearla. Si Drive no pudo consultarse, se indica que la carpeta está sin verificar. Elegir un día carga sus fotografías; explorar otro mes no cambia la galería ni sincroniza Drive.

El calendario permite flechas, Inicio/Fin, RePág/AvPág y Escape. Se cierra al elegir una fecha o salir y devuelve el foco al control cuando corresponde. Las cargas y cambios sin guardar bloquean la navegación. Volver a elegir el mismo día conserva sus fotografías sin reiniciar la carga.

Validación local: 142 pruebas de interfaz correctas, compilación correcta, detector sin hallazgos y revisión en escritorio 1440 × 1000 y móvil 390 × 844. Evidencia en `.impeccable/review/photo-calendar-2026-10-19/`. Este ajuste no introduce cambios de base de datos; sigue pendiente su publicación junto con la entrega local anterior.

## Asignación manual de OT y proceso — 19/10/2026

Al identificar o corregir fotografías se puede elegir **Cruzar con tareo** (opción inicial) o **Ingresar OT y proceso**. El segundo permite elegir una OT y un proceso del catálogo sin tener el tareo cargado, incluso sin personas identificadas ni hora confirmada. Las personas son opcionales en este modo; se mantiene el máximo de doce. También se puede aplicar el mismo destino a varias fotos seleccionadas.

La asignación manual deja las fotos listas para revisar y enviar. No crea horas, trabajadores ficticios, tramos, estructuras ni lotes de tareo. Tarjetas, motivo de estado y revisión de envío identifican el destino como manual y sin cruce con tareo. Cargar o corregir el tareo posteriormente conserva la decisión manual. Para volver al cruce, se selecciona **Cruzar con tareo**, se identifican las personas y se guarda; entonces se aplican las validaciones de captura e intervalos habituales.

La edición individual y la identificación por lote aceptan `destino_manual`, `ot_manual_id` y `proceso_manual_id`. El servidor valida OT/proceso, permisos, versiones e idempotencia. El envío sigue requiriendo una revisión explícita y vuelve a comprobar el destino. Cambiar la OT o proceso de una foto ya enviada revoca su autorización y exige otro envío, como en los demás destinos.

La revisión aditiva `20261019_0097`, posterior a `20261017_0096`, agrega `destino_manual_fotografia_bandeja` sin modificar fotos existentes. El API publica `supports_manual_destination`; en una base anterior la galería y el cruce continúan disponibles y el ingreso manual se deshabilita con explicación. El downgrade rechaza borrar asignaciones guardadas.

La galería elimina los contenedores desplazables dentro de las tarjetas y usa `overflow: clip` en sus marcos. La ruedita sobre imágenes y datos desplaza la página; abrir detalles conserva el contenido y permite que la tarjeta crezca. El inspector conserva su desplazamiento y permite continuar hacia la página al llegar al borde.

Entrega local: la revisión en navegador usa datos e imágenes ficticios y Drive simulado. La base de la aplicación y los archivos Drive reales no se han modificado.

## Contrato vigente: movimiento de originales — 06/10/2026

La revisión `20261006_0091` cambia los nuevos envíos de Fotografías de planta a **movimiento**. Es una elección explícita, persistida por foto; no cambia automáticamente las autorizaciones ni las copias anteriores.

1. Subir las fotos a la carpeta del día en Drive y pulsar **Sincronizar Drive**. La sincronización sólo se ejecuta a petición del administrador.
2. Identificar personas para el cruce con el tareo, o seleccionar la OT de una fotografía de material. Corregir la hora cuando sea necesario. Guardar estos datos sólo propone un destino.
3. Revisar OT y proceso, y realizar el envío. Se crean o reutilizan la carpeta de OT y `FOTOGRAFIAS`; se cambia el padre del **mismo archivo**, manteniendo ID, propietario y bytes. El archivo sale de la carpeta diaria y se publica en la aplicación después de verificar su nueva ubicación. La galería mantiene su día de captura.
4. Un envío fallido se revisa antes de volver a autorizarlo. El servidor verifica versiones, destino y evidencia actual. Una respuesta perdida se recupera sin crear otro archivo; una copia anterior ya existente impide cambiar a movimiento hasta revisar ese envío.
5. Después de completar los envíos, el usuario puede subir los originales nuevamente **directamente a la carpeta del día en Drive** con su cuenta habitual. Al sincronizar, una coincidencia por SHA-256 con una foto movida y publicada de ese mismo día se registra como respaldo. No duplica la foto de bandeja ni autoriza otro envío. Las siguientes sincronizaciones reconocen su ID y MD5 sin volver a descargarlo. La aplicación no crea estos respaldos ni confirma cargas que no haya verificado.

Las fotos sin destino validado permanecen pendientes en la carpeta del día. Una corrección del tareo o del destino devuelve el original a esa carpeta y revoca su autorización; el nuevo destino requiere otro envío. Se comprueban MD5, tipo y ubicación; los movimientos incluyen marcadores de recuperación para reconocer un cambio realizado por la aplicación aunque se pierda su respuesta. Un archivo cambiado o movido externamente a una carpeta ajena se rechaza.

Los originales importados se mueven con un cliente de escritura separado cuyo token usa el scope `drive`: `drive.file` sólo permite escribir archivos creados o autorizados mediante la aplicación y rechaza los subidos directamente desde otra cuenta (`appNotAuthorizedToFile`). El cliente mantiene la misma identidad y los permisos existentes de las carpetas; no crea permisos ni transfiere propietarios. Lecturas, miniaturas y copias anteriores conservan su cliente habitual. El token de movimiento se comparte por proceso y cada hilo conserva un transporte propio.

La migración agrega `envio_fotografia_bandeja` y `respaldo_diario_fotografia`, sin reescribir fotos ni mover archivos. Su downgrade se bloquea si perdería decisiones o respaldos registrados. Las publicaciones y autorizaciones antiguas de copia conservan su contrato hasta una nueva autorización explícita. Sin 0091 el frontend deshabilita nuevos movimientos; las lecturas y operaciones anteriores mantienen compatibilidad.

Las secciones siguientes documentan entregas anteriores y sus validaciones, incluidas las limitaciones de copia que motivaron este cambio. Sus afirmaciones de despliegue se refieren a cada entrega histórica.

## Referencia histórica: contrato de copias del 05/10/2026

1. Abrir **Bandeja de fotografías**: enlace a la raíz Drive configurada en el servidor. Crear allí una carpeta del día (por ejemplo `5/10/2026`) y cargar los JPG, PNG o WEBP. También se puede crear/reutilizar el día desde la aplicación; «Subir fotos» sigue disponible como alternativa.
2. Abrir el día en Fotografías de planta y pulsar «Sincronizar Drive» para importar o actualizar sus fotos. Abrir la página, cambiar de día o volver a la ventana no inicia una sincronización. Mes/día y selección son independientes del reloj de captura.
3. Seleccionar una fotografía o un lote del mismo equipo. Identificar de uno a doce IDs de trabajadores. El nombre se guarda como identificación; no se renombra ni modifica el original de Drive. Guardar personas sólo recalcula el destino, nunca publica.
4. El tareo propone OT/proceso con exactamente un tramo activo por persona en el instante de captura, intervalo `[inicio, fin)`. Todas las personas de una misma foto deben coincidir. El panel muestra la captura y los horarios/horas del tramo; estas horas provienen del tareo, no de la fotografía.
5. **Realizar envíos** en escritorio autoriza las propuestas visibles completas seleccionadas. En móvil se revisan primero los destinos y se pulsa «Enviar N fotos a las OT». Si hay identificación en preparación, el envío se bloquea hasta guardarla. El servidor vuelve a comprobar versiones de fotos y tramos bajo bloqueo antes de autorizar; una propuesta obsoleta rechaza el lote.
6. El envío crea una **copia idéntica** en `FOTOGRAFIAS` de la OT. El original conserva su ID y su carpeta diaria. Cada foto tiene un ID de copia reservado y persistido: repetir una respuesta perdida o reintentar no genera otra copia. Identificar, importar o completar el tareo no autoriza un envío.
7. Una foto publicada con ID de copia confirmado muestra su número de OT como enlace directo al detalle con la sección **Fotografías** seleccionada. Está disponible en la tarjeta, el inspector de escritorio y la vista ampliada móvil para usuarios con permiso `ot.view`; los destinos pendientes siguen como texto.

Ejemplo: Juan aparece en la captura de las 10:00, su tramo de 08:00 a 12:00 pertenece a la OT 2026-0110 / Armado. Subir a las 16:00 no cambia el cruce. Una foto a las 14:00 puede corresponder a otra OT si Juan cambió de trabajo. La foto no demuestra cuatro horas trabajadas: esas horas ya están registradas en el tareo.

## Captura y archivo diario

El reloj confirmado manualmente tiene prioridad, seguido de EXIF `DateTimeOriginal` y finalmente un Timestamp de 13 dígitos en el nombre. El EXIF genérico `DateTime` puede indicar una edición o exportación y no se interpreta como captura. La interfaz distingue hora confirmada, hora de la cámara, hora del nombre y hora sin confirmar. No se usa la hora de carga ni el día de carpeta como evidencia de captura. No hay reconocimiento facial ni lectura automática del reloj estampado en píxeles. Una imagen sin reloj fiable queda pendiente aunque ya esté identificada.

El día archivado permanece estable al corregir el reloj. Una repetición idéntica por SHA conserva el primer registro y su identificación; no crea una segunda entrada diaria. La galería pagina 200 fotos; filtros y «Seleccionar esta página» tienen ese alcance.

### Revisión del reloj y navegación — 06/10/2026

«Corregir datos» ofrece **Leer hora original**. `GET .../photo-inbox/<id>/capture-details` descarga el original almacenado, comprueba su SHA y lee `DateTimeOriginal` sin usar el nombre como alternativa. Requiere `production.labor.manage` y `photos.view`. La consulta devuelve la versión y una propuesta de captura; no cambia datos, versiones, auditoría ni archivos Drive. La persona revisa el resultado y guarda mediante la edición versionada existente. Sin EXIF original se pide confirmar la hora visible en el sello; no se infiere una hora por el almuerzo ni por la carga. Una foto sin personas permite corregir sólo su reloj. La captura verificada también prevalece sobre el nombre al mostrar fotografías publicadas.

Si tres o más fotos de la página obtuvieron su reloj del nombre y coinciden en el mismo minuto, la interfaz advierte revisar los originales. Al pulsar Sincronizar Drive se relee una vez el original de las importaciones antiguas sin publicación ni hora manual. Tras comprobar SHA-256 y formato, se recupera DateTimeOriginal, se audita la verificación y se recalcula el cruce. Una corrección aumenta la versión y exige un nuevo envío; conserva las personas y la carpeta original. La hora manual tiene prioridad. Sin EXIF fiable se conserva el dato anterior y la opción de corrección individual.

El menú lateral reúne Archivo diario, Por identificar, Listas, Por revisar, Publicadas, Retiradas y Tareo del día. En móvil «Archivo y filtros» se expande opcionalmente. Volver del tareo conserva la selección. Miniaturas 4:3 más grandes con recorte en galería; el inspector y la vista ampliada conservan la imagen completa. Selección dentro del marco, esquinas de 6 px y cabecera compacta.

Validación local: 68 pruebas backend, 26 frontend, typecheck y compilación correctos; detector ejecutado una vez sin hallazgos. Dos rondas visuales acotadas en 1440×900 y 412×915, sin desbordamiento horizontal móvil. Capturas finales: `output/photo-clock-review/desktop-final.png` y `mobile-final.png`, con datos y Drive simulados. No se desplegó esta revisión ni se corrigieron fechas reales; los originales Drive y PostgreSQL reales no se ejercitaron.

## Sincronización Drive y conservación del original

Configurar `PHOTO_INBOX_DRIVE_FOLDER_ID` con el ID de **BANDEJA FOTOGRAFÍAS**, accesible por la integración Drive existente. Sólo se explora esa raíz y sus carpetas mensuales conocidas. Se reconocen `5/10/2026`, `5/10/26`, `05-10-2026` y `2026-10-05`, además del formato anterior `YYYY-MM / DD-MM-YYYY`. La creación desde la aplicación reutiliza una carpeta existente para el día; si no existe crea `DD-MM-YYYY` directamente bajo la raíz. No se cambian los nombres de carpetas manuales.

`GET /api/v1/production/photo-inbox/drive?mes=YYYY-MM` lista las carpetas y el estado. `POST .../drive/sync` importa referencias del día indicado con `fecha`; `POST .../drive/day` crea/reutiliza una carpeta tras una acción explícita. Lectura exige `production.labor.view` y `photos.view`; sincronizar/crear exige `production.labor.manage` y `photos.view`.

Cada sincronización admite hasta 25 descargas entre fotos nuevas y verificaciones de horas antiguas. Si quedan más, el resultado y la UI piden sincronizar nuevamente. Los errores se muestran por archivo; los éxitos anteriores se conservan. Las listas Drive se paginan y rechazan más de 10 000 elementos por carpeta, sin truncar silenciosamente. Se mantienen límites de 12 MB y 13 megapíxeles por imagen.

## Conexión para guardar copias en Mi unidad

Las cuentas de servicio de Google no disponen de almacenamiento personal. Compartir una carpeta de Mi unidad permite leer archivos y administrar carpetas, pero no habilita crear copias binarias como propietario. El error storageQuotaExceeded detiene los reintentos y muestra la causa; la autorización se conserva. Después de corregir la conexión, Revisar cruce reintenta la publicación si el destino sigue válido.

Para conservar Mi unidad, configura `GOOGLE_DRIVE_USER_CREDENTIALS` como secreto del servidor con credenciales OAuth de tipo `authorized_user` (`client_id`, `client_secret`, `refresh_token`), obtenidas mediante consentimiento de una cuenta con espacio y acceso a las carpetas. Esta conexión tiene prioridad sobre la cuenta de servicio; una configuración incompleta no usa silenciosamente otra identidad. No publiques ni introduzcas este secreto en el frontend. Con Workspace también se puede usar una unidad compartida y conservar la cuenta de servicio. Referencia: https://developers.google.com/workspace/drive/api/guides/about-shareddrives.

El envío explícito reutiliza la carpeta de OT y FOTOGRAFIAS o las crea antes de guardar la copia. Las nuevas carpetas usan el código `2026-0107`; se admiten las antiguas con prefijo `OT_`. La publicación en base de datos sucede después de verificar la copia; crear carpetas por sí solo no cuenta como envío completo.

Las imágenes importadas se verifican por MD5 y carpeta original; la copia vuelve a comprobar los bytes por SHA. No se añaden appProperties al original importado. Las copias propias llevan token, SHA y referencia al original; un ID ajeno no se sobrescribe ni mueve. Corregir/invalidar el tareo retira la copia de la OT y la conserva bajo la raíz de bandeja; revoca la autorización. El original diario permanece intacto y se requiere un nuevo envío.

La revisión **20261005_0088**, posterior a 0087, agrega `origen_drive_fotografia_bandeja` y no reescribe publicaciones existentes. Las cargas diarias nuevas e importadas usan copias. La sincronización puede reservar una copia para cargas diarias anteriores aún presentes y sin publicar. Las publicaciones individuales antiguas y los archivos que ya fueron movidos conservan el comportamiento legado, señalado por `tipo_envio: movimiento` y una advertencia de la UI. Una bajada de revisión se bloquea si hay historial de originales/copias.

Sin 0088 la galería conserva su compatibilidad y deshabilita la sincronización/carpeta con aviso. **No se ha aplicado la migración ni verificado el acceso a la bandeja real en esta entrega local.** El administrador aportó el enlace de BANDEJA FOTOGRAFÍAS y su ID se guardó en `.env.local` (ignorado por Git). No hay credenciales Drive completas disponibles en este entorno local; la comprobación de acceso se detuvo antes de realizar cambios externos. Antes de activar, aplicar la revisión mediante el procedimiento de migraciones del proyecto y verificar lectura/copia con la cuenta Drive configurada en un entorno de prueba. No se desplegó esta entrega.

## Cola y recuperación

Los cambios de tareo encolan duraderamente las fotografías afectadas dentro de la misma transacción (`revisar_pendiente`). Se revisan hasta tres inmediatamente; el resto lo consume `services/photo_queue.py`:

- **Quién consume.** En producción, un hilo dentro del proceso web que arranca `backend/gunicorn.conf.py` (`PHOTO_QUEUE_WORKER=off` lo apaga; `thread` lo enciende fuera de producción). `backend/scripts/reconcile_photo_inbox.py --watch` es el mismo consumidor como proceso aparte; `--once` hace una pasada. Pueden convivir: un candado consultivo de PostgreSQL deja uno solo activo.
- **Cada cuánto.** Una vuelta cada 30 s, hasta 30 fotos por vuelta.
- **Reintentos.** Un fallo (Drive caído, archivo inaccesible) espera 30 s, luego 1, 2, 4 min… hasta una hora entre intentos. Tras 8 intentos la foto queda **detenida**: deja de consumir llamadas a Drive y su motivo lo dice. Vuelve a la cola al reenviarla o al cambiar el tareo de sus personas.
- **Estado.** `GET /api/v1/production/photo-inbox/queue` responde si el consumidor está activo (última vuelta hace menos de 90 s), cuántas fotos esperan y desde cuándo la más antigua, cuántas reintentan y cuáles están detenidas.
- **Reinicios.** La intención vive en la base. Una vuelta cortada a medias deshace su transacción y la foto sigue pendiente.

Las fotos sin autorización sólo actualizan la propuesta. Los errores de Drive no revierten las horas. Un almacenamiento incompleto requiere volver a enviar los bytes del mismo archivo y la misma clave; el consumidor procesa archivos ya almacenados. Los reintentos y el estado necesitan la revisión `20261002_0084`; sin ella el consumo sigue como antes, sin espera creciente.

La autorización por lote y la identificación usan claves de operación y versiones. La identificación es atómica en base de datos; las operaciones externas son por foto y pueden completar parcialmente. El resultado conserva las autorizaciones fallidas para reintentar. Historial inmutable registra identificación, propuestas, autorización y publicación.

## Historial de la primera entrega local (anterior al contrato 0088)

Migraciones locales: 0076 (tramos), 0077 (bandeja), 0079 (día, carpeta original, autorización). La revisión 0078 de Comercial se publicó aparte sobre 0075; no activa las capacidades locales. Cadena actual: 0075 → 0078 → 0076 → 0077 → 0079. No se han aplicado estas mejoras a Azure ni Neon; no hay commit/push de esta fase.

`backend/scripts/preview_labor.py` usa SQLite desechable, personas/OT inventadas y `DemoPhotoStorage` en memoria. Las tres imágenes de ejemplo se reutilizan sin modificar desde los assets de IA de landing; no prueban actividad real. Las llamadas reales a Drive y la concurrencia PostgreSQL deben comprobarse al activar la integración. La demo local no publica en Drive.

Validación de esta etapa: 51 pruebas backend distintas (lotes, reintentos, permisos, migraciones, tramos y autoridad de esquema), seis pruebas de galería y 25 de tareo, compilación correcta. La última ejecución de lotes, bandeja y almacenamiento pasó sus 26 pruebas, incluida la regresión de cambio de tareo durante un envío fallido. Se comprueban subida sin personas, identificación sin hora, espera de tareo sin envío, autorización explícita, rechazo de destino obsoleto, reintento sin duplicación, retorno al día y conservación de datos antiguos.

Las fotos no acreditan piezas, cantidades, materiales consumidos ni avance físico del packing list. Ese vínculo sigue siendo una etapa posterior.

## Evidencia de la demo anterior

El navegador confirmó dos envíos a OT distintas tras la revisión. Después, la selección nativa múltiple cargó un PNG de ejemplo y un WEBP repetido: el repetido conservó su publicación y la nueva foto quedó sin identificar y con reloj desconocido. Ese recorrido terminó con cuatro fotos y dos publicadas. La demo se reinició con el código final y sus tres ejemplos iniciales para permitir probar nuevamente el flujo. El PNG sintético preexistente está identificado como ejemplo; no es evidencia fabril.

La revisión visual independiente devolvió `ship` para esta extensión Operate. Las capturas finales están en `.impeccable/review/photo-daily-*.jpg`; son viewports, con dimensiones de raster ligeramente reducidas por el navegador nativo. La captura móvil de galería y la tabla de revisión son suplementos desplazados. No hubo nuevos cambios visuales tras ese veredicto.


## Validación de la mesa de administración

58 pruebas backend afectadas pasaron (bandeja, lotes, importación, originales/copias, reintento tras respuesta perdida, retiro tras corrección y migraciones). La ampliación pasó 32 pruebas de importación acotada, permisos, adaptador y autoridad de esquema. Frontend: 16 pruebas, build y detector sin hallazgos. Revisión de UI en escritorio 1440 × 900 y móvil 412 × 915; las capturas están en `output/qa/photos-admin/`.

La nueva demo `frontend/photo-local-preview.html` usa datos y Drive en memoria, reutiliza rasters ilustrativos existentes y marca su procedencia ficticia. Juan tiene capturas y destinos que dependen del tramo: 10:00 → 2026-0110 / Armado y 14:00 → 2026-0112 / Soldadura. Los resultados de la demo no acreditan acceso real a Drive ni concurrencia PostgreSQL.


## Material y miniaturas compactas — 05/10/2026

La galería usa columnas automáticas de al menos 190 px (cuatro a 1440 px), con imágenes completas en proporción 4:3. Solicita miniaturas Drive de 640 px y 1024 px para inspector/vista ampliada; no amplía las miniaturas de 320 px de la galería anterior. El archivo original sigue disponible por enlace. No recupera detalle que falte en el archivo original.

Al seleccionar una foto diaria, «Fotografía de material» sustituye el selector de personas por una lista buscable de OT. Guardar conserva la captura original y deja la foto LISTA, sin crear horas, proceso, participantes ni evidencia de tareo. «Realizar envíos» autoriza la copia a la OT, conservando el original diario y el ID reservado de copia. La revisión móvil muestra Material y proceso No aplica. Las fotos publicadas conservan el enlace al detalle de fotografías de la OT.

La clasificación y OT manual se guardan en la tabla adicional `destino_material_fotografia_bandeja`, revisión `20261005_0089` (sobre 0088). La API valida OT disponible, permisos, versión e idempotencia; no admite mezclar identificación de personas con material. Cambiar el destino de una foto ya enviada retira la copia de la OT anterior, deja una propuesta y exige un nuevo envío. Para volver a personas se desmarca material y se guarda una identificación válida. La asignación de material es individual; el envío puede incluir varias fotos listas.

Bases anteriores a 0089 no consultan la tabla adicional: mantienen el flujo por tareo y deshabilitan material con explicación. La migración no altera fotos ni asignaciones existentes y bloquea un downgrade que perdería destinos manuales. El envío de material sólo se habilita para fotos almacenadas del archivo diario que cuentan con el contrato de copias 0088.

Validación local: 39 pruebas del flujo existente, cuatro de material, cuatro de migraciones, 22 frontend, compilación y detector sin hallazgos. Cubren original conservado, respuesta perdida sin duplicar copia, cambio de OT con autorización nueva, conversión a personas, versiones obsoletas y compatibilidad 0088 sin tabla adicional. Recorrido IAB a 1440×900 y 412×915 con datos ficticios; capturas `output/qa/photos-material/desktop-material.png` y `mobile-material.png`. Esta ampliación y su migración no se han desplegado ni ejecutado en Azure o Docker; el despliegue previo continúa en 0088.
