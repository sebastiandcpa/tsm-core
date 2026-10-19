---
version: 1
slug: "frontend-src-features-labor-photoinboxpage-tsx"
primary_target: "frontend/src/features/labor/PhotoInboxPage.tsx"
related_targets: ["frontend/src/features/labor/photoInbox.css", "frontend/src/features/labor/photoWorkbench.css", "frontend/src/features/labor/photoApi.ts", "frontend/src/photo-local-preview.tsx", "docs/PHOTO_INBOX.md"]
---

# TSM Core — Fotografías de planta Operate surface brief

## Acabado final: galería abierta y fotografías enmarcadas — 19/10/2026

Este registro y el Direction contract vigente sustituyen las composiciones históricas que contradigan, sólo en Fotografías de planta. La extensión hereda `PRODUCT.md` y `DESIGN.md`; no cambia el mundo global, su sidecar ni la configuración. La implementación queda en `PhotoInboxPage.tsx` y el nuevo `photoWorkbench.css`, importado después de `labor.css`; `photoInbox.css` no se modificó en esta pasada. El aviso de datos e imágenes de ejemplo y Drive simulado pasa al pie de `photo-local-preview.tsx`.

El usuario priorizó escritorio y botones compactos, rechazó fotos sin márgenes y acciones sueltas, luego el título flotante y finalmente un recuadro que encerraba todo el módulo. El resultado conserva una cabecera neutral compacta propia; mesa y galería no tienen borde ni fondo, y el lateral sólo se separa por una línea. Cada fotografía mantiene su marco individual, margen de imagen de 10 px, datos con padding de 12 px y pie de acciones con superficie propia. La separación entre tarjetas es de 16 px en escritorio. Estas medidas son decisiones de esta superficie, no nuevos tokens globales.

La mesa de escritorio usa un lateral de 188 px y cuatro columnas a 1440 px; entre 1100 y 1279 px pasa a tres columnas y lateral de 172 px. Por debajo de 1100 px el lateral refluye y la galería usa dos columnas; hasta 700 px usa una tarjeta por fila con miniatura lateral. Las imágenes se muestran completas mediante `object-fit: contain`, con altura limitada para que una foto vertical no alargue la fila por su proporción. Figtree, grafito, azul industrial y semánticos existentes sostienen la jerarquía. El título mide 24 px en escritorio y 22 px en anchos menores; los botones de utilidad tienen 32 px y las acciones de tarjeta 30 px en escritorio, con objetivos de 44 px en móvil/táctil. No se añade animación.

Se conservan ocho fotos por página, pie Página X de Y con Anterior/Siguiente, selección protegida que se limpia al navegar, fecha numérica centrada con flechas y calendario con días de carpeta en verde. No vuelve la línea «Carpeta disponible · N fotos». Siguen disponibles OT/proceso manual, cruce con tareo, material, corrección, revisión y autorización explícita de envío. Los cuerpos de tarjeta pueden crecer, sin región de scroll propia; el marco usa `overflow: clip` y el inspector conserva scroll con encadenamiento, manteniendo el desplazamiento con la ruedita sobre las fotos.

El contrato exacto, QUALITY BAR, comparativa Before/After/Why y procedencia están en `.impeccable/review/photo-workbench-2026-10-19/README.md`. Se consultaron documentos concretos de Linear, IBM, Airbnb, Pinterest y Apple del catálogo VoltAgent/awesome-design-md. Apple orientó superficies claras y separación; no su escala de marketing, y no se instaló una skill de Apple. La prueba de tarjetas planas `desktop-first.jpg` es anti-referencia. No hay comp aprobado ni seed posterior: `new-work.md` §3 excluye expresamente las extensiones locales y solicitudes estrechamente especificadas del script de exploración.

Evidencia final en esa carpeta: `desktop-full.jpg` es la captura de documento completo con viewport de 1440 × 1000; `mobile.jpg` muestra el viewport 390 × 844 y `user-535.jpg` el ancho real 535 × 668; `inspector.jpg` y `calendar.jpg` acreditan esos estados de escritorio. Las cinco capturas fueron validadas por la revisión independiente fresca, con disposition `ship`, secciones persistence/fidelity/ceiling/material_fixes/keep y ninguna corrección material. El calendario se volvió a capturar antes de ese veredicto porque la primera evidencia no lo mostraba.

Validación: 59 pruebas frontend correctas tras el cambio de estructura, compilación final y diff correctos. El detector se ejecutó una vez y devolvió `[]` antes de retirar el marco exterior final. El navegador comprobó ocho tarjetas en página 2, limpieza de selección al avanzar, controles manuales, calendario verde y ausencia de desbordamiento horizontal en los tres anchos registrados; midió acciones de tarjeta de 30 px en escritorio y 44 px en móvil. Sólo se acredita revisión visual del tema claro, con datos sintéticos y Drive simulado. Entrega local, sin commit, push, migraciones ni despliegue. No se canonizan las pruebas rechazadas, los datos ilustrativos ni las limitaciones de captura como reglas del sistema.

