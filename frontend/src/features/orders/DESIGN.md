---
name: TSM Core · Detalle por OT
description: Extensión local de Metrología de planta para consultar y operar una orden con contexto, lectura clara y movimiento visible.
colors:
  engineering-blue: "#24439a"
  engineering-blue-strong: "#1b3478"
  selection-blue: "#e9eef9"
  mineral-canvas: "#edf0f1"
  paper-surface: "#fbfcfc"
  paper-subtle: "#f3f5f5"
  steel-sunken: "#e5e9eb"
  data-track: "#dce2e5"
  hover-surface: "#f0f4f6"
  graphite-ink: "#1c262e"
  secondary-ink: "#596873"
  hairline: "#d3dadd"
  hairline-strong: "#aeb9bf"
  graphite-plate: "#1f2731"
  plate-ink: "#f7f9fa"
  inverse-ink: "#ffffff"
  progress-cobalt: "#2156c4"
  progress-soft: "#e9effc"
  verified-green: "#0f7755"
  attention-amber: "#96590a"
  danger-red: "#bc2b2b"
  information-cyan: "#0b6f88"
typography:
  body:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: ".84375rem"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0"
  label:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: ".75rem"
    fontWeight: 600
    letterSpacing: ".01em"
  data:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontFeature: "tabular-nums"
rounded:
  status-label: "3px"
  control: "4px"
  field: "6px"
  panel: "6px"
spacing:
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
components:
  button-primary:
    backgroundColor: "{colors.engineering-blue}"
    textColor: "{colors.inverse-ink}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  button-primary-hover:
    backgroundColor: "{colors.engineering-blue-strong}"
    textColor: "{colors.inverse-ink}"
  button-secondary:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.graphite-ink}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  field:
    backgroundColor: "{colors.paper-surface}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.field}"
    padding: "0 11px"
    height: "32px"
  reader-item:
    backgroundColor: "transparent"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.panel}"
    padding: "10px 12px"
  reader-item-selected:
    backgroundColor: "{colors.selection-blue}"
    textColor: "{colors.engineering-blue}"
    rounded: "{rounded.panel}"
    padding: "10px 12px"
  section-tab-selected:
    backgroundColor: "{colors.graphite-plate}"
    textColor: "{colors.plate-ink}"
    rounded: "{rounded.panel}"
    padding: "0 12px"
    height: "40px"
---

# Design System: TSM Core · Detalle por OT

## Overview

**Creative North Star: "Metrología de planta"**

Esta es una extensión local de la identidad existente de TSM Core. Conserva Figtree, íconos IBM Carbon, el azul operativo vigente y las superficies minerales. La cabecera editorial compacta identifica la OT con suministro, estado, acciones y fotografía; los módulos conservan la prioridad de consulta. La precisión viene de la jerarquía, las cifras comparables y los separadores, con iluminación transitoria y movimiento visible al interactuar confirmados por el usuario.

El alcance es el detalle por OT y sus presentaciones compartidas dentro de esta ruta, incluida la presentación de Horas hombre por procesos. Los tokens reales de [`../../styles/tokens.css`](../../styles/tokens.css), los estilos compartidos, [`orderDetail.css`](orderDetail.css), [`editorialHeader.css`](editorialHeader.css) y [`OrderEditorialHeader.tsx`](components/OrderEditorialHeader.tsx) son la fuente de verdad. El frontmatter recoge valores claros reutilizados; el tema oscuro se resuelve por los mismos nombres CSS. No actualiza el DESIGN.md global, que describe una versión anterior del acento y de los botones.

