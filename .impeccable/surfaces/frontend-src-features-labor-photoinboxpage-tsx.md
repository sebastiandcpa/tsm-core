---
version: 1
slug: "frontend-src-features-labor-photoinboxpage-tsx"
primary_target: "frontend/src/features/labor/PhotoInboxPage.tsx"
related_targets: ["frontend/src/features/labor/photoInbox.css", "frontend/src/features/labor/photoApi.ts", "docs/PHOTO_INBOX.md"]
---

# TSM Core — Fotografías de planta Operate surface brief

- **Mode:** Operate.
- **Scope:** nueva ruta `/labor/photos` dentro del mundo vigente de `DESIGN.md`, con verdad de producto en `PRODUCT.md`. Es una extensión local, sin reemplazo de identidad ni nuevos tokens globales.
- **Audience and job:** administrador experto: carga el archivo diario en Drive, identifica trabajadores y envía copias a las OT usando el reloj de captura y los tramos del tareo. Escritorio es la mesa principal; móvil conserva identificación y acciones protegidas.
- **Delivery:** galería diaria local con 0079 después de 0077. La demo usa SQLite desechable y almacenamiento Drive simulado; no se migró ni desplegó esta fase en producción. Asociación a piezas del packing list queda para después.

## Direction contract

THESIS: Store the whole day first, identify people together, review destinations, then authorize delivery.

OWN-WORLD: Existing mineral canvas, graphite and Figtree; one frame per native control, borderless sections, photographs carry the gallery.

STORY: Month and day, multi-file upload, select photographs, assign worker IDs in a batch, review proposed OT/process, send explicitly. Incomplete captures stay pending.

FIRST VIEWPORT: Title and upload action, folder day and optional other days, state tabs, then photographs. Selected-photo actions stay visible above the mobile navigation. Upload, identification/correction and explicit delivery review use protected dialogs with scrollable bodies and fixed actions; day-work context is optional below the gallery.

FORM: Local Operate extension of the incumbent world, fully specified by the user; no concept seed applies. No nested card shells. Native file/date/month/checkbox controls.

FINISH: Scoped local delivery must close with desktop, mobile and actual-width captures, detector once, fresh finish review and updated surface documentation. No production publication authorized.

## Scope update

0079 follows the still-local photo branch; 0078 Comercial is already deployed independently. The calendar preserves the selected folder day independent of capture time. New daily uploads never publish on identification or tareo updates until explicit authorization. Existing individual legacy publications retain their behavior. Real Drive folders are scoped to the configured inbox root; local preview uses an in-memory adapter. Packing list quantities remain a later stage.

## Built contract

- La envolvente de 1180 px conserva el lienzo mineral, grafito, Figtree y controles del sistema vigente. Cabecera y mes preceden al día de carpeta y sus enlaces con conteos; luego aparece una franja plana de carga. El campo nativo de mes/fecha tiene su propio marco, y el archivo sólo el marco de su botón nativo. No añadir contenedores de fecha o tarjetas exteriores anidados.
- La galería ocupa el ancho restante junto a una columna de identificación de 280 px, separada por 36 px. Las fotografías usan proporción 4:3, tiles planos con separador inferior y selección visible por contorno y checkbox en un área de 44 px. La retícula pasa de tres a dos columnas a 1100 px, y a una a 430 px. A 800 px se apilan carga, galería e identificación; controles nativos y acciones alcanzan 48 px, con texto de campo de 16 px. «Identificar N fotos seleccionadas» permite llegar a la identificación desde la galería.
- «Subir fotos del día» admite hasta 50 JPG, PNG o WEBP antes de pedir personas, OT o proceso. Cada archivo conserva su clave y progreso; «Reintentar pendientes» omite los ya almacenados. Día y mes quedan bloqueados durante una carga o con archivos pendientes en la selección. Por archivo se conservan los límites de 12 MB y 13 megapíxeles.
- El día de carpeta permanece estable aunque se corrija la captura. Timestamp del nombre o EXIF aportan el reloj; la corrección individual confirma fecha/hora local y compara versión vigente. El día elegido y la subida no sustituyen la captura para cruzar el tareo.
- Seleccionar fotografías y asignar de uno a doce IDs reemplaza su identificación anterior en lote. El tareo propone destino únicamente si cada trabajador tiene exactamente un tramo activo `[inicio, fin)` en la captura y todos coinciden en OT/proceso. Identificar, corregir el reloj o completar el tareo no envía automáticamente las nuevas cargas diarias.
- «Revisar envío» muestra una tabla plana de Foto, Personas, OT y Proceso para las seleccionadas listas; declara cuántas quedarán pendientes. «Enviar N fotos a las OT» es la autorización explícita. El servidor vuelve a validar versiones, destino y tramos antes de autorizar la selección; las operaciones conservan claves para reintento. La tabla mantiene desplazamiento horizontal en anchos estrechos.
- El envío mueve el mismo ID Drive a FOTOGRAFIAS de su OT y mantiene la foto visible en su día. Un cambio posterior de destino devuelve el archivo a su carpeta original y exige otra revisión. Una retirada manual suspende republicación; los errores de Drive conservan horas y autorizaciones pendientes para reintentar. Las publicaciones individuales antiguas mantienen su comportamiento.
- Estados visibles: Sin identificar, Lista para enviar, Publicada, Espera tareo, Revisar datos, Envío pendiente, Archivo pendiente y Retirada. Galería y filtro trabajan sobre páginas de 200; «Seleccionar esta página» declara ese alcance. La actualización al volver y cada treinta segundos se pausa durante escritura, corrección o revisión de envío. La cola durable y la recuperación se especifican en `docs/PHOTO_INBOX.md`.