## Ocho fotos por página y fecha sin línea adicional — 19/10/2026

La galería solicita y muestra como máximo ocho fotografías por página. El pie conserva una composición sencilla: **Página X de Y** a la izquierda y **Anterior / Siguiente** a la derecha. Se validaron tres páginas de 8, 8 y 2 fotografías, sin repeticiones. La selección se limpia al navegar y los cambios pendientes mantienen el bloqueo. El foco vuelve al inicio de la galería.

Se retira la línea «Carpeta disponible · N fotos» bajo la fecha, conservando el selector numérico y sus flechas. Abrir o crear la carpeta queda dentro del calendario; los días en verde y sus cantidades continúan allí. No se cambia la identificación manual ni el cruce con tareo.

Verificación: 59 pruebas frontend y 42 pruebas backend distintas correctas; compilación, detector (`[]`) y diff correctos. Revisión de escritorio 1440 × 1000 y móvil 390 × 844, con controles de 44 px en móvil y sin desborde horizontal del pie. Capturas en `.impeccable/review/photo-pagination-2026-10-19/`. Datos ficticios y Drive simulado; sin publicación.

## Fecha única con estilo sencillo — 19/10/2026

La fecha conserva la referencia del usuario: título centrado, formato numérico y flechas laterales, sin borde ni iconos adicionales en el control. Se eliminan el mes independiente y el listado vertical de carpetas. El calendario aparece sólo al pulsar la fecha; reúne navegación mensual, días con carpeta en verde, cantidades de fotos importadas y regreso a hoy. La carpeta elegida y el total de fotografías quedan en una línea discreta debajo de la fecha.

No se altera el lenguaje visual ni los flujos de identificación, tareo o envío. Los días sin carpeta no se marcan en verde por el solo hecho de conservar fotos en la aplicación. Las carpetas aún no consultadas se distinguen de las ausentes. Navegar un mes no cambia la fecha elegida ni sincroniza Drive.

Validación: 142 pruebas frontend correctas en 12 archivos, compilación y detector (`[]`). Revisión de escritorio 1440 × 1000 y móvil 390 × 844; cambio comprobado de ocho fotos del día 19 a dos del día 18 y retorno a hoy. Capturas finales en `.impeccable/review/photo-calendar-2026-10-19/`: `simple-date-desktop.jpg`, `simple-date-mobile.jpg`, `calendar-desktop.jpg` y `calendar-mobile.jpg`. Datos ilustrativos y Drive simulado. Entrega local, sin publicación.

## Asignación manual y desplazamiento — 19/10/2026

Se conserva el diseño vigente. El formulario de identificación/corrección añade dos radios: **Cruzar con tareo** y **Ingresar OT y proceso**. El destino manual usa los selectores de catálogo existentes, acepta personas opcionales y puede aplicarse a una selección de fotos. No exige un tareo ni inventa horas. Se conserva hasta elegir el cruce explícitamente; la revisión de envío indica **Asignación manual · Sin cruce con tareo**.

Las tarjetas ya no contienen una región con scroll: sus datos tienen altura mínima y sus detalles pueden crecer. Los marcos usan `overflow: clip`, evitando que la ruedita o el desplazamiento nativo queden retenidos sobre una foto. El cuerpo del inspector conserva scroll con encadenamiento a la página.

Revisión en navegador de la simulación local: escritorio 1440 × 1000 y móvil 390 × 844, con los selectores, guardado manual sin personas, estado listo y ausencia de desbordamiento horizontal en el diálogo móvil. El desplazamiento sobre una miniatura movió la página 511 px. Capturas: `.impeccable/review/photo-manual-2026-10-19/manual-desktop.jpg` y `manual-mobile.jpg`. El detector de esta entrega devolvió `[]`. No se ha publicado esta entrega ni aplicado la migración a la base de la aplicación.

- **Mode:** Operate.
- **Scope:** nueva ruta `/labor/photos` dentro del mundo vigente de `DESIGN.md`, con verdad de producto en `PRODUCT.md`. Es una extensión local, sin reemplazo de identidad ni nuevos tokens globales.
- **Audience and job:** administrador experto: carga el archivo diario en Drive, identifica trabajadores y envía copias a las OT usando el reloj de captura y los tramos del tareo. Escritorio es la mesa principal; móvil conserva identificación y acciones protegidas.
- **Delivery:** galería diaria local con 0079 después de 0077. La demo usa SQLite desechable y almacenamiento Drive simulado; no se migró ni desplegó esta fase en producción. Asociación a piezas del packing list queda para después.