La combinación aprobada C/C/C/D/D/C/D/D/B/A, la elección de cada módulo, la conservación de Mensajería y la adaptación compacta de E pertenecen al [contrato de la superficie](../../../../.impeccable/surfaces/frontend-src-features-orders-orderworkspacepage-tsx.md). Son decisiones de esta implementación; no definen la composición de otras pantallas. La cabecera editorial es la presentación predeterminada de `OrderWorkspacePage`; la vista aislada usa el componente real con datos sintéticos y simula el guardado de foto. La evidencia de [la revisión compacta](../../../../.impeccable/review/ot-editorial-compact/qa.md) describe esa demostración; no certifica despliegue, activación de una base de datos real ni el resto de la app.

**Key Characteristics:**

- Azul de ingeniería para acción, selección y referencia; grafito para la pestaña activa.
- Identidad editorial compacta con referencia elegida por OT; datos completos dentro de «Suministro y entrega».
- Una sola familia tipográfica y cifras tabulares en valores comparables.
- Lectura de papel con divisiones finas y profundidad contenida.
- Controles, índices y datos que se reorganizan para conservar la operación en celular.
- Movimiento visible, transitorio e interrumpible, asociado a la consulta o expansión.

## Colors

La paleta vigente une azules fríos y grafito con superficies minerales; los semánticos representan condiciones operativas reales.

### Primary

- **Azul de ingeniería** y **azul de ingeniería fuerte:** acción primaria compartida, referencias y respuesta al hover. Los índices seleccionados usan el azul sobre **azul de selección**.
- **Azul de selección:** fondo de la selección y de pequeñas placas documentales; la selección también se expresa mediante estado accesible y contenido visible.

### Tertiary

- **Cobalto de proceso:** estado en curso y su superficie suave; conserva su significado distinto de la acción de marca.
- **Verde verificado, ámbar de atención, rojo de peligro y cian informativo:** finalización, atención, error/destrucción e información. Los componentes de estado consumen las tríadas completas existentes, no variantes creadas por este documento.

### Neutral

- **Lienzo mineral, papel y papel sutil:** separan el workspace, la lectura y el índice o encabezado.
- **Acero hundido y pista de datos:** bases para controles y canales de progreso.
- **Tinta grafito y tinta secundaria:** contenido y apoyo, con jerarquía que sigue siendo visible en ambos temas.
- **Hairline y hairline fuerte:** división interna y límites de controles.
- **Placa grafito y tinta de placa:** pestaña activa de la navegación. La tinta de placa tiene su propio token porque esa selección sigue siendo oscura en ambos temas. La cabecera editorial usa papel y tinta de contenido, no la antigua placa superior.
- **Tinta inversa:** texto sobre acentos sólidos. Su token cambia en oscuro; no se sustituye por blanco fijo en CSS.

**The Semantic Color Rule.** Una condición registrada justifica el color de estado; acción, selección y progreso conservan roles distintos.

La iluminación de lectores utiliza mezclas de los tokens existentes; la foto recibe un barrido blanco transitorio. No establecen otro acento ni una paleta nueva. En oscuro deben heredarse los valores de `tokens.css`, incluidos el azul claro de acción/selección y la placa grafito ajustada al tema. Sobre la imagen, el pie conserva blanco sobre una base oscura translúcida y el botón de cambiar foto mantiene una superficie clara con tinta grafito en ambos temas; son tratamientos locales de legibilidad sobre fotografía, no nuevos tokens de tema. Las rampas OKLCH del sidecar son muestras sintetizadas para el panel de documentación; no son tokens implementados ni una escala para aplicar a la interfaz.

## Typography

**Display Font:** Figtree, con Segoe UI y sans-serif como respaldo.

**Body Font:** Figtree, con la pila de interfaz del frontmatter.

**Data Font:** Figtree, con cifras tabulares; no se introduce una familia mono.

**Character:** La lectura operativa conserva una familia y cambia tamaño, peso y espacio según la función. Los nombres de registro pueden envolver; las cifras mantienen una alineación consistente.

### Hierarchy

