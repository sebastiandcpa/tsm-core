---
name: TSM Core · Estudio de Detalle por OT
description: Sistema observado del prototipo modular; sus 44 exploraciones siguen pendientes de elección.
colors:
  canvas: "#edf0f1"
  paper: "#fbfcfc"
  subtle: "#f3f5f5"
  ink: "#1c262e"
  muted: "#596873"
  line: "#d3dadd"
  strong: "#aeb9bf"
  brand: "#24439a"
  selected: "#e9eef9"
  plate: "#1f2731"
  on-plate: "#f7f9fa"
  plate-muted: "#bec8d1"
  success: "#0f7755"
  success-bg: "#e3f6ee"
  warning: "#96590a"
  warning-bg: "#fdf1dc"
  progress: "#2156c4"
  progress-bg: "#e9effc"
  track: "#dce2e5"
  canvas-dark: "#14171c"
  paper-dark: "#1d2128"
  ink-dark: "#e7eaf0"
  line-dark: "#2e353f"
  brand-dark: "#a9bcf5"
  selected-dark: "#1c2746"
  plate-dark: "#2c333d"
typography:
  display:
    fontFamily: "Figtree, 'Segoe UI', sans-serif"
    fontSize: "62px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.055em"
  headline:
    fontFamily: "Figtree, 'Segoe UI', sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Figtree, 'Segoe UI', sans-serif"
    fontSize: "25px"
    fontWeight: 700
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Figtree, 'Segoe UI', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree, 'Segoe UI', sans-serif"
    fontSize: "12px"
    fontWeight: 600
rounded:
  field: "4px"
  control: "6px"
  selection: "7px"
  fold: "9px"
  panel: "10px"
  plate: "12px"
spacing:
  mobile-gap: "14px"
  section-gap: "18px"
  panel-inset: "20px"
  reader-x: "30px"
components:
  button-default:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  button-primary:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.brand}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  input-field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "7px 9px"
  status-in-progress:
    backgroundColor: "{colors.progress-bg}"
    textColor: "{colors.progress}"
    rounded: "3px"
    padding: "4px 7px"
  panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  module-tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.selection}"
    padding: "10px 13px"
  module-tab-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.selection}"
    padding: "10px 13px"
  selected-record:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.selection}"
    padding: "16px 12px"
  design-fold:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.fold}"
---

# Design System: TSM Core · Estudio de Detalle por OT

## Overview

**Creative North Star: "Instrumentos y expediente de fabricación"**

La placa de identidad del perfil, los instrumentos del dashboard y la lectura editorial de la landing conviven en un estudio compacto por sección. Fondo liso, Figtree local, Carbon y azul MES mantienen la identidad; lectores y capítulos relacionan una selección con su detalle.

Este sistema describe únicamente el prototipo independiente. La cascada observada es demo.css seguida de concepts.css; concepts.js reorganiza contenido y motion.js aporta movimiento. Los valores registrados proceden del código construido, incluidas pequeñas diferencias locales respecto de frontend/src/styles/tokens.css. PRODUCT.md y DESIGN.md de la raíz conservan su autoridad sobre la app real; ninguna de las 44 variantes está elegida para implementarla.

**Key Characteristics:**

- Identidad común y estructuras independientes por sección.
- Lectura compacta con divisores y cifras tabulares.
- Iluminación y transiciones visibles con control para detenerlas.
- Temas claro y oscuro; reflujo y desplazamiento interno en celular.

## Colors

Azul de ingeniería sobre superficies minerales y placas de grafito. El frontmatter registra los colores reutilizados principales; el tema completo vive en la cascada del prototipo.

### Primary

- **Azul MES:** `brand` para acciones, enlaces y foco; `selected` para selección suave. Los pares oscuros se activan mediante el selector de tema.
- **Cobalto de avance:** `progress` y `progress-bg` para trabajo en proceso y barras, con una etiqueta o valor accesible.

### Secondary

