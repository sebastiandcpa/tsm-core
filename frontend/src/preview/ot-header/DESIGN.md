---
name: TSM Core · Propuestas de cabecera de OT
description: Cinco cabeceras comparables; E Editorial es la dirección elegida, con editor de foto solo en la demostración.
colors:
  tsm-brand-solid: "#24439a"
  tsm-brand-strong: "#1b3478"
  tsm-bg-selected: "#e9eef9"
  tsm-fg-selected: "#24439a"
  tsm-bg-canvas: "#edf0f1"
  tsm-bg-surface: "#fbfcfc"
  tsm-bg-surface-subtle: "#f3f5f5"
  tsm-bg-track: "#dce2e5"
  tsm-bg-hover: "#f0f4f6"
  tsm-fg-default: "#1c262e"
  tsm-fg-subtle: "#596873"
  tsm-fg-inverse: "#ffffff"
  tsm-border: "#d3dadd"
  tsm-border-selected: "#5470bd"
  tsm-border-focus: "#24439a"
  tsm-progress-fg: "#2156c4"
  tsm-progress-bg: "#e9effc"
  tsm-progress-border: "#b5c7ef"
  tsm-success-fg: "#0f7755"
  tsm-success-bg: "#e3f6ee"
  tsm-danger-fg: "#bc2b2b"
  tsm-border-strong: "#aeb9bf"
typography:
  title:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "30px"
    lineHeight: 1.1
    letterSpacing: "-.03em"
  body:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "13px"
    lineHeight: 1.5
  data:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    letterSpacing: "-.025em"
    fontFeature: "tabular-nums"
  editor-title:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "22px"
    lineHeight: 1.2
    letterSpacing: "-.02em"
rounded:
  tsm-radius-control: "4px"
spacing:
  tsm-space-2: "8px"
  tsm-space-3: "12px"
  tsm-space-4: "16px"
  tsm-space-5: "20px"
  tsm-space-6: "24px"
components:
  header-a:
    backgroundColor: "{colors.tsm-bg-surface}"
    textColor: "{colors.tsm-fg-default}"
    rounded: "12px"
    padding: "22px 24px 18px"
  header-b-order:
    backgroundColor: "{colors.tsm-brand-solid}"
    textColor: "{colors.tsm-fg-inverse}"
    rounded: "12px 0 0 12px"
    padding: "26px"
  header-c-measurement:
    backgroundColor: "{colors.tsm-bg-selected}"
    textColor: "{colors.tsm-fg-selected}"
    padding: "20px 24px"
  header-d-index:
    backgroundColor: "{colors.tsm-bg-surface}"
    textColor: "{colors.tsm-fg-default}"
    rounded: "12px"
    padding: "20px 24px"
  header-e-story:
    backgroundColor: "{colors.tsm-bg-surface}"
    textColor: "{colors.tsm-fg-default}"
    rounded: "14px"
  header-e-copy:
    padding: "28px 36px"
    typography: "{typography.title}"
  header-e-dates:
    backgroundColor: "{colors.tsm-bg-surface}"
    rounded: "12px"
    padding: "18px 24px"
  cover-editor:
    backgroundColor: "{colors.tsm-bg-surface}"
    textColor: "{colors.tsm-fg-default}"
    rounded: "14px"
    width: "min(1000px,100%)"
  cover-editor-body:
    padding: "24px"
  cover-editor-preview:
    backgroundColor: "{colors.tsm-bg-surface-subtle}"
    rounded: "8px"
  proposal-selector:
    backgroundColor: "{colors.tsm-bg-surface}"
    textColor: "{colors.tsm-fg-default}"
    rounded: "12px"
    padding: "16px 20px"
---

# Design System: TSM Core · Propuestas de cabecera de OT

## Overview

**Creative North Star: "Metrología de planta"** — herencia del sistema existente, sin una nueva dirección global.

Este documento describe exclusivamente las [cinco cabeceras](HeaderProposals.tsx) cargadas por [la entrada de preview](../../../ot-selected-preview.html). A–D conservan sus composiciones; **E · Editorial** es la dirección elegida por el usuario a partir de su captura: suministro con presencia a la izquierda y fotografía a la derecha. El editor de fotografía es una propuesta para el administrador de la demostración. Los diez módulos aprobados conservan su diseño y comportamiento; la cabecera habitual de la aplicación sigue vigente.