- **Body:** la base compartida del frontmatter sostiene controles y lectura compacta. Los textos de ficha usan tamaños locales según su función; no se convierten en una escala global nueva.
- **Action:** botones compartidos de peso firme y altura compacta; la cabecera editorial mantiene su jerarquía primaria y secundaria sobre papel.
- **Label:** etiquetas de campo y apoyo con tracking discreto y escritura normal. No es un patrón para agregar rótulos decorativos encima de títulos.
- **Data:** porcentajes, horas, conteos y referencias comparables utilizan cifras tabulares.
- **Identidad y lectura locales:** el suministro es el `h1` a (24px), y a (21px) bajo (760px), con interlínea (1.2), tracking (-.025em) y máximo de dos líneas. OT y cliente comparten una franja de identidad secundaria y se apilan en celular; el nombre del cliente tiene elipsis y título con su valor completo. El suministro completo permanece en el título del `h1` y en «Suministro y entrega». Los encabezados de lector y ficha van de (22px) a (24px), según el componente. Son jerarquías de esta superficie, no tokens nuevos. El `h1` limita su ancho a (52ch).

**The One-Family Rule.** La extensión conserva Figtree; títulos y datos se distinguen mediante tamaño, peso y espacio.

**The Comparable Figures Rule.** Un valor que se compara con otro usa cifras tabulares y una alineación consistente.

## Layout

La ruta reutiliza el contenedor compartido, limitado a (1560px), y la densidad operativa de la app. La escala de espaciado del frontmatter procede de tokens reutilizados. Las envolventes de lectura permiten que el contenido se contraiga (`min-width: 0`) y que nombres y valores largos envuelvan sin empujar el documento fuera del viewport.

En esta implementación el lector usa índice y contenido separados por una línea fina. Bajo (1000px) reduce el ancho del índice y el padding de lectura; bajo (680px) se apila, el índice se organiza en dos columnas con desplazamiento interno y la navegación de secciones se expresa mediante un selector nativo. El índice móvil conserva una altura máxima observada de (252px). Estos puntos de adaptación son locales, no breakpoints nuevos del sistema global.

Con referencia publicada, la cabecera dispone texto y fotografía en proporción (60/40), con base de (180px) y padding de texto (18px 24px). Sin foto usa una sola columna sin altura mínima. Bajo (1100px) ese padding lateral pasa a (20px); bajo (760px) la foto se vuelve una miniatura de (104px) de ancho junto a identidad, suministro y estado. Las acciones ocupan una fila propia. El destino deja de mostrarse en la línea de contexto del teléfono y continúa disponible en «Suministro y entrega»; el estado sigue visible. Avance general ocupa una línea breve; en teléfono conserva el porcentaje y omite sólo la pequeña barra visual.

Las acciones documentales y de cabecera se redistribuyen; las de cabecera alcanzan una altura mínima de (34px) en escritorio y (44px) bajo (680px). Los controles compartidos siguen la densidad por puntero: botones de (30px) con mouse y (34px) con puntero grueso; campos de (32px) y (36px), respectivamente. La fuente base de cuerpo pasa a (.875rem) con puntero grueso. Las tablas de detalle conservan el acceso a datos y acciones mediante su desplazamiento existente.

Suministro íntegro, cantidad documental, destino, elementos completados sobre total, lotes y personal se consultan directamente en «Suministro y entrega». Las cinco fechas y su procedencia pertenecen exclusivamente al apartado «Fechas». Los valores ausentes conservan el guion o «Por definir», según el campo; no se rellenan con fechas por defecto. La composición concreta de métricas, lectores, jornadas, actividad, procesos, documentos, casos y recorrido se consulta en el contrato.

El editor de foto separa una vista previa y ajustes en escritorio, con ancho máximo de (1000px). Bajo (760px) se apila: la vista previa conserva el encuadre de la cabecera y su altura queda limitada a (220px). Sólo el cuerpo desplaza; cabecera y pie quedan fuera de ese desplazamiento. Los controles de guardar/cancelar y las herramientas alcanzan (44px) en teléfono.