## Direction contract

THESIS: Each photograph is one complete operational unit: selection and state, whole image with margins, metadata and enclosed actions. Store the day first, identify or assign destinations, review, then explicitly authorize delivery.

OWN-WORLD: Inherit TSM Core's mineral canvas, paper, graphite, Figtree and restrained industrial blue. Keep a compact neutral heading strip and individually framed photo cards; the workbench and gallery remain open on the canvas, with only a separator at the desktop rail. These are scoped photo-surface decisions, not a global identity update.

STORY: Choose the numeric folder date with side arrows or its calendar, upload multiple photographs, select up to the eight shown on a page, then identify people through tareo or enter OT/process manually. Review destinations and send explicitly. Folder days remain green in the calendar; incomplete captures remain pending. No extra folder-availability line.

FIRST VIEWPORT: Compact heading strip with title, description and actions; date and state navigation in the desktop rail; gallery heading, search and page selection above four photo cards per row at 1440 px. Desktop utility controls are 32 px and card actions 30 px. Narrow layouts reflow the rail and cards, retaining 44 px targets and all operational actions. Identification has a whole-image stage and inspector on desktop, protected dialogs on mobile; day-work context remains optional.

FORM: Code-led local Operate extension shaped directly by the user's corrections. No enclosing module or gallery frame; retain individual card frames, image gutters and contained action footers. Images use contain, cards do not trap wheel scroll, and numeric date arrows stay simple. No new animation. No concept seed or post-build seed applies: new-work.md §3 explicitly exempts local extensions and precisely specified narrow requests from the exploration script.

FINISH: Closed with five valid final desktop/mobile/actual-width and inspector/calendar captures, one detector run ([] before the final outer-frame removal), fresh independent ship review with no material fixes, and this updated brief. 59 frontend tests, final build and diff checks passed. Visual evidence covers the light theme with synthetic data and simulated Drive. Local delivery only; no commit, push, migrations or deployment in this pass.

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

## Contrato vigente: búsqueda, selección y asignación rápida — 2026-10-06

Este contrato responde a la necesidad urgente de encontrar personas, filtrar por día, seleccionar lotes y acelerar la asignación. Sustituye las reglas anteriores de esta superficie donde difieran; las entregas y sus comprobaciones permanecen como historia. Conserva el mundo mineral/grafito/Figtree y los tokens vigentes, sin modificar `DESIGN.md`, `PRODUCT.md` ni `.impeccable/design.json`.

- La barra de día permanece visible encima de la mesa, con día anterior/siguiente y calendario nativo. «Buscar en las fotos» combina todas las palabras de la consulta, sin distinguir tildes ni mayúsculas, sobre persona asignada, número de OT y nombre de archivo. Filtra únicamente la página cargada; cambiar de día limpia esa búsqueda. El lateral conserva estados, mes, enlaces de días y acceso al tareo.
- La mesa de escritorio distribuye 200 px al lateral, el ancho restante a la galería y 344 px al inspector, con separación de 16 px. Las columnas de fotos parten de 220 px y las miniaturas 4:3 muestran la imagen completa mediante `contain`; esta regla sustituye el recorte descrito en el refinamiento anterior. En anchos intermedios se adapta la retícula y en móvil se conserva una columna y diálogos protegidos.
- Al identificar una selección, «Ver foto y datos» y los detalles de captura/destino empiezan plegados para acercar «Buscar trabajador» al principio del panel. La búsqueda de trabajadores parte de Todas las líneas, acepta nombre, apellido o código y exige que coincidan todas las palabras, sin tildes ni mayúsculas. Los filtros de línea y la búsqueda conservan los chips de personas elegidas y el máximo de doce IDs.
- Cada foto mantiene un checkbox con área de al menos 40 px; Mayús + clic añade o quita el rango entre el ancla y la foto, dentro de las fotos seleccionables del filtro. Abrir una vista previa conserva una selección múltiple existente; la asignación guarda únicamente sus fotos y versiones, aunque el inspector muestre otra foto.
- Un borrador de personas o destino protege la selección, el cambio de día, los estados y la paginación; una corrección abierta también protege esos cambios. «Descartar cambios» restaura explícitamente los datos guardados. Cerrar y reabrir la identificación conserva su preparación. Las acciones de guardar permanecen en el pie fuera del cuerpo desplazable del inspector o diálogo.
- «Usar último equipo» ofrece únicamente el último equipo guardado con éxito durante la vida de este componente. Pulsarlo prepara otro borrador que exige guardar de nuevo; no escribe ni publica por sí solo. «Guardar y siguiente» avanza únicamente después del éxito del servidor a una foto `IDENTIFICAR` del filtro y página actuales; si no queda una posterior, usa la primera pendiente de ese ámbito. Un error conserva foto y personas, sin avanzar. Identificar sigue sin publicar automáticamente.
- La sincronización de Drive sigue siendo manual mediante «Sincronizar Drive», sin importación al abrir, cambiar día o recuperar el foco. «Realizar envíos» conserva la autorización explícita y mueve el original a su OT, con versiones y tramos validados. Estas reglas vigentes sustituyen las menciones históricas a sincronización automática y publicación de copias reservadas; la autoridad funcional sigue en `docs/PHOTO_INBOX.md`. Esta iteración no altera esos contratos ni el significado del reloj de captura.

