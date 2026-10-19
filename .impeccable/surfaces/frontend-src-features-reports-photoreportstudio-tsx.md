---
version: 1
slug: "frontend-src-features-reports-photoreportstudio-tsx"
primary_target: "frontend/src/features/reports/PhotoReportStudio.tsx"
related_targets: ["frontend/src/features/reports/components/TemplateGallery.tsx", "frontend/src/features/reports/components/PhotoPicker.tsx", "frontend/src/features/reports/components/ReportSheet.tsx", "frontend/src/features/reports/photoReportStudio.css", "frontend/src/features/reports/usePhotoReportDraft.ts", "frontend/src/features/reports/api.ts", "frontend/src/features/reports/photoReportDocument.ts", "frontend/src/features/reports/photoReportPrint.js", "frontend/src/features/reports/photoReportDocument.test.ts", "frontend/src/features/reports/PhotoReportStudio.test.tsx", "frontend/src/features/reports/PhotoReportEditing.test.tsx", "frontend/src/features/reports/PhotoReportStudioPage.test.tsx", "backend/controllers/api_v1_controller.py", "backend/services/photo_report_builder.py", "backend/tests/test_photo_report_letterhead.py", "backend/tests/test_photo_report_templates.py", "backend/tests/test_photo_media_performance.py", "frontend/src/report-local-preview.tsx"]
---

# Reporte fotográfico — extensión local de la interfaz

Mode: Operate. Escritorio primero, dentro de PRODUCT.md y DESIGN.md. Se conserva generación, plantillas, edición, fotos y borradores. La ampliación de «Guardar PDF» corrige el enlace entre el documento generado y la impresión, incluido su botón en backend. El refinamiento posterior de cabecera añade campos opcionales a la solicitud de generación y agrupa el membrete de Mosaico; su alcance es el reporte y conserva los datos de la OT de origen y el resto de Reportes. «Volver a la OT» debe abrir `?section=photos`. El usuario pidió explícitamente retirar tanto la ruta superior como el indicador numerado de pasos; no volver a introducirlos.

## Direction contract

THESIS: Comparar tres documentos reconocibles, después completar y elegir fotos en una mesa de edición clara.

OWN-WORLD: Figtree, lienzo mineral, papel y grafito; azul industrial sólo para acción y selección. Cabecera contenida y página abierta, sin marco general.

STORY: Elegir plantilla, editar datos/fotos por proceso, generar; cambiar de plantilla conserva el trabajo y volver mantiene el contexto de Fotografías de la OT.

FIRST VIEWPORT: Cabecera contenida con título y OT en una fila, retorno y franja de proyecto; encabezado y descripción de selección contenidos juntos antes de las tres tarjetas de plantilla con páginas verticales, miniaturas reales de la OT cuando existan y acciones integradas. Sin migas de navegación ni indicador de pasos. En edición, barra superior de ancho completo con «Cambiar plantilla», documento amplio y panel lateral persistente de procesos y generación.

FORM: Extensión del mundo y flujo existentes. Sin seed, conforme a new-work.md §3: las extensiones locales y solicitudes estrechas se resuelven directamente.

FINISH: Revisión limitada de escritorio/móvil/ancho real, regresión del retorno, pruebas de reporte y compilación; detector una vez, revisión independiente y documentación final. Entrega local, sin publicar.

## Quality bar

- Plantillas comparables como páginas, no como barras anchas abstractas; fotos de ejemplo de la OT no implican selección.
- Controles compactos en escritorio, 44 px en móvil; foco visible y contenido sin desborde.
- Cabecera agrupada; no encerrar toda la página en un recuadro. Tarjetas con margen interior y pie de acción asociado.
- Elección y edición directas, sin ruta ni pasos numerados. Selección y borrador conservados al cambiar; panel de procesos utilizable en escritorio.
- Retorno inequívoco a Fotografías; no pérdida del contexto de la OT. Los campos opcionales de cabecera modifican sólo los datos del reporte, sin editar la OT de origen; clientes anteriores que omiten esos campos conservan su fallback.
- Sin animaciones decorativas ni cambio del sistema visual global. Se conservan las tres plantillas impresas; Mosaico agrupa logo, título y control dentro de un solo membrete.

No hay comp nuevo aprobado; la captura de la implementación anterior `photo-report-2026-10-19/before-desktop.jpg` es referencia crítica, no objetivo de fidelidad. Las preferencias de la conversación sobre márgenes, acciones agrupadas, cabecera y ausencia de marco general se heredan a esta extensión.

## Registro de la implementación — 19/10/2026