La autoridad local comprende el [contrato A–D](../../../../.impeccable/surfaces/ot-header-proposals.md), el [contrato editorial](../../../../.impeccable/surfaces/ot-editorial-header.md), los [tokens reales](../../styles/tokens.css), el [CSS compartido](headerProposals.css) y el [CSS editorial](editorialHeader.css). El frontmatter registra un subconjunto de valores claros y medidas observadas; no crea tokens CSS ni sustituye el sistema global. El tema oscuro continúa resolviéndose por los mismos nombres de tokens. [PRODUCT.md](../../../../PRODUCT.md) aporta la identidad industrial, precisa y operativa.

**Key Characteristics:**

- Cinco topologías con datos y acciones compartidos; E responde a la referencia elegida.
- Figtree, Carbon, cifras tabulares y superficies minerales existentes.
- Movimiento visible y finito, limitado a la cabecera.
- Reflujo móvil que conserva identidad, valores y acciones.
- Fotografía y encuadre por OT guardados solo en este navegador, con borrador cancelable.

La [revisión final](../../../../.impeccable/review/ot-header-proposals/reviewer.md) concluyó `ship` tras inspeccionar 22 capturas. Su evidencia incluye 70 pruebas en tres archivos y ambos temas; este registro documenta esa revisión y las fuentes, sin una nueva ronda visual.

Para E, el [paquete de revisión](../../../../.impeccable/review/ot-editorial-header/reviewer-packet.md) registra 75 pruebas y compilación correcta. La [revisión](../../../../.impeccable/review/ot-editorial-header/finish-review.md) pidió corregir el solapamiento del recorte móvil; el [veredicto](../../../../.impeccable/review/ot-editorial-header/finish-verdict.md) lo declara resuelto y `ship` exclusivamente para esa corrección. No certifica nuevamente toda la superficie ni A–D o los módulos anteriores.

## Colors

### Primary

El **azul de ingeniería** existente identifica acciones y selección. B lo usa como plano de identidad; C usa el fondo y la tinta de selección para su instrumento de avance. La tinta inversa siempre procede del token, incluido su cambio a tinta oscura sobre el acento claro del tema oscuro.

### Tertiary

El **cobalto de proceso** conserva su papel semántico en el estado En Proceso y en la luz transitoria. El relleno de progreso continúa usando el acento de marca del componente compartido. El **verde de confirmación** se reserva para el aviso de elección local.

E usa también la superficie y tinta de confirmación para el resultado del guardado local; la tinta de error y el borde fuerte existentes identifican errores del archivo y el control de carga.

### Neutral

El **lienzo mineral**, **papel**, **papel sutil**, **pista de datos**, **tinta principal**, **tinta auxiliar** y **divisiones finas** heredan sus roles de TSM. Los fondos, bordes y textos se actualizan con `data-theme`; las propuestas no añaden una paleta propia ni rampas sintetizadas. La luz mezcla los tokens vigentes con transparencia.

La foto de E conserva dos superposiciones legibles en ambos temas: leyendas blancas sobre grafito translúcido (`rgb(17 26 34 / .9)`) y botón de papel claro con tinta oscura. Este botón usa valores claros fijos coincidentes con la paleta; el resto del editor hereda el tema. La luz fotográfica es blanca translúcida, con opacidad final cero.

## Typography

Una sola familia, **Figtree**, distingue identidad, cifras y auxiliares mediante tamaño y peso. La entrada carga los pesos existentes (400, 500, 600 y 700). Los íconos proceden de [Carbon mediante Icon](../../shared/ui/Icon.tsx), con lienzo SVG de 32 unidades y relleno `currentColor`; no se usan caracteres como íconos.

El número de OT sigue el rol `title`; D lo amplía (38 px), y todas las alternativas lo reducen en móvil (27 px). Cliente y descripción ocupan hasta 70 caracteres de ancho, permiten partir texto largo y se reducen en móvil (12 px). El cliente tiene peso (600). Las cifras siguen el rol `data`: B/C amplían el porcentaje (32 px), C reduce sus cantidades (22 px). El denominador de elementos se conserva (15 px); las etiquetas usan (12 px) y los auxiliares (11 px). Toda la cabecera usa cifras tabulares.