### Evidencia y límites de cierre

Capturas nativas de UI bajo `.impeccable/review/`: `photo-ux-desktop.png` con viewport 1440 × 1000, `photo-ux-mobile.png` con viewport 390 × 844 e identificación en diálogo, y `photo-ux-user.png` en el tamaño real aportado de 410 × 507, desplazado deliberadamente para mostrar selección. `photo-ux-user-top.png` es el suplemento del primer viewport a ese ancho. La captura nativa puede verse suave; no es una exportación completa de página. Se reutilizaron assets ilustrativos y datos sintéticos existentes de la demo; no se generaron imágenes nuevas ni se usaron datos reales de fábrica.

El detector se ejecutó una vez y devolvió `[]`. La revisión fresca pidió proteger la paginación frente a borradores y corrección; se añadió esa guarda y un caso de regresión. La evaluación posterior marcó resuelta la corrección y `disposition: ship`, acotada exclusivamente a esa corrección; no amplía la cobertura a Drive real o al despliegue.

Estado de validación recibido al documentar: pasaron 31 pruebas dirigidas antes de añadir la prueba 32 de protección de paginación. La ejecución frontend completa está pendiente, al igual que la compilación final después de esa guarda; la compilación anterior había pasado. No se presentan esos checks pendientes como aprobados.

La autorización previa del usuario para desplegar en Azure/Docker sustituye la cláusula histórica «No production publication authorized» para el trabajo actual. El despliegue está previsto después de CI; a este cierre documental no se afirma que esté desplegado. Las afirmaciones de no despliegue de cada fase anterior siguen describiendo únicamente esa fase. Este registro se limita a la superficie Fotografías.

Validación posterior al registro: la prueba nueva de paginación pasó (1/1; 31 omitidas) y la compilación final pasó. La suite local completa sufrió tiempos de espera en módulos ajenos a esta superficie tanto con concurrencia por defecto como limitada; se interrumpió y no se declara aprobada. La puerta de publicación exige la suite completa en CI para este commit.

## Refactorización de diseño tras rechazo del usuario — 2026-10-06

La captura del usuario rechaza la galería comprimida, el cuadrado de selección y el panel que apenas deja ver una persona. Esta entrega reemplaza esa composición únicamente en frontend, con el mundo vigente como autoridad. Los contratos históricos anteriores conservan su fecha y quedan sustituidos donde contradigan esta sección.

### Direction contract

THESIS: Elegir fotos en una galería amplia; identificarlas junto a una imagen completa.

OWN-WORLD: Mineral, papel, grafito y Figtree del sistema; visor de grafito, controles nativos y radios cortos.

STORY: Filtrar día, marcar un lote, abrir identificación, buscar personas, guardar y revisar el envío.

FIRST VIEWPORT: Lateral de estados de 200 px y galería amplia. Identificación reemplaza la galería por foto grande y panel de personas; Ampliar usa el viewport.

FORM: Operate, implementación directa dentro de la identidad vigente, sin comp ni sorteo de conceptos: el usuario fijó la superficie y pidió solamente diseño. Selección fuera de la imagen y `contain` en todos los visores.

FINISH: Capturas de escritorio, móvil y ancho del usuario; detector una vez; revisión fresca tras el rechazo y documentación del resultado construido.

### Contrato construido de esta superficie

La implementación observada en `frontend/src/features/labor/PhotoInboxPage.tsx`, `PhotoPeoplePicker.tsx`, `PhotoStage.tsx` y `photoInbox.css` materializa la dirección anterior. Sustituye la composición histórica de galería e inspector simultáneos; conserva la identidad mineral/papel/grafito/Figtree y la autoridad funcional vigente. `PRODUCT.md`, `DESIGN.md` y `.impeccable/design.json` permanecen fuera de esta actualización.