- **Lenguaje conservado:** Figtree, lienzo mineral, papel blanco, grafito y azul industrial para selección y acciones. La cabecera compacta queda contenida; el módulo sigue abierto. Tres tarjetas con margen interior y acciones asociadas muestran páginas verticales, metadatos reales de cada plantilla y miniaturas disponibles de la OT. Esas fotos son ilustrativas hasta que el usuario las elige.
- **Edición:** hoja amplia y panel de procesos persistente de 300 px en escritorio (270 px entre 1024 y 1199 px); bajo 1024 px el panel pasa arriba. Controles principales de 32 px en escritorio y mínimos de 44 px en móvil o puntero grueso; foco visible. El placeholder de notas usa el gris existente `--rs-muted` (#5a6470, 6.01:1 sobre blanco). El logo existente se incluye como recurso del frontend para evitar la dependencia de `/static`; no se crea identidad nueva.
- **Flujo:** cambio de plantilla conserva texto y selección; el selector mantiene el proceso como título y el contexto de OT debajo. El retorno usa `/orders/<número>?section=photos`, cubierto tanto al entrar por número canónico como por ID numérico. La ruta superior y los pasos numerados permanecen retirados. Los estilos locales se cargan después de `reports.css`, sin convertir esta composición en regla global.

### Refinamiento de cabecera y datos del proyecto

- **Jerarquía de la página:** el título «Reporte fotográfico» y la referencia OT comparten fila; cliente y descripción ocupan una franja de proyecto inferior. El encabezado y la descripción de selección comparten contenedor. En edición, «Cambiar plantilla» pasa a una barra superior de ancho completo; se retira la sección de plantilla del panel lateral. El módulo completo sigue abierto, sin marco envolvente, ruta superior ni pasos numerados.
- **Membrete Mosaico:** la hoja de edición usa márgenes interiores de 32 px arriba, 36 px a los lados y 28 px abajo. Logo, título y tabla de control forman tres zonas contiguas de un solo membrete tanto en la hoja como en el HTML generado. El panel de datos tiene 16 px de relleno y separación vertical, con 20 px entre columnas.
- **Seis campos editables:** Cliente, Site, Estructura, Orden (OT), Proceso y Fecha inicio se guardan y restauran con el borrador, participan en el reinicio y se conservan al cambiar de plantilla. Proceso toma el valor de la plantilla hasta que el usuario lo edita. La generación envía explícitamente los seis campos, incluso vacíos: borrar un valor no recupera el de la OT al exportar.
- **Contrato acotado:** `client_custom`, `order_number_custom` y `process_custom` amplían la solicitud existente como campos opcionales; backend valida su tipo y longitud. Los seis valores se aplican únicamente al diccionario del reporte y se escapan en las tres plantillas. La OT y su cliente de origen no se modifican. La omisión de claves por clientes anteriores conserva los valores de respaldo existentes.

### Alcance de «Guardar PDF»

El botón anterior dependía de `onclick="window.print()"`, bloqueado por la CSP heredada del documento Blob. El constructor ahora emite `data-photo-report-print`; `preparePhotoReportDocument` retira el atributo antiguo y añade un script externo diferido con URL absoluta del mismo origen. `photoReportPrint.js?url&no-inline` fuerza un archivo separado en la compilación, y el clic llama directamente a `window.print()`. No imprime al cargar ni debilita la CSP; se conserva el formato del documento y el botón queda oculto al imprimir. La vista local simula la generación con el mismo botón, sin modificar una OT ni Drive reales.

### Evidencia y límite de cierre

Paquete: `../review/photo-report-2026-10-19/README.md`. `desktop.jpg` (1440 × 1000), `desktop-1024.jpg` (1024 × 900), `editor.jpg`, `picker.jpg` y `return-photos.jpg` documentan la etapa anterior de plantillas, edición, selección y retorno a Fotografías. Todas las capturas disponibles preceden al último refinamiento de cabecera y no acreditan su resultado final. El detector se ejecutó una vez en la etapa anterior y devolvió `[]`; no se repitió ni sustituye capturas actuales.

Validación del refinamiento: 42 pruebas frontend correctas en `header-tests.txt` y compilación correcta en `header-build.txt`. La repetición backend dirigida pasó 22 pruebas en `header-backend-tests.txt`: validación de los nuevos campos, seis vacíos explícitos, conservación de la OT original y plantillas, incluidos tres casos de escape de los seis campos. La ejecución backend inicial más amplia tuvo 91 pruebas correctas y un fallo de preparación en una nueva aserción por falta de contexto Flask; se corrigió con `app.app_context()` y pasó la repetición dirigida. No se afirma una repetición completa de las 92. La comprobación de diferencias quedó limpia salvo el aviso habitual de CRLF.

`header-finish-review.md` conserva **disposition: recapture**: no quedan hallazgos de código accionables en el alcance inspeccionado tras corregir la exportación de vacíos, pero no hay aprobación visual. Faltan capturas actuales de selección y edición desde el inicio del documento a 1440 px, al ancho real del usuario de 1480 × 668 y a 390 px, que permitan revisar cabeceras, las seis entradas editables, acciones y panel de procesos. `finish-review.md` también quedó en recapture; `mobile-first.jpg` sigue siendo provisional y muestra la ruta y los pasos eliminados. La herramienta de navegador está desactivada en Work settings y se respetó ese ajuste sin sortearlo; tampoco se verificó visualmente el diálogo nativo de impresión. El servidor de vista previa local permanece en el puerto 5175; la solicitud de abrir su terminal quedó en cola, sin confirmación de que estuviera visible. No hay aprobación visual completa ni afirmación de entrega a producción. Entrega local, sin commit, push, despliegue o migración.

**No canonizado:** las miniaturas ilustrativas, la composición de esta página y la comprobación responsive pendiente no se promueven a reglas globales ni a aprobación final.