- **Verde de finalización y ámbar de atención:** parejas de texto y fondo con significado operativo. Rojo de vencimiento y cian informativo conservan las parejas existentes en CSS y sus equivalentes oscuros.

### Neutral

- **Lienzo mineral, papel y superficie secundaria:** contexto, contenido y agrupación; el fondo general es liso.
- **Tinta y texto auxiliar:** jerarquía de lectura; bordes comunes para divisores y borde fuerte para campos.
- **Placa de grafito:** identidad e instrumentos oscuros en ambos temas, con texto claro estable. Navegación activa y registros seleccionados invierten tinta y papel.

**The Semantic Color Rule.** Cada color de estado acompaña el significado y la etiqueta del registro; no se usa para fingir avance, finalización o disponibilidad.

## Typography

**Display Font:** Figtree local, con Segoe UI y sans-serif de respaldo.
**Body Font:** la misma familia en regular, semibold y bold (400, 600 y 700).

La escala es operativa: controles pequeños, títulos breves y cifras grandes en instrumentos. Las variantes editoriales amplían el suministro sin añadir otra familia.

- **Display:** cifra principal de control, con números tabulares; los otros instrumentos ajustan esta jerarquía a su composición.
- **Headline:** identidad de OT, reducida a (29px) en celular.
- **Title:** nombre de sección; paneles y subtítulos usan (14–17px), y lectores amplían el encabezado a (20–27px).
- **Body:** base general; descripciones y registros usan habitualmente (12–14px). La descripción de sección limita su longitud a (78ch).
- **Label:** etiquetas semibold; metadatos secundarios suelen quedar en (10–11.5px).

## Layout

Contenedor de (1490px), márgenes automáticos y relleno lateral de (30px). Placa, navegación horizontal y sección comparten un eje. Los grupos separan contenido con (18px), reducidos a (14px) en celular; los paneles repiten rellenos próximos a (18px 20px).

Los lectores combinan índice de (250px) y detalle; bajo (1200px) el índice baja a (225px), y bajo (680px) pasa a franja horizontal con desplazamiento propio. Bajo (900px) se apilan varias parejas de paneles; bajo (540px) las pestañas se sustituyen por un selector nativo. Las tablas desplazan internamente y conservan mínimos de (650px), o (480px) en tablas compactas.

El selector inferior queda fijo y el cuerpo reserva su espacio. En celular siempre muestra las cuatro alternativas; «Ajustes» reúne los controles secundarios. Ventanas y lectores conservan acciones, cierre y desplazamiento cuando falta altura.

## Elevation & Depth

Los paneles del estudio usan borde y quedan sin sombra. Placas oscuras, selección invertida y superficies secundarias aportan profundidad tonal. Las capas flotantes sí usan sombra: selector (`0 8px 28px rgba(12,20,32,.16)`) y ventanas (`0 16px 55px rgba(0,0,0,.25)`).

**The Read Before Motion Rule.** Los datos están disponibles desde el inicio; ninguna transición pospone su lectura o la siguiente acción.

«Animación completa» activa entradas de (500–660ms), barras de (760ms), luz de (1100ms) y desplegables de (300ms). El avance interpola con salida cuártica; CSS usa `cubic-bezier(.23,1,.32,1)`. Repetir cancela trabajos previos y retira luces transitorias. La placa mantiene una línea de energía recurrente (7s) mientras el control está activo.

ON es una elección explícita del estudio: habilita el movimiento principal incluso con reducción solicitada por el dispositivo. OFF limpia los efectos y deja la interacción inmediata. Esta excepción de evaluación no establece una política de accesibilidad para el MES.

## Shapes

Campos discretos, controles compactos y radios mayores para capítulos, paneles y placas. Bordes finos y divisores agrupan registros sin crear una tarjeta por dato. Avatares y marcas de estado conservan sus formas circulares o semánticas. Los radios extraídos describen el estudio; no sustituyen las reglas de forma aprobadas para la app.

## Components

### Buttons