## Elevation & Depth

La profundidad combina la sombra compartida de los paneles externos con lectura interior plana. El lector local y los capítulos se delimitan por borde y tono; las fichas montadas dentro del lector suprimen borde, fondo y sombra propios. Esa ausencia de tarjetas anidadas pertenece a los contenedores de lectura, no a todos los componentes de la app.

### Shadow Vocabulary

- **Tarjeta compartida:** `--tsm-shadow-card` separa las superficies generales del lienzo; sus valores completos y su variante oscura se heredan de `tokens.css`.
- **Popover compartido:** `--tsm-shadow-popover` pertenece a menús y capas transitorias existentes.
- **Lectura plana:** el contenido interior del lector y las fichas locales no agregan sombra.

**The Flat Reading Rule.** Dentro del lector, la jerarquía se forma con espacio, tono y separadores; la ficha no vuelve a elevarse dentro de su envolvente.

La cabecera editorial separa papel y fotografía mediante tono y recorte, sin sombra propia. El botón flotante de cambiar foto tiene una sombra local para separarse de la imagen, no para elevar toda la identidad. La luz de entrada desaparece al completar la transición. Refuerza una consulta o un trazado; no altera los colores persistentes del estado.

## Shapes

Los controles reutilizan esquinas cortas y los campos conservan su radio más suave, según el frontmatter. La ruta añade envolventes observadas de lectura de (10px), capítulos de (9px), cabecera/editor de (14px) y miniatura/vista previa de (8px); estos radios describen sus componentes locales y no amplían la escala global de tokens. Los separadores mantienen un grosor de (1px).

Los estados mantienen la forma de punto del componente compartido: anillo, medio lleno, lleno, barras o rombo según el significado. Un avatar o marcador puede ser circular cuando su función lo requiere. Los íconos de acciones y expansión son IBM Carbon en `currentColor`, provenientes del catálogo de la app.

## Components

### Buttons

Acciones compactas de la jerarquía existente. El botón primario compartido es azul sólido; el secundario usa superficie y borde. La cabecera editorial conserva esos tratamientos: Mensajería mantiene el primario, y Avisos, Editar OT y Volver al catálogo mantienen la jerarquía secundaria según los permisos reales.

- El hover compartido responde en (120ms) con `ease-out`; la presión se contrae a escala (.98) durante (100ms).
- La cabecera conserva foco visible; el botón de cambiar foto responde al hover en (160ms) y se contrae a escala (.97) al presionar. En teléfono muestra sólo el ícono Carbon, con nombre accesible y objetivo de (44px).
- La indisponibilidad conserva la política existente de controles deshabilitados; no se representa como una acción operativa válida.

### Inputs / Fields

Campos claros con borde fuerte, radio de campo y texto legible. El foco reutiliza el anillo `--focus-ring` y el borde de foco; el caret hereda el azul de marca. Los selects mantienen la flecha Carbon contenida en el token compartido. Los bordes de hover/foco responden en (120ms). La navegación móvil de sección tiene una altura mínima observada de (40px).

### Navigation

Las pestañas tienen ícono, texto y estado seleccionado; la activa usa placa grafito y tinta de placa. El teclado y los estados ARIA siguen la implementación compartida. El selector móvil ofrece las mismas secciones autorizadas. La selección cambia la sección y monta su contenido con una entrada de (300ms); Fotografías utiliza el desplazamiento lateral ya implementado.

Alcance comparte el índice lateral de Resumen: Estructuras, Cantidades y aclaraciones, Tipos y plantillas, Sites en Packing Lists y Preparar el alcance. Los dos apartados opcionales aparecen sólo cuando el recurso los admite o contiene referencias heredadas. Cambiar de apartado muestra una única lectura y conserva filtros, estructura seleccionada y selección múltiple durante la consulta de esa OT. Los formularios mantienen permisos, guardado y devolución de foco.