Las fotos aportan evidencia de trabajo; no acreditan piezas, cantidades, consumo ni avance físico. La integración de Drive real y la concurrencia PostgreSQL conservan las comprobaciones pendientes de la especificación. Esta estrategia es propia de la galería; no cambia la autoridad de `DESIGN.md`, `PRODUCT.md` ni su sidecar.

## Finish evidence

Capturas finales bajo `.impeccable/review/`: `photo-daily-desktop.jpg`, `photo-daily-mobile.jpg` y `photo-daily-user-532.jpg`. La configuración de viewport fue 1440 × 1000, 390 × 844 y 532 × 668; los JPEG nativos están ligeramente redimensionados. Son capturas del viewport, no exportaciones completas. `photo-daily-mobile-gallery.jpg` y `photo-daily-review-desktop.jpg` son suplementos desplazados intencionalmente para mostrar galería y revisión. `photo-daily-published-desktop.jpg` conserva el resultado del envío.

El recorrido real de UI en la demo seleccionó juntas dos fotos de Ana, con captura 08:30 y 10:30, les asignó su ID y obtuvo propuestas DEMO-0001 / Armado y DEMO-0002 / Armado. Después de revisar la tabla y enviar ambas explícitamente, las dos pasaron a PUBLICADA y el día mostró tres fotos, dos publicadas; Carla permaneció esperando tareo. El almacenamiento de ese recorrido fue simulado, sin mover archivos en Drive real.

Una comprobación funcional posterior, sin cambios visuales o de código, cargó dos archivos desde el selector nativo múltiple: el PNG sintético existente `photo-upload-example.png` y un WEBP de landing ya publicado. Ambos informaron almacenamiento; el SHA duplicado reutilizó la foto publicada y el PNG nuevo quedó Sin identificar, con hora desconocida. La demo quedó en cuatro fotos y dos publicadas. `photo-daily-upload-result.jpg` registra ese resultado en el viewport 532 × 668; es evidencia funcional suplementaria, no reemplaza las seis capturas de la revisión final.

Las imágenes ilustrativas reutilizan sin cambios los assets de IA existentes de landing: `plancha-cuerpo-proceso-ai.webp`, `componentes-torre-ruta-ai.webp` y `torre-ventada-ai.webp`. No son evidencia fabril ni rasters nuevos de esta entrega.

La revisión fresca devolvió `ship`, sin correcciones, con persistence, fidelity, ceiling, material_fixes y keep. El detector se ejecutó una vez con salida vacía, sin hallazgos. Según la validación entregada, pasaron 51 pruebas backend distintas, seis de galería, 25 de tareo y la compilación. Queda documentado el contrato construido y su evidencia; esta fase no se publicó, migró ni desplegó en producción.

La última comprobación añadió el caso de cambio de tareo durante un envío fallido: se revoca la autorización aun cuando no se había publicado. Pasaron las 26 pruebas de lotes, bandeja y almacenamiento. La demo se reinició con la versión final y sus tres ejemplos iniciales; los conteos cuatro/dos anteriores son evidencia del recorrido previo.


## Pre-commit polish direction — 2026-09-30

El usuario pidió pulir con las skills los controles recién creados antes del commit, dentro del mundo vigente. La galería conserva Figtree, lienzo mineral, controles propios con un solo marco y acciones principales de contorno grafito; la fotografía sigue llevando la superficie.