Ese párrafo describe A–D. En E, OT y cliente forman una línea factual (12 px), y el suministro ocupa el título: la cascada efectiva del preview conserva el rol `title` de (30 px), interlínea (1.1) y tracking (−.03 em); en móvil queda en (27 px). `headerProposals.css`, cargado después, prevalece sobre la escala fluida y el tamaño móvil declarados en el CSS editorial. El suministro se equilibra hasta (28 ch; 30 ch en móvil). Cantidad documental (28 px), fechas (17 px; 15 px desde 1100 px), datos de producción (18 px) y título del editor (`editor-title`) sostienen la jerarquía; fechas pendientes (13 px) y auxiliares de fuente/leyenda (11 px) conservan su lectura secundaria.

## Layout

| Propuesta | Composición implementada | Adaptación móvil |
| --- | --- | --- |
| A · Franja | Identidad y acciones arriba; situación y tres cantidades en un renglón dividido; avance a todo el ancho debajo. | La situación queda encima de las cantidades; las acciones bajan a una fila propia. |
| B · Doble plano | Dos columnas (0.9fr / 1.1fr): identidad y acciones sobre acento; avance, cantidades y situación sobre papel. | Los planos se apilan, conservando acento arriba y papel debajo. |
| C · Tramos | Identidad y acciones; banda central con situación y medidor graduado; cantidades agrupadas al pie. La pista se divide cada 10% y la regla marca 0, 25, 50, 75 y 100%. | Situación y medidor se apilan; las cantidades conservan tres columnas. |
| D · Ficha lateral | Identidad abierta sobre el lienzo, situación y acciones a la izquierda; avance y cantidades en un índice vertical a la derecha. | El índice completo pasa debajo de la ficha. |
| E · Editorial | Dos mitades (1.1fr / .9fr), mínimo de altura (320 px): identidad, suministro, destino, cantidad, estado y acciones a la izquierda; foto a la derecha. Cinco fechas y seguimiento debajo. | Desde (760 px), texto y foto se apilan; la foto conserva mínimo (210 px), fechas en dos columnas y seguimiento debajo. |

En el primer umbral compartido (1120 px), selector y acciones pueden envolver; A pasa las cantidades a lectura vertical dentro de cada columna, y C retira solo los auxiliares redundantes. En el segundo (680 px), se apilan A–D, los márgenes internos bajan, y las acciones de OT alcanzan (44 px) de alto. El selector mantiene cinco opciones de (52 px) y sus utilidades ocupan una fila; en escritorio su pista alcanza (720 px). No se promete que todo el prototipo móvil quepa sin desplazamiento.

E agrupa sus bandas con separación (12 px). La copia usa `header-e-copy`; desde (1100 px) baja a (24 px), y desde (760 px) a (22 px). Las fechas usan `header-e-dates`, con (16 px) de separación; desde (1100 px), relleno (16 px), y en móvil separación (18 px / 16 px). El seguimiento usa columnas (1fr / 1.65fr), separación (32 px) y relleno (8 px / 24 px), ajustados a (1fr / 2fr) desde (1100 px) y a una columna desde (760 px).

El editor presenta vista previa y ajustes en columnas (1.35fr / 1fr, mínimo de ajustes 240 px), separados por (24 px). Su alto máximo es (100dvh − 40 px); el cuerpo desplaza y cabecera/pie permanecen fuera de ese desplazamiento. En móvil el máximo es (100dvh − 24 px), el cuerpo usa **flujo de bloques**, relleno (16 px) y margen (18 px) antes de ajustes. La vista previa ocupa todo el ancho y conserva la relación de aspecto medida en la foto real al abrir; no se comprime para encajar una fila. La leyenda permanece dentro del recorte, y carga/ajustes siguen debajo. Guardar/cancelar y herramientas alcanzan (44 px); los rangos, (36 px).

## Elevation & Depth

La cabecera se separa por tono, borde y espacio, sin sombras propias añadidas. A y C usan una superficie bordeada; B obtiene profundidad de la separación entre acento y papel; D deja respirar la identidad y delimita el índice. La luz de A ocupa la pista horizontal real (6 px) y desaparece al terminar; C ilumina temporalmente la banda de medición. Es iluminación digital transitoria, sin material físico fingido.