Texto directo e iconos Carbon cuando aportan reconocimiento. El botón común parte de (36px) de alto; el primario usa azul sobre selección suave y el quieto parte de fondo transparente. Hover muestra selección, el pulso desplaza (1px), el deshabilitado baja opacidad y el foco dibuja contorno de (2px), separado (3px). Las alternativas móviles alcanzan (58px) de alto.

### Inputs / Fields

Papel, borde fuerte y relleno de (7px 9px). Campos generales desde (34px) de alto; selección móvil de sección de (43px). Etiqueta y control permanecen juntos; resultados y validaciones son simulados.

### Chips

Estado con texto, forma y tono: cobalto para proceso, verde para completado, ámbar para atención y rojo para vencimiento. Canceladas llevan marca discontinua y texto tachado.

### Cards / Containers

Papel y borde agrupan una tarea o conjunto de registros. Encabezados separan título y acciones; divisores mantienen densidad. Placas de control y mapas usan texto sobre grafito; ventanas se elevan como se describe arriba.

### Navigation

Diez secciones según permisos. Activa con tinta y papel invertidos, teclado y foco en escritorio; selección nativa en celular. Mensajería conserva ventana propia.

### Lectores, capítulos y selector

Lectores con selección explícita y detalle contiguo para estructuras, lotes, fotografías, personas, archivos, incidencias e historial. Capítulos con `details` y `summary`, expansión y cierre. Guía identifica estos lectores, el filtro por formato y la ficha HH como propuestas de presentación.

**The Independent Choice Rule.** A–D cambia únicamente el módulo actual. Elegir registra esa preferencia y Mi combinación reúne las once elecciones sin convertirlas en cambios del producto.

Las letras representan estructuras propias por fila, conservando acciones, permisos y estados de ejemplo.

| Sección | A | B | C | D |
| --- | --- | --- | --- | --- |
| Resumen | Control | Editorial | Expediente | Mapa OT |
| Alcance | Cadena | Catálogo | Mesa de trabajo | Expediente técnico |
| Avance de producción | Línea de planta | Matriz de avance | Packing Lists | Inspección |
| Fotografías | Muro | Contacto | Mesa de luz | Jornadas |
| Personal asignado | Equipo | Puestos | Persona | Actividad |
| Horas hombre | Balance | Tareo | Procesos | Personas |
| Planos | Láminas | Archivo | Publicaciones | Índice técnico |
| Otros documentos | Biblioteca | Bandejas | Explorador | Registro documental |
| Incidencias | Atención | Casos | Clasificación | Bitácora |
| Historial de cambios | Recorrido | Jornadas | Registro | Archivo de cambios |
| Mensajería (modal) | Conversación | Avisos | Sala de trabajo | Registro |

Evaluación: (168/168) comprobaciones automatizadas de representación y (33/33) de interacción; verificaciones estáticas en [validacion.json](validacion.json). Las capturas son muestras y no una inspección visual de las 168 combinaciones. Las muestras de movimiento prueban transformaciones y opacidad, sin medir FPS. El cierre `resolved / remaining: clear / disposition: ship` cubre la corrección de fecha y contador en Fotografías D; no aprueba una variante para el MES. Véanse [LEEME.md](LEEME.md) y [revisión final](../../.impeccable/review/ot-radical-studio/revision-final.md).

## Do's and Don'ts

### Do:

- **Do** reutilizar Figtree local, Carbon y los roles de color observados al ampliar este prototipo.
- **Do** mantener cada selección junto a su detalle y cada cifra con unidad, etiqueta y contexto.
- **Do** conservar tema, foco, acciones autorizadas y desplazamiento interno en celular.
- **Do** identificar imágenes industriales como ilustrativas y cambios de datos como simulados.

### Don't:

- **Don't** convertir las 44 exploraciones en decisiones de la app sin una elección explícita del usuario.
- **Don't** representar falta de datos o de permiso mediante resultados numéricos inventados.
- **Don't** usar color semántico como relleno ornamental ni texturas en el fondo general.
- **Don't** declarar inspección visual completa, FPS medidos o integración con el MES a partir de este prototipo.