### Built polish

- La cabecera explica el recorrido en una frase: subir, identificar, revisar destino y enviar a cada OT. Notas y reglas usan texto tranquilo de 14 px y ancho acotado; el número de fotos y personas respeta singular y plural.
- Campos y acciones principales mantienen 44 px en escritorio; a 800 px o menos pasan a 48 px y los campos a 16 px. Las acciones de fotografía tienen estados de hover, foco, pulsación y deshabilitado. Los días tienen siempre borde de 1 px y superficie de papel; el elegido cambia a borde y fondo de selección mediante `aria-pressed`, además de hover, foco y deshabilitado. Las personas seleccionadas también reciben fondo visible; las filas conservan checkbox y texto.
- «Volver al tareo» adopta el botón secundario compartido con contorno completo e icono Carbon de regreso, siguiendo «Volver al catálogo» en el módulo de órdenes. Tiene 44 px mínimos en escritorio y 48 px a 800 px o menos; no añade un marco exterior alrededor de la cabecera.
- Las insignias conservan el nombre del estado y usan los tokens semánticos existentes para Publicada, Lista para enviar y estados que requieren revisión o tareo. El estado sigue legible sin depender solamente del color.
- La columna de identificación permanece fija debajo de la barra superior en escritorio; a 800 px o menos pasa al flujo después de la galería. Revisión de envío, carga y personas conservan secciones planas con reglas; no se añaden tarjetas alrededor de controles nativos.

### Pre-commit finish evidence

Capturas bajo `.impeccable/review/`: `polish-photos-desktop.jpg`, `polish-photos-mobile.jpg` y `polish-photos-user-532.jpg`, con viewports configurados de 1440 × 1100, 390 × 844 y 532 × 668. Muestran el primer viewport; el JPEG nativo de escritorio está redimensionado y suave. `polish-photos-review.jpg` y `polish-photos-mobile-identify.jpg` son suplementos desplazados deliberadamente para mostrar revisión e identificación. El coordinador abrió y validó los archivos.

La validación conjunta informada por el coordinador pasó 40 pruebas frontend en cuatro archivos antes de la copia final y 15 pruebas afectadas después; la compilación pasó tras el ajuste de cabecera de fabricación. Tras el ajuste final de contorno compartido en navegación y días, volvieron a pasar las 40 pruebas de los cuatro archivos frontend y la compilación. Esta pasada no cambia backend. El detector corrió una vez y devolvió `[]` antes de los últimos ajustes de especificidad, copia, cabecera y contornos, sin repetición.

La revisión fresca conjunta pidió únicamente corregir el aviso verde previo a persistir una asignación en fabricación. La corrección se aplicó; su veredicto posterior está pendiente. Los veredictos anteriores corresponden a la fase previa. Las imágenes continúan siendo los rasters ilustrativos de IA ya reutilizados de landing, con su procedencia registrada arriba; no son evidencia fabril ni rasters nuevos. La demo usa datos inventados, SQLite desechable y Drive simulado. No hubo commit, migración o despliegue; no se modifica la autoridad global ni su sidecar.


### Final polish verdict

The fresh reviewer scored the sole requested fix against the thirteen valid final captures: informational cyan now marks prepared assignment, with green reserved for persisted success; no regressions observed after shared outlined navigation and desktop-right return placement. disposition: ship, covering the scored fix. Remaining: clear. Final four-file frontend run passed 40 tests; final build and git diff --check passed. Local demo only, no commit or deployment in this polish pass.


## Fotografías móvil — 05/10/2026

Este contrato sustituye la composición de franja de carga y sidebar descrita en las entregas anteriores, manteniendo la identidad mineral/grafito/Figtree y la autoridad del backend.