La ausencia de sombras anterior corresponde a A–D. E conserva esa separación tonal en sus bandas; solo el botón sobre la fotografía añade una sombra de contraste (`0 3px 12px rgb(0 0 0 / .16)`). El editor reutiliza la superposición del modal compartido.

## Shapes

Los contenedores locales usan esquinas suaves (12 px) y divisiones (1 px); el selector tiene una pista (8 px) y una selección (5 px). Los controles heredan `tsm-radius-control`. La insignia de estado conserva su tratamiento real compartido, incluidas las esquinas (3 px) de la capa de identidad. C emplea una pista recta (14 px de alto, radio de 2 px), con cortes de (3 px) entre tramos. Estas medidas de composición no constituyen una nueva escala global.

E usa esquinas de historia y diálogo (14 px), fechas (12 px), vista previa/carga (8 px), botón fotográfico/aviso (6 px) y leyendas (4 px). La foto y la vista previa se recortan dentro de su contenedor; ambos aplican `object-fit: cover` con la misma posición y escala.

## Components

### Datos y acciones compartidos

El [slot opcional de la página](../../features/orders/OrderWorkspacePage.tsx) entrega número, estado, cliente, descripción, avance, elementos completados/total, lotes, personal, inicio y las acciones ya autorizadas. Las propuestas reutilizan `data.actions` íntegro: la página conserva permisos y callbacks de Avisos, Editar OT, Mensajería y Volver al catálogo. La aplicación normal continúa por su cabecera previa cuando no recibe el slot.

E consume además lugar de entrega, cantidad documental y fechas con sus fuentes. No inventa pendientes: destino ausente muestra “Lugar de entrega por definir”, cantidad ausente “—” y fechas ausentes o inválidas “Por definir”. Conserva progreso, denominador de elementos y ausencias de lotes/personal como “—”.

El [progreso compartido](../../shared/ui/ProgressBar.tsx) conserva valor accesible entre 0 y 100 y relleno proporcional, incluida la fracción de tramo en C. El [estado compartido](../../shared/ui/StatusBadge.tsx) mantiene palabra, color y forma. Inicio ausente muestra “Sin inicio de producción”; errores de lotes o personal conservan `null` y muestran “— / Datos no disponibles”, sin convertir una ausencia en cero.

### Comparar, repetir y elegir

El [selector y su integración](../../ot-selected-preview.tsx) muestran A/B/C/D/E con `aria-pressed` y foco visible. Cambiar alternativa actualiza `header` en la URL y remonta únicamente la cabecera. Repetir movimiento hace el mismo remontaje y conserva la sección interna consultada. El controlador de foto vive por encima de ese remontaje, por lo que conserva foto y encuadre.

Elegir escribe solo la preferencia del prototipo en `localStorage` (`tsm-preview-ot-header-choice`) y anuncia el resultado con `role="status"`. La elección guardada recupera la etiqueta “Elegida”; la variante visible se inicia desde la URL, con E como respaldo. Guardar no cambia la cabecera de la aplicación ni datos de OT. Si el almacenamiento falla, el aviso mantiene la comparación disponible. El preview identifica los fixtures como “Datos de ejemplo · Cambios operativos desactivados” y rechaza escrituras al servidor.

### Fotografía editorial y editor de administrador

[EditorialHeader](EditorialHeader.tsx) muestra “Cambiar foto” o “Elegir foto” solo con el rol explícito `admin` de la demostración; consulta completa y planta ven la imagen sin editor. Esta propuesta no añade permisos ni endpoints de producción. La imagen inicial es el [visual conceptual existente](../../../../docs/muestrario-detalle-ot/plancha-conceptual.webp), con [procedencia](../../../../docs/muestrario-detalle-ot/plancha-conceptual.webp.json): copia sin cambios de un recurso del repositorio, no evidencia fotográfica de la OT. Su leyenda permanece visible.

Abrir crea un borrador y mide la relación ancho/alto de la foto para la vista previa (respaldo 7:4). El archivo admite JPG, PNG o WebP hasta (2 × 1024 × 1024 bytes); se lee y decodifica antes de reemplazar el borrador. “Preparando imagen…” identifica la lectura; tipo, tamaño, lectura y decodificación fallidos anuncian errores con `role="alert"`. Posición horizontal y vertical van de (0 a 100%), y acercamiento de (100 a 160%); Centrar restablece (50/50/100), Quitar foto deja un estado vacío y Usar ejemplo recupera la ilustración. Ajustes se desactivan durante lectura, sin foto o si falla su presentación; guardar se desactiva durante lectura o ante una foto rota.