- La galería de escritorio comparte la mesa únicamente con el lateral de 200 px. La retícula usa columnas automáticas de al menos 280 px y miniaturas completas mediante `contain`, solicitadas a 640 px. El checkbox nativo y su texto «Seleccionar» quedan debajo de la imagen, sin cuadrado de selección sobre la foto. Marcar una o varias fotos mantiene abierta la galería; identificar y abrir una fotografía son acciones separadas.
- La identificación de escritorio reemplaza la galería por una foto grande completa, solicitada a 1024 px, junto a un panel de personas de 360 px, reducido a 320 px hasta 1300 px. La foto mantiene su orientación vertical u horizontal sobre un visor de grafito. El panel conserva su altura natural y la lista desplazable permite ver aproximadamente cinco filas de personas en escritorio, con altura máxima de 230 px; no emplea `ResizeObserver` para encogerla al espacio restante. La barra de día y búsqueda se oculta sólo en el detalle para liberar altura y reaparece al volver a la galería.
- «Ampliar» abre un visor que ocupa casi todo el viewport, con cierre explícito y la imagen completa tanto en escritorio como en móvil. Abrir y cerrar la ampliación conserva la preparación de personas. Buscar, filtrar por línea, quitar personas elegidas y el máximo de doce IDs mantienen su comportamiento. Si la vista previa de un lote queda fuera de la selección, el panel advierte que las personas se asignarán únicamente a las fotos seleccionadas; los IDs y versiones seleccionados siguen siendo la autoridad de guardado.
- La tipografía hereda Figtree y mantiene una jerarquía compacta: título de página de 28 px en escritorio y 22 px en móvil, cuerpo de 14 px, controles de 13 px y metadatos de 11–12 px. Los botones principales usan contorno de grafito y fondo transparente en reposo, con relleno de grafito al pasar el puntero. Filas, chips y navegación elegidos usan una superficie neutral. Los tokens de estado y foco siguen vigentes; estas decisiones están limitadas a Fotografías.
- Hasta 700 px, la galería muestra una columna; el archivo y los filtros se despliegan bajo su control. El disclosure nativo «Acciones» recoge acceso a Drive, carga y sincronización, mientras la introducción y la guía de selección se ocultan para acercar la primera foto. La barra persistente de selección se compacta sobre la navegación inferior. La identificación continúa en un diálogo con foco protegido y acciones visibles; la lista de personas adapta su altura al viewport móvil sin el ajuste por observador eliminado.
- «Fotografía de material» conserva su selector de OT y sustituye la asignación de personas según el contrato existente. Guardar personas o material sigue siendo una acción explícita, separada de revisar y confirmar el envío. «Guardar y siguiente», descartar cambios, proteger borradores y cancelar correcciones conservan sus contratos. La sincronización de Drive sigue siendo manual. Esta refactorización no modifica API, reglas de captura/tareo, material, versiones ni el movimiento autorizado al confirmar el envío; no introduce cambios backend.

### Evidencia y límites de esta refactorización

La revisión validó ocho capturas nativas bajo `.impeccable/review/`, ligeramente redimensionadas y suaves; muestran los viewports indicados, no exportaciones de página completa:

- `photo-refactor-gallery.png`: galería en el primer viewport de 1440 × 1000.
- `photo-refactor-editor.png`: identificación a 1440 × 1000, desplazada deliberadamente para mostrar la foto y el panel.
- `photo-refactor-user-gallery-1832.png`: galería en el primer viewport de 1832 × 926, correspondiente al ancho aportado por el usuario.
- `photo-refactor-user-1832.png`: identificación a 1832 × 926, desplazada deliberadamente.
- `photo-refactor-fullscreen.png`: ampliación a 1832 × 926.
- `photo-refactor-mobile.png`, `photo-refactor-mobile-identify.png` y `photo-refactor-mobile-gallery.png`: estados móviles de galería y diálogos a 390 × 844; las galerías muestran su primer viewport.

La demo identifica sus personas e imágenes como sintéticas, reutiliza los assets ilustrativos de IA existentes de landing y opera con Drive en memoria. No generó rasters nuevos ni movió archivos reales. Las capturas no prueban integración con Drive real, comportamiento en un Android físico o despliegue.

La compilación pasó y pasaron 36 pruebas dirigidas, incluida la cobertura actual de `PhotoInboxPage.test.tsx`. El detector se ejecutó una vez y devolvió `[]`; no hubo segunda pasada. La revisión fresca completa posterior al rechazo pidió corregir el tratamiento de los botones principales y la altura móvil. Tras el segundo lote de ajustes, el reviewer validó las ocho capturas, marcó resueltas esas correcciones y no observó regresiones introducidas. Su disposición de cierre está acotada a las correcciones puntuadas; no equivale a una aprobación nueva de toda la integración.

Al registrar este cierre no se habían completado CI completo, commit, push ni despliegue. La autorización previa del usuario para Azure/Docker sigue vigente y la publicación queda condicionada a CI aprobado; no se declara desplegada esta refactorización. No se canonizan la suavidad de las capturas, las dimensiones particulares de esta mesa ni los datos ficticios como reglas del sistema global: son evidencia y decisiones locales de esta superficie.