- La galería precede a las explicaciones de tareo. «Otros días» expande el mes y los días existentes en el flujo; no crea un panel flotante. La fecha de carpeta mantiene su significado y queda bloqueada con una carga pendiente.
- Los estados usan controles horizontales con contadores de esta página. «Por revisar» reúne espera de tareo, revisión de datos y reintentos de archivo/envío, conservando la etiqueta específica en cada foto. Retiradas y publicadas siguen visibles en sus filtros; la selección excluye retiradas y fotos ya publicadas.
- La galería plana usa tres columnas de escritorio, dos hasta 1100 px y una hasta 600 px. Las acciones de cada foto y su checkbox alcanzan 48 px. Una barra persistente conserva el número seleccionado, identificación y revisión, sobre el menú inferior móvil.
- Identificación y corrección disponen de foco protegido, scroll interior, cabecera y acciones fijas. Tocar fuera no cierra. La lista de personas empieza por Telecom y permite cambiar a Grating/Todos, buscar por nombre/código y quitar personas seleccionadas sin perder el resto. El máximo de doce IDs se aplica también en la interfaz. La identificación se conserva al cerrar y volver a abrir; cancelar una corrección restaura la identificación en preparación.
- La carga conserva nombres originales, bytes, claves y resultados por archivo al cerrar y reabrir. Una cola pendiente se reintenta sin volver a subir archivos almacenados ni sustituirlos por otra selección. Cancelar libera la cola; los archivos ya almacenados permanecen en la galería.
- La revisión de envío muestra tabla en escritorio y filas etiquetadas en móvil. Identificar conserva la hora original; corregir usa hora de Perú. Publicar sigue requiriendo «Enviar N fotos a las OT», con versiones y tramos intactos. La actualización automática se pausa durante carga, identificación, corrección, revisión o selección activa.

### Evidencia de esta iteración

12 pruebas de galería pasan, incluyendo reintentos, autorización explícita, hora/versiones, lectura sola, consulta diaria fallida, selección persistente y límite de personas. Build correcto y detector sin hallazgos. Revisión visual en IAB a 1440 × 900, 491 × 668 y 390 × 844; controles principales de 48 px y sin desbordamiento de la página en 390 px. La selección del último trabajador mantuvo la ventana abierta y las acciones visibles. Una identificación y un envío explícito se recorrieron exclusivamente en la demo en memoria.

Capturas: `output/qa/photos-mobile/galeria-escritorio.png`, `galeria-android.png`, `identificacion-movil.png`, `identificacion-android.png`, `revision-movil.png` y `revision-escritorio.png`. Revisión final en el propio hilo: listo para revisión local, sin cambio de identidad ni publicación externa. Android físico y Drive real quedan fuera de esta comprobación. La demo `photo-local-preview.html` reutiliza imágenes ilustrativas existentes y marca los datos y Drive como simulados; no valida las reglas de cruce del backend.


## Contrato vigente: mesa de administración y originales Drive — 05/10/2026

Este contrato sustituye el layout y el comportamiento de movimiento descritos arriba. Las evidencias anteriores son históricas; la autoridad actual del almacenamiento es `docs/PHOTO_INBOX.md` y la revisión 0088.

- Escritorio desde 1100 px: envolvente de 1600 px con rail de archivo diario de 176 px, galería de dos columnas y un inspector de 320 px. Mes, fecha, carpeta Drive y días están juntos en el rail. La galería inicia sin formulario ni walkthrough; fotos y estados llevan el peso visual.
- El inspector conserva imagen, captura, personas, OT/proceso y tramos en un cuerpo desplazable. Asignar IDs se hace allí mismo, sin modal. Destinos propuestos y «Realizar envíos» permanecen en un pie separado del scroll. Cambiar personas bloquea el envío hasta guardarlas; se envían sólo fotos listas seleccionadas con versiones y evidencia de tramos.
- Debajo de 1100 px el rail pasa al flujo; días adicionales se expanden opcionalmente. Debajo de 600 px la galería ocupa una columna. Imagen ampliada, identificación y revisión usan diálogos con foco protegido, cierre explícito y acciones visibles; controles principales alcanzan 48 px. Selección permanece encima de la navegación móvil.
- Drive se consulta al abrir y en refrescos de ventana/30 segundos sin edición ni selección activa. El original conserva ID, bytes y día; sólo la copia reservada se publica en la OT. Las propuestas usan captura verificada y tareo, nunca hora de subida. Legados que ya movían archivos mantienen advertencia explícita.
- Nuevas carpetas diarias manuales se reconocen por fecha, sin renombrarlas. Importación acotada de 25 imágenes por sincronización, avisos por archivo, permisos y revisión de esquema; la UI explica la conexión pendiente en una base anterior.

### Evidencia de cierre

Recorrido en IAB a 1440 × 900 y 412 × 915. En la demo Juan a las 10:00 se identificó y obtuvo OT 2026-0110 / Armado, tramo 08:00–12:00 / 4 h. El panel mantiene el botón de envío visible; la adaptación móvil amplía fotos e identifica con acciones fijas. Sin desbordamiento horizontal de página. Capturas `output/qa/photos-admin/desktop-juan.png` y `mobile-identify.png`.