Guardar aplica el borrador y lo guarda por número de OT en `tsm-preview-ot-cover:<numero>`, incluyendo archivo y encuadre; otros roles lo consultan en este mismo navegador. Preferencias inválidas recuperan el ejemplo. El aviso confirma guardado o advierte explícitamente, ante cuota/almacenamiento fallidos, que solo se aplicó a la vista y se perderá al recargar. Cancelar, cerrar o Escape descartan el borrador y devuelven foco al disparador mediante el modal compartido. La ausencia de foto y el fallo al mostrarla conservan la información de la orden y ofrecen mensajes distintos. El foco visible usa contorno (2 px) y separación (3 px); carga reacciona a hover/foco, y controles conservan estados disabled.

### Movimiento observado en CSS

El easing local es `cubic-bezier(.16,1,.3,1)`. Las animaciones tienen una sola ejecución; sus duraciones activas y demoras son:

| Elemento | Movimiento | Duración y demora |
| --- | --- | --- |
| A | Franja baja (10 px), desenfoque inicial (1 px); revelado de relleno y luz que se extingue. | Llegada 420 ms; relleno 850 ms; luz 1000 ms. |
| B | Plano izquierdo desde −16 px y derecho desde +16 px; revelado del relleno. | Planos 520 ms; relleno 900 ms con demora de 80 ms. |
| C | Luz sobre el instrumento; revelado gradual del relleno proporcional. | Luz 900 ms; relleno 1100 ms con demora de 80 ms: termina a los 1180 ms. |
| D | Ficha desde +12 px vertical; filas del índice desde +14 px horizontal con fondo de selección transitorio; relleno. | Ficha 500 ms; filas 550 ms con demoras de 0/80/160 ms; relleno 800 ms. |
| E | Copia desde −12 px; foto desde +12 px con recorte inicial del 8%; luz sobre la foto y relleno de avance. | Copia 480 ms; foto 650 ms; luz 900 ms con opacidad final 0; relleno 800 ms. |
| Editor de foto | Apertura desde +12 px y escala .98; aviso desde −6 px; cambio directo de encuadre. | Apertura 260 ms; aviso 280 ms; posición/escala de imagen 180 ms; botón de foto y carga 160 ms. |
| Selector | Desplazamiento de la selección; cambio de tinta. | Posición 380 ms; color 160 ms. |

Los botones compartidos conservan transiciones de color/borde (120 ms) y presión (100 ms). El avance compartido actualiza la escala (200 ms, `cubic-bezier(.22,1,.36,1)`). La [medición existente](../../../../.impeccable/review/ot-header-proposals/motion.json) registró el replay de A (0.85 s), recorte final `none` y Alcance conservado. La política explícita revisada mantiene el movimiento completo, sin apagado por la preferencia del sistema; este documento no introduce una política nueva.

## Do's and Don'ts

### Do:

- **Do** conservar los mismos datos y acciones autorizadas al comparar A/B/C/D/E.
- **Do** heredar Figtree, Carbon y los tokens reales en ambos temas.
- **Do** preservar los diez módulos aprobados y la sección activa al repetir movimiento.
- **Do** mantener la identificación de fixtures, el denominador de elementos y la ausencia honesta de datos.
- **Do** conservar la composición E elegida, su procedencia ilustrativa y la distinción entre propuesta local y función de producción.
- **Do** mantener el recorte móvil en flujo de bloques y con la relación de aspecto de la fotografía real, encima de los ajustes.

### Don't:

- **Don't** presentar la elección de E como una cabecera o un permiso de foto ya desplegados en producción.
- **Don't** convertir la preferencia local en una escritura de datos o configuración de la aplicación.
- **Don't** promover estas composiciones, radios o animaciones a decisiones del sistema global.
- **Don't** sustituir los tokens de tema fuera de las superposiciones fotográficas existentes ni fabricar evidencia fotográfica de la OT.

El [sidecar local](.impeccable/design.json) extiende este registro con movimiento, umbrales y metadatos de las composiciones; no aplica cambios a la app.