En Estructuras, las unidades se seleccionan en una franja horizontal con desplazamiento propio; no hay un segundo menú lateral dentro del primero. Bajo (680px), el índice de apartados usa dos columnas sin altura máxima, para mantener todas las opciones a la vista. Las tablas conservan desplazamiento dentro de su envolvente y no ensanchan la página. La presentación tabular de otras rutas permanece intacta. Evidencia: [revisión del menú de Alcance](../../../../.impeccable/review/ot-drive-reference/scope-navigation/qa.md).

Los lectores conservan la posición de lectura al cambiar a un apartado más corto. Antes del cambio reservan sólo la altura que necesita el viewport actual, con un píxel de tolerancia de redondeo, considerando el contenido posterior y el zoom. No desplazan ni animan la página. El espacio reservado se recalcula en cada elección y se elimina cuando se cambia estando arriba; no conserva la altura máxima de todas las consultas. El anclaje automático del navegador se desactiva únicamente en el lector. Evidencia: [posición de lectura](../../../../.impeccable/review/ot-drive-reference/scroll-position/qa.md).

### Status / Progress

El badge compartido conserva texto y marca de forma además del color; los estados no parpadean. Dentro del Detalle por OT, estados, severidades y roles de asignación usan etiquetas rectangulares de radio (3px), según la corrección del usuario del 2026-10-04. Responsable y Apoyo dejan de usar la forma ovalada. Los canales de progreso usan el componente existente y sus valores reales. En el lector, el trazo de la barra dura (700ms). En Horas por proceso dura (500ms); no cambia la medida ni el estado del dato.

### Cards / Containers

Las superficies compartidas mantienen su sombra de tarjeta. Los lectores, capítulos y fichas locales siguen la profundidad descrita arriba; los snippets del sidecar muestran estas diferencias sin convertirlas en una composición para cada módulo.

### Editorial OT Header

Un `header` semántico reúne identidad OT/cliente, suministro como `h1`, estado y destino de escritorio. Las acciones autorizadas quedan fuera de la ficha, arriba a la derecha, en una barra compartida con la ruta a la izquierda. Sin foto, la elección administrativa también aparece en esa barra; con foto, «Cambiar foto» permanece arriba a la derecha de su marco. El suministro se resume visualmente en dos líneas, sin recortar el texto guardado. Una fotografía publicada cubre su marco y conserva posición horizontal/vertical y zoom por OT. Sin fotografía publicada la ficha usa todo el ancho, sin imagen predeterminada ni marco vacío. Un fallo de carga de una foto publicada mantiene el contexto y permite al administrador elegir otra.

Antes de los módulos, una franja compacta reúne Avance general, Lotes, Elementos completados/total y Personal asignado, en ese orden. En celular usa dos columnas y mantiene visible la barra de avance. «Suministro y entrega» reúne suministro completo, cantidad documental, lugar de entrega, área responsable y observaciones existentes; no repite los tres contadores. Las fechas quedan exclusivamente en «Fechas», y las ausentes dicen «Por definir». Se conserva el lector existente: etiqueta y valor en escritorio; filas apiladas en celular. No hay desplegable de datos en la cabecera. El índice conserva las consultas de fechas, documento y horas. Evidencia: [barra superior e indicadores](../../../../.impeccable/review/ot-drive-reference/header-toolbar/qa.md).

La foto se rotula «Foto de referencia de la OT» y únicamente aparece después de la elección del administrador. No se crea ningún raster nuevo en este cambio. La [procedencia](media/PROCEDENCIA.md) del visual conceptual anterior se conserva para los muestrarios históricos; producción dejó de importarlo y de asignarlo automáticamente.

### Header Photo Editor