16 pruebas frontend, build y detector (`[]`) pasan. La suite backend afectada pasó 58 pruebas; ampliación de importación acotada, permisos y autoridad de esquema pasó 32 pruebas. Revisión final en el propio hilo: apto para revisión local; sin publicación externa. La demo contiene personas y rasters ilustrativos de landing ficticios, con Drive simulado. La integración Drive real y PostgreSQL no se ejercitaron. El ID de bandeja aportado se guardó localmente fuera de Git. Activación pendiente de credenciales Drive completas locales y migración 0088; no se modificaron archivos remotos.
## Acceso a fotografías de la OT — 05/10/2026

El número de OT de una foto PUBLICADA con foto_publicada_id confirmado enlaza a /orders/{número}?section=photos, usando orderPath y respetando ot.view. Galería, inspector y vista ampliada móvil comparten el mismo destino; las propuestas pendientes no ofrecen enlace. La simulación local monta el detalle real de OT y muestra las fotos publicadas del día. Comprobado a 1440×900 y 412×915: la sección Fotografías queda seleccionada y muestra la copia ficticia. Evidencia: output/qa/photos-admin/ot-photographs-link.png. 19 pruebas de la bandeja y compilación correctas; detector sin hallazgos. No se realizó envío real a Drive ni despliegue.


## Refinamiento vigente: galería compacta y material — 05/10/2026

Se conserva la mesa experta, tokens, rail de días e inspector. La galería reemplaza las dos columnas grandes por `auto-fill/minmax(190px,1fr)`; a 1440 px muestra cuatro columnas. Imágenes 4:3 completas sin recortar, resolución solicitada 640 px y detalle 1024 px. La adaptación de una columna móvil se conserva.

Una foto diaria seleccionada ofrece «Fotografía de material»: al marcarla aparece un selector buscable de OT; sustituye las personas y cierra al elegir. Guardar deja una propuesta y bloquea envíos mientras exista un borrador. No añade tareo, proceso ni horas al material. En móvil el diálogo dice «Asignar OT del material» y explica guardar/enviar; la revisión muestra Material/No aplica. Cancelar corrección restaura ambos tipos de borrador.

La autoridad funcional es `docs/PHOTO_INBOX.md` y la nueva revisión 0089 para destinos manuales, manteniendo el contrato de originales/copias 0088. Pruebas: 47 backend, 22 frontend y build correctos; detector ejecutado una vez sin hallazgos. Revisión acotada y confirmación en IAB escritorio 1440×900/móvil 412×915, exclusivamente en memoria. Evidencia: `output/qa/photos-material/desktop-material.png`, `mobile-material.png`. No se desplegó esta ampliación ni se modificó Drive real.

## Refinamiento vigente: menú lateral y procedencia del reloj — 06/10/2026

Sustituye la composición compacta anterior conservando la identidad y los tokens vigentes. El menú lateral sigue el patrón del perfil: estados, archivo diario y Tareo del día con icono, explicación y contador. Mes, carpeta y días permanecen juntos. En móvil el menú se expande desde Archivo y filtros; la galería aparece inmediatamente y la selección permanece al volver del tareo.

Galería con columnas de al menos 220 px, miniaturas 4:3 con recorte, inspector e imagen ampliada completos. Selección dentro del marco con borde de 2 px y checkbox, sin cuadrado exterior. Cabecera agrupada, botones de 34 px en escritorio y 44 px táctiles, esquinas de 6 px. A 1440 px hay tres columnas junto al inspector; móvil de una columna sin desbordamiento.

La cámara y las confirmaciones manuales tienen prioridad sobre el nombre numérico. La etiqueta explica la procedencia; coincidencias de tres nombres en el mismo minuto advierten revisar originales. Leer hora original ofrece un valor para revisión sin guardar; Guardar datos conserva la edición versionada. Sin EXIF original no inventa horarios. Autoridad funcional: docs/PHOTO_INBOX.md.

QA acotada: primera ronda escritorio/móvil, ajuste de menú móvil plegable y confirmación final en 1440×900 y 412×915. Evidencia: output/photo-clock-review/desktop-final.png y mobile-final.png. Navegación a Tareo y regreso conserva la selección. 68 pruebas backend, 26 frontend, typecheck y build pasan; detector ejecutado una vez sin hallazgos. Apto para revisión local, sin despliegue ni corrección de datos reales. La demo usa imágenes y personas ficticias, Drive en memoria, y fija tema claro sólo en su entrada de demostración.