## Composición construida: evidencia legible y acceso al registro escrito — 2026-10-16

Esta ronda en modo Operate conserva Figtree, papel, mineral y azul de TSM Core. La prioridad confirmada es el registro escrito del tareo; las fotografías lo complementan como evidencia. Esta sección sustituye las decisiones históricas de composición que contradiga únicamente en Fotografías, sin convertirlas en reglas del sistema global.

### Contrato construido de esta superficie

La implementación observada en `frontend/src/features/labor/PhotoInboxPage.tsx` y `photoInbox.css` separa cabecera, día/búsqueda y mesa de fotografías. Cada foto contiene selección y estado, archivo, hora y procedencia, personas o material, destino y acciones; los detalles adicionales continúan plegables. Se evita que los metadatos se extiendan fuera de la tarjeta.

- «Registrar tareo» queda visible en la cabecera, fuera del disclosure «Acciones», también en móvil y tablet, para quienes tienen el permiso de gestión vigente. «Acciones» reúne acceso a la bandeja, subida y sincronización. La fecha y la búsqueda forman una barra propia; navegación de estados y herramientas de archivo mantienen su agrupación separada.
- En escritorio la mesa usa lateral de 216 px, galería en el espacio restante y separación de 18 px. Las columnas de galería parten de 260 px; el marco de la miniatura tiene 160 px de alto y muestra la imagen completa con `contain`. La selección permanece fuera de la imagen. Al identificar se conserva el detalle con fotografía grande y panel de personas, y la ampliación muestra la foto completa.
- Entre 701 y 1099 px la galería tiene dos columnas y marcos de 184 px. Archivo y filtros se despliegan bajo su control. Hasta 700 px cada tarjeta usa una miniatura lateral de 100 px de ancho junto a archivo, hora, personas y destino; selección/estado quedan encima y las acciones debajo a ancho completo. Los controles principales de esta composición alcanzan 44 px. En el viewport móvil final se ve la identidad y el estado de una fotografía junto con sus acciones.
- El enlace visible a Tareo lleva el día seleccionado mediante `/labor?date=`. Su guarda impide salir mientras haya operación o sincronización activa, borrador de personas/material, corrección abierta o archivos en la cola de carga; informa que hay que terminar, guardar o descartar lo pendiente. Ambas superficies validan la fecha recibida por query y recurren al día de negocio actual si no representa una fecha válida en formato `YYYY-MM-DD`.

Se conservan selección múltiple, identificación y corrección explícitas, material, revisión previa al envío y sincronización manual. Esta ronda no cambia APIs, RBAC, backend, cálculos ni movimientos de Drive. `DESIGN.md`, `PRODUCT.md` y `.impeccable/design.json` conservan su autoridad; no se actualizan con estas decisiones locales.

### Evidencia y límites de cierre

La autoridad de evidencia de esta ronda es `.impeccable/review/labor-photo-2026-10-16/README.md`. `fotos-user-1832.png` muestra escritorio 1832 × 926 y `fotos-mobile.png` el viewport 390 × 844 tras las correcciones. `fotos-tablet.png`, a 820 × 900, acredita dos columnas y filtros plegables, pero precede a extraer «Registrar tareo» de «Acciones». `fotos-vacio.png` es un estado complementario anterior al último ajuste móvil. Los datos e imágenes son ficticios y Drive está simulado; la fixture de Tareo no permite registrar datos. No hubo escrituras operativas ni comprobación de Drive real.

Los anchos se verificaron en un iframe del mismo origen, dado que el override del navegador fue irregular. Las capturas móviles finales combinan dos capturas nativas del mismo iframe de 390 × 844, con la página exterior a `scrollY` 0 y 176 y sin mover el contenido interno. Las exportaciones 1176 × 659 del viewport exterior 1191 × 668 se normalizaron a coordenadas CSS antes de recortar 390 px y unir 668 más 176 filas; los originales `*-mobile-top.jpg` y `*-mobile-bottom.jpg` permanecen en la evidencia. Se conservaron texto, controles y posiciones. Es una comprobación de presentación responsive, sin acreditar un teléfono físico.

Validación conjunta informada: tipos y compilación final correctos; 93 pruebas dirigidas de LaborPage, LaborDesktop, LaborBulkEntry, LaborScopeFlow y PhotoInboxPage correctas. Tras añadir una prueba de la guarda del nuevo enlace al tareo, pasaron las 39 pruebas de PhotoInboxPage: son 94 casos distintos acumulados, no la suma de ejecuciones repetidas. Dos timeouts iniciales de Alcance pasaron al ejecutar sin competencia entre workers. La expectativa del enlace a fotografías se actualizó por conservar la fecha. El detector se ejecutó una vez y devolvió `[]`.