La corrección del 04/10/2026 convierte el editor en una mesa de encuadre compacta: fuentes Drive/equipo en una barra superior, vista previa amplia junto a una columna de 250 px de controles y acciones fijas al pie. Cabecera de 18 px, ayudas de 11 px y controles de 12 px conservan la densidad de esta superficie. El lienzo suave usa 10 px de radio; los tiradores de rango tienen esquinas cortas de 4 px y acento TSM. La vista reproduce la proporción actual de la cabecera, también si se abre desde celular; allí su alto se limita a 240 px y el contenido se desplaza sin ocultar Cancelar/Publicar. Arrastrar la fotografía desplaza su posición dentro del desborde real, con límites 0–100%; las flechas mueven 2 puntos y Shift+flecha 10. El arrastre responde directamente, sin transición pendiente al soltar. Los rangos accesibles se conservan como alternativa de precisión. La selección por Drive vuelve al encuadre y devuelve foco al origen. Evidencia: [selector y movimiento](../../../../.impeccable/review/attendance-arrival-cover-editor/qa.md).

El editor utiliza el `Modal` compartido con nombre, foco inicial, trampa de teclado, Escape y devolución del foco al control vigente de la cabecera, incluso cuando publicar o quitar reemplaza el botón. «Buscar foto en Drive» consulta explícitamente la carpeta de esa OT, filtra por nombre sin distinguir tildes y selecciona una sola referencia JPG, PNG o WebP. «Volver al encuadre» retorna al mismo editor. La alternativa local permite esos formatos hasta (2MB). Posición horizontal/vertical de (0–100%) y zoom de (100–160%). Centrar y quitar operan sobre el borrador; Cancelar lo descarta. Carga, ausencia de carpeta/fotos, error, reintento y falta de vista previa tienen respuesta visible.

La disponibilidad viene de `capabilities.edit_header_photo`: el servidor exige administrador del sistema con permiso de fotografías y esquema (0086). El selector tiene una ruta administrativa propia y no exige el permiso operativo `production.edit`. La referencia guarda el ID de Drive, autor, encuadre y versión en la tabla lateral de la OT; valida que el archivo pertenece a esa orden y conserva el archivo y la selección de la galería. El guardado usa `expected_version`; consultar la foto publicada exige `ot.view` y `photos.view`. Durante el envío se bloquean cierre y doble guardado. Las fotos binarias existentes siguen legibles antes de la migración. Esta documentación de diseño no certifica por sí sola despliegue; la evidencia de esta revisión está en [.impeccable/review/ot-drive-reference/qa.md](../../../../.impeccable/review/ot-drive-reference/qa.md).

### Reader

La petición posterior del usuario reduce el tamaño de todos los títulos de módulo a (16px), con ícono de (28px) y separador a (10px). Los lectores usan (16px 20px) de relleno en escritorio y (14px 16px) en celular; los índices tienen mínimo (54px)/(56px). Las filas documentales usan (9px) verticales y mantienen lectura completa, sin ocultar información. Las acciones táctiles principales conservan mínimo (44px). La franja de indicadores queda a (12px) tanto de la ficha como de los módulos.

Personal asignado conserva D · Actividad, ahora dentro de un lector por Resumen general y procesos reales. Cada proceso filtra los nombres publicados por el backend, sin deducir asignaciones por puesto ni confundir Armado con Prearmado. Estado y actividad se rotulan como datos de toda la OT. Las personas sin proceso informado tienen consulta propia. El resumen muestra los estados registrados y las filas mantienen margen de lectura; actividad se abre con el capítulo existente. «Ver actividad» incorpora relleno de (6px 10px), etiqueta de (12px), flecha Carbon de (16px) y centrado vertical común; usa radio de control (4px), altura mínima de (32px) y de (44px) en celular. Corrige el texto pegado al borde sin cambiar la expansión ni el foco.

Horas hombre conserva C · Procesos y separa Resumen general, Horas por proceso, Horas por persona y Detalle del tareo. Horas y costos vienen exclusivamente del tareo existente; los importes y sus rótulos sólo aparecen cuando `incluye_costo` permite consultarlos. Los apartados permanecen montados para conservar filtros durante la lectura. No crea acciones de escritura. Evidencia: [personal, horas y densidad](../../../../.impeccable/review/ot-drive-reference/people-labor-readers/qa.md).

