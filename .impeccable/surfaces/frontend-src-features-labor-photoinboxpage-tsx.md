---
version: 1
slug: "frontend-src-features-labor-photoinboxpage-tsx"
primary_target: "frontend/src/features/labor/PhotoInboxPage.tsx"
related_targets: ["frontend/src/features/labor/photoInbox.css", "frontend/src/features/labor/photoApi.ts", "docs/PHOTO_INBOX.md"]
---

# TSM Core — Fotografías de planta Operate surface brief

- **Mode:** Operate.
- **Scope:** nueva ruta `/labor/photos` dentro del mundo vigente de `DESIGN.md`, con verdad de producto en `PRODUCT.md`. Es una extensión local, sin reemplazo de identidad ni nuevos tokens globales.
- **Audience and job:** personal de planta carga las fotografías del día antes de identificar trabajadores; después selecciona una o varias, asigna IDs, revisa las propuestas del tareo y autoriza explícitamente su envío a las OT.
- **Delivery:** galería diaria local con 0079 después de 0077. La demo usa SQLite desechable y almacenamiento Drive simulado; no se migró ni desplegó esta fase en producción. Asociación a piezas del packing list queda para después.

## Direction contract

THESIS: Store the whole day first, identify people together, review destinations, then authorize delivery.

OWN-WORLD: Existing mineral canvas, graphite and Figtree; one frame per native control, borderless sections, photographs carry the gallery.

STORY: Month and day, multi-file upload, select photographs, assign worker IDs in a batch, review proposed OT/process, send explicitly. Incomplete captures stay pending.

FIRST VIEWPORT: Header and month, horizontal populated days plus native day control, flat upload strip, photo grid with 280px identification sidebar. Mobile stacks gallery then identification; batch review is a full-width flat table.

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