La primera revisión independiente puntuó Tareo 8,6 y Fotografías 8,7 y pidió tres correcciones móviles. La segunda marcó las tres resueltas y puntuó ambas superficies 9,1/10, con disposición `ship` limitada a esas correcciones y a la evidencia revisada. No es una garantía global de integración ni de Drive real. No hubo commit, push ni despliegue en esta ronda; se preservaron los cambios preexistentes de `labor.css` y del brief de Tareo.

### Ajustes directos del usuario — 16/10/2026

La navegación entre días usa Anterior / fecha / Siguiente en un control integrado, sin flechas. El lateral mide 196 px; Tareo del día y Abrir carpeta del día son controles contenidos, el mes está centrado y el resumen de cada día reparte fecha/cantidad en la primera fila y enviadas en la segunda. El marco de selección usa outline de 3 px, azul de progreso y una superficie suave, conservando dimensiones de la retícula.

El estado vacío ocupa todo el ancho útil: se eliminó la regla histórica max-width: 65ch que lo limitaba a la izquierda. Cada OT del contexto agrupa trabajo/personas con un recuadro de horarios; cada tramo activo tiene persona, rango, duración y aviso nocturno en su propio bloque. Sin cambios de API, permisos, guardado ni envío de fotos.

Validación: 40 pruebas dirigidas de PhotoInboxPage y compilación correctas, incluyendo tramos activos, exclusión de inactivos y aviso del día siguiente. La revisión independiente marcó los siete puntos resolved, disposición ship al alcance de esos cambios. Evidencia local: fotos-controles-compactos.jpg, fotos-tareo-encuadrado.jpg, fotos-vacio-ancho-completo.jpg y fotos-controles-mobile.jpg en .impeccable/review/labor-photo-2026-10-16/. Fixtures ficticias; la captura móvil sólo muestra el tramo superior del iframe de 390 × 844. La vista de ejemplo ?horarios=1 permite inspeccionar dos tramos sin alterar la fixture habitual. Sin despliegue.

### Corrección tras rechazo de los encuadres — 16/10/2026

El usuario rechazó los siete ajustes de acabado anteriores y aclaró que quería restaurar las flechas de forma más sutil, sin cambiar toda la composición. Esta revisión sustituye únicamente esos acabados: chevrons de 20 px en botones planos de 34 px (44 px en pantallas táctiles), fecha compacta centrada, entradas de Tareo y carpeta sin recuadros individuales, días como filas con tono de selección, mes centrado sin envolvente adicional. Se conserva el marco azul de selección solicitado expresamente.

En Tareo del día, OT y horarios se separan por líneas finas y los tramos usan fondo suave sin bordes anidados. Se quitó la explicación repetida del encabezado exterior. El estado vacío sigue llenando el ancho del panel con fondo suave y sin borde punteado. No se alteran permisos, acciones, borradores, API ni envío.

La compilación pasó. El control local del navegador estaba desactivado en Work durante esta corrección: no se tomaron nuevas capturas y no se afirma aprobación visual ni una nueva puntuación. Las capturas de la sección previa corresponden al acabado rechazado, no al resultado de esta corrección. La revisión disponible de esta pasada se limita al código y pruebas.

Validación de la corrección: 40 pruebas dirigidas de Fotografías pasaron en la repetición completa. La primera ejecución detectó un resultado intermitente del refresco de material móvil antes de recibir el estado actualizado; no se modificaron lógica ni expectativas para ocultarlo. La revisión de código de los siete puntos no encontró pérdida de handlers ni permisos, y corrigió el área de las flechas a 44 × 44 px también con pointer: coarse en pantallas grandes. No sustituye revisión visual del resultado.

### Cinco ajustes de identificación y fecha — 16/10/2026

El buscador de personas separa la lupa y el campo en columnas distintas para impedir su superposición con nombre/apellido/código. Telecom es la línea inicial y la línea al abrir una corrección; siguen disponibles Grating y Todos, conservando personas seleccionadas al filtrar. La fecha del día pierde borde/fondo y mantiene una separación compacta respecto a los chevrons sutiles.

La vista de detalle usa extremos comunes: grid stretch, formulario flexible con acciones al pie e imagen contenida sin imponer altura intrínseca. Se retiró el aviso al intentar abrir otra foto con un borrador: las aperturas quedan deshabilitadas, el borrador se conserva y se puede guardar o descartar desde sus controles.

Validación: 42 pruebas de PhotoInboxPage y compilación correctas. Se cubrieron el filtro inicial, cambios de línea sin perder selección y regreso a galería sin perder el borrador ni emitir el aviso retirado. Revisión independiente de fuente sin bloqueos nuevos; no sustituye revisión visual. Control del navegador desactivado: sin nuevas capturas ni puntuación visual. Sin commit, push ni despliegue.