Un índice selecciona un único registro y el área de lectura monta la ficha elegida. Los ítems muestran nombre, contexto e ícono; la selección se expresa con tono azul y `aria-pressed`. El foco visible usa un contorno de (2px) y el estado presionado se contrae a escala (.985). Fondo, color y presión responden en (160ms) con `ease-out`.

La llegada de la ficha dura (400ms) con `cubic-bezier(.16,1,.3,1)`: asciende (8px) desde una escala (.985). La luz transitoria dura (850ms) con `ease-out`. La página se monta por identidad del registro, de modo que la respuesta corresponde a la selección real.

### Chapter

Un capítulo nativo usa título, contexto y un único chevron Carbon. Al expandir, el chevron gira (90°) en (200ms). La expansión de contenido abre en (300ms) y cierra en (200ms), con `cubic-bezier(.16,1,.3,1)`; una nueva interacción cancela y reemplaza la animación en curso. El contenido sigue disponible cuando la API de animación no existe.

### Motion in this route

La cabecera mueve el texto en (480ms), revela la fotografía en (650ms) y termina su barrido de luz en (900ms), con `cubic-bezier(.16,1,.3,1)`. El progreso traza en (800ms). El editor entra en (260ms); el encuadre responde en (180ms) y la confirmación en (280ms). Son respuestas finitas asociadas a entrada o interacción.

El recorrido traza su línea desde arriba en (650ms). Los procesos de Horas hombre reciben luz de (650ms), con retrasos por registro de (60ms) y un máximo de (300ms); el contenido permanece visible durante el retraso. El hover de fotografías se limita a puntero fino con hover: escala (1.035) en (350ms).

Los valores exactos se registran en las extensiones del sidecar y corresponden al código actual y a la evidencia de la revisión. La implementación vigente no tiene una consulta local `prefers-reduced-motion`; esto describe la política observada, no establece una prohibición de accesibilidad ni una regla para futuras superficies.

## Do's and Don'ts

La corrección del 2026-10-04 coloca «Avance general por proceso» visible antes de Packing Lists. Incidencias adopta la misma envolvente del lector, sin otro encabezado exterior: índice de casos a la izquierda, SectionHeading de 16px dentro de la ficha, estado y severidad a la derecha y contexto en tres columnas (dos en tamaños menores). Descripción y resolución conservan texto completo. La siguiente petición enfatiza su contenido: aviso naranja para severidad media, rojo para alta/crítica, estado abierto rojo y en revisión naranja, resolución verde. Los casos resueltos o cancelados dejan de presentar la descripción como alerta activa. Conserva texto e ícono además del color y usa los tokens semánticos existentes de ambos temas. Los filtros de Día, Proceso y Tipo de hora del tareo son selectores nativos de 44px; sus opciones se abren fuera del flujo y no desplazan la tabla. En celular ocupan el ancho disponible. Selecciones, cálculos y permisos de costo siguen siendo los existentes. Evidencia: [revisión de módulos](../../../../.impeccable/review/ot-module-feedback-2026-10-04/qa.md) y [énfasis de incidencias](../../../../.impeccable/review/ot-module-feedback-2026-10-04/incident-colors/qa.md).

### Do:

- **Do** reutilizar los nombres semánticos de `tokens.css` para ambos temas, incluida la diferencia entre tinta inversa y tinta de placa.
- **Do** conservar Figtree y cifras tabulares en valores comparables.
- **Do** mantener selección, contexto, foco y acciones autorizadas disponibles cuando el lector se apila.
- **Do** asociar la iluminación y el movimiento a consulta, expansión o trazado real, con respuesta interrumpible en capítulos.
- **Do** consultar el contrato de esta superficie para reproducir su combinación aprobada.
- **Do** mantener estado visible y suministro íntegro accesible cuando la cabecera compacta limita su título a dos líneas.
- **Do** publicar exclusivamente una referencia elegida para esa OT por el administrador; conservar la procedencia de las ilustraciones de los muestrarios.

### Don't:

- **Don't** convertir las composiciones elegidas de los módulos en reglas para otras pantallas.
- **Don't** usar el color semántico como decoración ni inventar estados o datos para llenar una ficha.
- **Don't** reemplazar los tokens por valores claros fijos que rompan la lectura en oscuro.
- **Don't** duplicar sombras y bordes de tarjeta dentro del área de lectura.
- **Don't** elevar rótulos, tamaños puntuales o tratamientos heredados no revisados a reglas del sistema.
- **Don't** repetir los contadores de la franja en Suministro y entrega, ni las fechas fuera de Fechas; nunca inventar valores pendientes o fotos predeterminadas.

No se canonizan la antigua placa superior y sus estilos residuales, los tamaños puntuales de cada ficha ni la ausencia actual de `prefers-reduced-motion`: no son reglas reutilizables de la cabecera editorial compacta.

La corrección del 04/10/2026 sustituye la placa negra de la pestaña activa de los módulos por --tsm-bg-surface, con --tsm-fg-default y sombra --tsm-shadow-panel: blanco en claro y superficie del tema en oscuro. La ruta global permanece vigente; el usuario descartó el muestrario de navegación por el momento.

### Sites, Sub-OT y Packing Lists · 05/10/2026

La extensión solicitada conserva el lector C y los diálogos de operación existentes. «Sites y Sub-OT» muestra la partida documental real de cada unidad; «Vincular site a Sub-OT» requiere elegirla explícitamente, permite registrar o reutilizar un site y asigna el código interno automáticamente. La cantidad pendiente se confirma mediante cantidad, referencia y consentimiento visible en el mismo formulario. No se confirma por abrir el diálogo. Guardar es una operación atómica: un error no deja un site, una unidad o una confirmación a medias.

La corrección de la partida mantiene el ID, código y site de la estructura, registra el motivo y se bloquea si hay cobertura de PL, avance o tareo. Cambiar T01 a T02 no cambia la Sub-OT. La generación avanzada de series conserva sus campos con explicaciones para Desde, Dígitos y Tipo; con varias partidas no preselecciona la primera.

Producción elige «site · Sub-OT · código» en un selector nativo. Los destinos con cantidad pendiente se muestran deshabilitados con su causa y un acceso a corregir el vínculo. El texto Site se obtiene del destino seleccionado; una referencia heredada en texto libre no constituye ese vínculo. El servidor conserva esta relación también al renombrar un PL o cambiar el site de una estructura cubierta. La cobertura múltiple continúa disponible como opción avanzada.

«Borrar» pide confirmar el PL por nombre y elimina únicamente un lote vacío sin importaciones, revisiones, tareo, movimientos ni referencias de plantilla. Conserva sus estructuras y sites, deja auditoría y compacta el orden de los lotes restantes. Los lotes usados admiten corrección de nombre o archivo. Se conserva el endpoint de archivo para los clientes existentes.

Revisión de cierre: aprobado en escritorio y celular (390 × 844), con corrección del desborde horizontal de ambos diálogos. Se conservan foco, Escape, nombres accesibles y devolución al gestor al cancelar. Compilación, pruebas del flujo anterior y pruebas nuevas de corrección, confirmación atómica, permisos, vínculos y borrado aprobadas. El detector sólo señaló cuatro tamaños tipográficos anteriores al cambio; esta extensión no introduce tamaños nuevos. Evidencia y límites: [revisión local](../../../../output/site-packing-flow-qa/qa.md). Las capturas emplean datos simulados y no son recursos publicados. No se modificaron los registros reales de la OT 2026-0136 ni se desplegó esta versión.