### Selección sin desplazamiento y fecha compacta — 16/10/2026

La barra de selección de escritorio sale del flujo de la galería y se muestra flotante al pie, de modo que seleccionar una o todas las fotos no añade una fila encima de las miniaturas. Se mantiene espacio inferior constante para poder desplazar las últimas tarjetas por encima de la barra. Sus acciones y protección de borradores se conservan.

El grupo de fecha reduce su columna central de 132 a 108 px (124 px en controles táctiles), sin espacio entre columnas y con menor separación vertical de la etiqueta. El foco de teclado usa una línea inferior discreta en lugar del contorno azul; el icono nativo de calendario sigue oculto.

Compilación y 42 pruebas de PhotoInboxPage correctas. La revisión visual nueva no pudo realizarse: el control del navegador permanece desactivado en Work. Se usaron las capturas aportadas para localizar el salto, sin afirmar una nueva puntuación visual.

### Apertura directa del calendario y remates finales — 16/10/2026

La fecha abre el selector nativo al pulsarla y también con Enter/Espacio; se retiraron contorno y línea inferior. El foco de teclado sólo cambia suavemente el fondo. Se conserva la edición nativa y el bloqueo por borrador. El enlace Abrir carpeta del día desplaza su texto 6 px a la derecha. En detalle, el espacio inferior pasa de 112 a 20 px; la reserva inferior de la galería permanece para su barra flotante. La indicación junto a Volver a la galería tiene fondo de superficie y padding, sin un borde adicional.

Validación: 43 pruebas de PhotoInboxPage y compilación correctas, con un caso nuevo para apertura por clic y teclado. Sin nuevas capturas: el control del navegador continúa desactivado. No se afirma aprobación visual ni puntuación nueva.

### Navegación de fotos estable y tarjetas compactas — 16/10/2026

El detalle fija la altura compartida del visor/formulario en max(720px, 100dvh - 260px), con track minmax(0,1fr), anclaje de scroll desactivado en esa región y cuerpo del inspector desplazable. Las personas seleccionadas, sus chips y los detalles dejan de aumentar la altura de la página al cambiar entre fotografías. Se mantiene la imagen completa con object-fit contain y los controles al pie. El margen inferior del detalle se reduce a 12 px.

Las tarjetas de galería reducen la miniatura de 160 a 136 px, la banda de selección, padding y separación de metadatos; persona/etiqueta comparten fila cuando caben y los disclosures pasan a 24 px. No se ocultan los nombres ni se eliminan acciones o detalles. Las reglas de controles táctiles y composición móvil siguen vigentes.

Validación: 43 pruebas de PhotoInboxPage y compilación correctas; diff sin errores. No hay captura nueva por control del navegador desactivado, por lo que el scroll y el acabado no se acreditan como verificados en render.

### Detalles largos sin crecer la galería — 16/10/2026

El cuerpo de datos de cada tarjeta tiene una altura estable de 164 px (box-sizing border-box y flex-basis sin crecimiento/contracción). Los detalles de estado y estructura/lote siguen usando su disclosure nativo. Si el contenido abierto excede la región, se desplaza dentro del cuerpo con scrollbar fino y overscroll contenido; no altera la altura de la fila ni desplaza las fotografías siguientes. Se preserva todo el texto y los botones de acción permanecen fuera de la región desplazable. La altura también se aplica a la composición móvil.

Compilación correcta y diff sin errores. No hay una nueva comprobación visual por el control de navegador desactivado.

### Filas de OT delimitadas — 16/10/2026

A petición del usuario, cada OT del tareo del día recupera un contorno individual discreto de 1 px, radio de 6 px, padding de 16 px y separación de 10 px respecto a la siguiente. Las columnas de trabajo/personas y horarios conservan su división interna. En móvil se apilan dentro del mismo marco con padding de 12 px y una línea horizontal entre ambos grupos. Sin cambios de contenido, consultas ni acciones. Compilación y diff correctos; ajuste de CSS sin nueva captura visual.

### Revisión adaptable previa al commit — 16/10/2026

El usuario aprobó el acabado final de escritorio de ambos módulos. Se revisó la cascada de móvil/tablet y se ajustaron objetivos táctiles, el encabezado del tareo en anchos menores de 381 px y el ancho del botón de selección de fotografías. Pasaron las 127 pruebas de los 11 archivos del área labor y la compilación de producción. El detalle de alcance y limitaciones está en `.impeccable/review/labor-photo-2026-10-16/responsive-validation.md`.

La herramienta de navegador sigue desactivada en Work. No se acredita revisión visual actual de móvil/tablet ni nuevas capturas; queda pendiente habilitar ese acceso. La aprobación del usuario se limita al escritorio, sin inferir aprobación móvil/tablet a partir de las capturas antiguas.
