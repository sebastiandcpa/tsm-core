---
name: TSM Core
description: Metrología de planta para operar fabricación con alta densidad, calma y trazabilidad.
colors:
  accent-blue: "#24439a"
  accent-blue-strong: "#1b3478"
  accent-blue-soft: "#e9eef9"
  mineral-canvas: "#edf0f1"
  paper-white: "#fbfcfc"
  paper-subtle: "#f3f5f5"
  sunken-steel: "#e5e9eb"
  graphite-ink: "#1c262e"
  secondary-ink: "#596873"
  faint-ink: "#616f79"
  on-accent: "#ffffff"
  on-plate: "#f7f9fa"
  hairline: "#d3dadd"
  hairline-strong: "#aeb9bf"
  instrument-plate: "#1f2731"
  data-track: "#dce2e5"
  verified-green: "#0f7755"
  verified-green-soft: "#e3f6ee"
  attention-amber: "#96590a"
  attention-amber-soft: "#fdf1dc"
  danger-red: "#bc2b2b"
  information-cyan: "#0b6f88"
  progress-cobalt: "#2156c4"
  progress-cobalt-soft: "#e9effc"
typography:
  display:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "clamp(1.5rem, 1.15rem + .8vw, 1.875rem)"
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  kpi:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "27px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tabular-nums"
  title:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Figtree, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "0.035em"
  data:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.25
    fontFeature: "tabular-nums slashed-zero"
  summary-metric:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1
  compact-detail:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  chart: "2px"
  status: "3px"
  control: "4px"
  field: "6px"
  panel: "6px"
  pill: "999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent-blue}"
    textColor: "{colors.on-accent}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  button-secondary:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.field}"
    padding: "0 10px"
    height: "32px"
  panel:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.panel}"
  kpi-anchor:
    backgroundColor: "{colors.instrument-plate}"
    textColor: "{colors.on-plate}"
    typography: "{typography.kpi}"
    rounded: "{rounded.panel}"
    padding: "14px 15px 16px"
---

# Design System: TSM Core

> **Diseño nuevo aprobado (2026-12-10): sistema TSM Core, propuesta «Hexágono».**
> El MES y el ERP pasan a compartir un solo sistema de diseño:
> sus reglas completas (marca, color, letra, voz y componentes) están en `DESIGN.md` de la carpeta principal
> `Desktop\tsm-core` (un nivel arriba de este repo), que manda sobre este documento en todo lo visual.
>
> - Copia en este repo: `frontend/src/styles/tsm-core/tokens.css` (colores, letra, espacios, tiempos) y
>   `frontend/src/styles/tsm-core/componentes.css` (clases `tsm-…`: emblema, botón, campo, etiqueta, avance, tabla, aviso,
>   barra de módulos, cifra). Todavía no se cargan en la app: se conectan al rehacer cada pantalla,
>   empezando por el ingreso.
> - El MES: color del sistema azul rey (es el valor por defecto); las animaciones no se condicionan a `prefers-reduced-motion`. Emblema de Top Solution Metal en `frontend/public/assets/tsm-emblema.webp`.
> - Bloques rectos sin redondeos ni sombras; títulos en Archivo (ancho normal) mayúsculas; texto en Inter.
> - Las dos copias (MES y ERP) se mantienen iguales: si cambia el sistema, se actualizan juntas.
>
> Lo que sigue describe el diseño que hoy tiene el código, hasta que cada pantalla pase al sistema nuevo.

## Overview

**Creative North Star: "Metrología de planta"**

TSM Core toma su carácter de certificados de calibración, bancos de inspección y rieles de instrumentos: superficies claras, divisiones exactas y cifras que se comparan sin ruido. La interfaz es industrial, seria y moderna, pero deliberadamente calmada; la marca aparece en la estructura y en la tinta grafito y un azul reservado para acciones y selección. Los colores semánticos conservan el significado de los estados.

La base elegida el 2026-09-26 estableció Figtree, densidad compacta y paneles tipo tarjeta. La extensión aprobada de OT del 2026-10-03 y la implementación vigente usan azul de selección y botones primarios rellenos; esta revisión del 2026-10-14 reconcilia la guía con esos componentes, sin sustituir la identidad. Esquinas, animación de carga y fondo de íconos se conservaron. En un segundo muestrario el mismo día eligió los íconos IBM Carbon. Para el espacio operativo eligió **Tablas B · Encabezado C · Menú Actual · Pestañas C · Filtros D**.

Es un sistema Operate de alta densidad para escritorio. Conserva contexto operativo, jerarquía y acciones autorizadas en cada adaptación responsiva; la compactación puede reorganizar, envolver o habilitar desplazamiento, pero no esconder funcionalidad esencial. El modo oscuro conserva las mismas funciones semánticas mediante tokens, con profundidad principalmente tonal.

**Key Characteristics:**

- Lienzo mineral y superficies blanco papel separadas por una sombra suave de tarjeta.
- Tinta grafito, azul para acciones y selección, y colores semánticos asociados a datos.
- Figtree en todo: títulos, interfaz, tablas y cifras. La jerarquía sale del peso y el tamaño.
- Densidad compacta con mouse; acciones y campos de al menos 44 px en pantalla táctil.
- Radios cortos y movimiento casi imperceptible.
- Resúmenes unidos como rieles de instrumentos, no colecciones de tarjetas sueltas.

## Colors

La paleta es una escala mineral fría con un solo acento operativo estable y semánticos reservados para evidencia real.

### Primary

- **Azul operativo** (`--tsm-brand-solid`, #24439a): relleno de acciones primarias, selección y referencias navegables. En oscuro usa #8fa8f0; el texto sobre el relleno usa `--tsm-fg-inverse`.
- **Azul fuerte** (#1b3478): refuerza hover y estados presionados.
- **Azul suave** (#e9eef9): contiene selecciones y hover informativo.
- Los valores del tema oscuro se definen junto a cada token en `tokens.css`; se conservan sus roles, no se invierte toda la pantalla con un filtro.

### Secondary

- **Placa de instrumento:** ancla una cifra o identidad excepcional sobre fondo oscuro; no es una segunda paleta de navegación.

### Tertiary

- **Cobalto de proceso:** significa trabajo en curso (En proceso, En ejecución, avance parcial). Es color de estado, no acento: no pinta botones, enlaces ni navegación. En oscuro se aclara a #8db1ff.
- **Verde verificado:** significa finalización o resultado positivo persistido.
- **Ámbar de atención:** señala un dato pendiente o condición que requiere revisión.
- **Rojo de peligro:** se reserva para error, fallo o acción destructiva.
- **Cian informativo:** acompaña notas sobre procedencia o calidad de datos.

### Neutral

- **Lienzo mineral:** fondo de aplicación que separa el workspace de sus instrumentos.
- **Blanco papel y papel sutil:** superficies de contenido y cabeceras o rieles secundarios.
- **Acero hundido y pista de datos:** fondos de controles hundidos y canales de progreso.
- **Tinta grafito, secundaria y tenue:** jerarquía de lectura para contenido, apoyo y ausencia honesta.
- **Hairline y hairline fuerte:** delimitan celdas, paneles y controles antes de recurrir a elevación.

### Named Rules

**The Operational Accent Rule.** El azul operativo identifica acción, selección y enlace. El avance usa el tono semántico de proceso. Sobre un relleno de acento el texto usa `--tsm-fg-inverse`: en oscuro el acento es claro.

**The Data-Earns-Color Rule.** Verde, ámbar, rojo, cian y cobalto solo aparecen cuando una condición de datos, seguridad o calidad justifica su significado.

**The Status Scale Rule.** Todo estado usa la misma escala (`StatusBadge`, tokens `--tsm-progress-*` y semánticos). Cada tono lleva color y forma de punto, para leerse sin color o con daltonismo, y ninguno se anima:

| Estado | Tono | Punto |
|---|---|---|
| No empezado, Pendiente, Borrador, Preparación, Asignado | neutro | anillo vacío |
| En proceso, En ejecución, En finalización, avance parcial | cobalto | medio lleno |
| Terminado, Completado, Liberado, Entregado | verde | lleno |
| En pausa, Standby, Pausado | ámbar | dos barras |
| Observado, En revisión, Incompleto, Por vencer | ámbar | lleno |
| Fuera de fecha, Vencido, Rechazado | rojo | rombo |
| Cerrada | grafito | visto |
| Cancelada, Anulada, Inactivo | gris tenue, borde punteado y tachado | raya |

«Fuera de fecha» es una marca que acompaña al estado, nunca lo reemplaza. El rojo queda para lo que pide acción; lo cancelado ya no cuenta y por eso no es rojo.

## Typography

**Font:** Figtree en todos los roles (con Segoe UI y fuentes del sistema como fallback), autohospedada con `@fontsource/figtree`, pesos 400–700.

**Character:** Figtree es redondeada y cercana, y se lee bien en tablets de planta. Una sola familia mantiene la interfaz tranquila; los títulos y cifras se distinguen por peso (700) y tamaño.

### Hierarchy

- **Display:** títulos de página en peso 700 y tracking cerrado (−0.02em).
- **KPI:** cifras principales compactas, tabulares y de lectura inmediata.
- **Title:** títulos de panel sobrios; nunca compiten con el dato.
- **Body:** interfaz y descripciones de alta densidad con altura de línea contenida.
- **Label:** etiquetas breves de 12 px, normalmente en caja natural y con tracking moderado. Los detalles compactos de 10.5 px se limitan a información secundaria; las tablas comparables usan 12.5 px.
- **Data:** referencias OT, porcentajes, horas y valores comparables usan cifras tabulares; las columnas numéricas se alinean a la derecha.

### Named Rules

**The One-Family Rule.** Todo va en Figtree. No se agrega una segunda familia para títulos: la jerarquía es de peso, tamaño y espacio.

**The Column-Comparison Rule.** Todo número que se compare verticalmente usa cifras tabulares y una alineación consistente.

## Layout

El workspace se centra hasta un ancho máximo amplio y organiza las superficies con una retícula base de 4 px. La separación habitual entre bloques es compacta, mientras que cabeceras, rieles de filtros y paneles conservan suficiente aire para escanear a distancia. Las composiciones analíticas pueden ser asimétricas cuando el peso informativo lo exige; los resúmenes comparables deben compartir una sola envolvente y divisores internos.

El lienzo de la aplicación usa un fondo mineral liso, sin cuadrícula decorativa, por elección del usuario el 2026-10-02.

La densidad es compacta con mouse (filas de 34 px, botones de 30 px, campos de 32 px, separación de 12 px) y adapta la interacción en pantalla táctil (`pointer: coarse`: filas de 40 px y botones y campos de al menos 44 px). Las acciones de producción y del aviso de cambios conservan ese mínimo también en pantallas estrechas. Los valores viven en `tokens.css`.

La adaptación responsiva refluye paneles y controles antes de reducir legibilidad. Las tablas operativas mantienen todas sus columnas mediante desplazamiento horizontal, los textos cortos pueden envolver y las cifras permanecen visibles. Ningún breakpoint elimina una función operativa.

**The Preserve-the-Instrument Rule.** En anchos estrechos, reordena o apila el instrumento completo; no sustraigas métricas, filtros ni acciones para hacer caber la composición.

## Elevation & Depth

La profundidad es baja. Los paneles son tarjetas sin borde visible: una sombra suave (`--tsm-shadow-card`) los separa del lienzo. Dentro de un panel, las divisiones siguen siendo hairline. La elevación media se reserva para elementos transitorios o interactivos. En modo oscuro, el contraste entre tonos sustituye gran parte de la sombra.

### Shadow Vocabulary

- **Tarjeta:** sombra suave de dos capas para separar papel y lienzo; sin borde.
- **Elevación interactiva:** se reserva para superficies que se levantan o superponen temporalmente.
- **Popover:** la sombra más profunda pertenece exclusivamente a menús, diálogos y capas transitorias.

### Named Rules

**The Card-Outside, Hairline-Inside Rule.** El panel se separa del lienzo con sombra; lo que hay dentro (celdas, filas, cabeceras) se separa con hairline y tono.

## Shapes

La geometría es ortogonal y calibrada. Barras de datos y marcas pequeñas usan esquinas de 2–3 px; controles usan 4 px; paneles y rieles estructurales usan 6 px. Las píldoras se reservan para contadores o estados verdaderamente compactos, no como forma universal.

**The Short-Radius Rule.** Mantén la arquitectura operativa entre 3 y 6 px; un radio circular solo es correcto cuando la silueta comunica estado, conteo o control circular.

## Iconography

Todos los íconos son **IBM Carbon** (Apache-2.0): formas rellenas sobre una rejilla de 32 px, pintadas en `currentColor`. Salen de un solo catálogo semántico (`src/shared/ui/icon-paths.ts`, generado con `npm run build:icon-paths`) y se dibujan con el componente `Icon`; las pantallas piden `orders` o `warning`, nunca un archivo de Carbon. Donde un ícono acompaña a un módulo en menús o resúmenes, va sobre un cuadro con el acento suave.

**The One-Set Rule.** No se dibujan íconos a mano ni se mezclan juegos: si falta uno, se agrega al catálogo desde Carbon.

## Components

### Fuentes y precedencia

`tokens.css` define color, tipografía, medidas y radios; `global.css` y `workspace.css` establecen estructura e interacción. `approved-design-base.css` concentra las variantes compartidas de botón y fuente. Los estilos de cada funcionalidad se cargan con su ruta. `approved-design.css` usa el prefijo `html` para mantener sus reglas aprobadas por encima de reglas de igual especificidad aunque el módulo llegue después. Las extensiones locales con mayor especificidad conservan su alcance.

### Formularios y continuidad

`FormErrorSummary` enlaza cada error con su campo. `FieldError`, `aria-invalid` y `aria-describedby` muestran la corrección junto al dato; el primer error recibe foco y el contenido escrito se conserva. Los fallos del servicio usan `ApiErrorNotice`. El guardado anuncia la solicitud real, sin porcentajes simulados. OT y requerimientos usan `useUnsavedChanges`: continuar editando conserva datos; descartar permite salir; guardar correctamente navega al resultado. El diálogo compartido aísla el fondo y protege el foco, también al superponer ventanas.


### Buttons

- **Shape:** control compacto de esquina corta, altura consistente y etiqueta de peso medio.
- **Primary:** borde de 1.5 px y relleno de azul operativo; texto `--tsm-fg-inverse`. En hover usa `--tsm-brand-strong`. Representa la acción principal del contexto inmediato.
- **Secondary:** papel blanco, borde hairline e ink grafito; en hover toma el grafito suave.
- **Quiet:** texto grafito sobre fondo transparente; el hover añade apenas borde y tono.
- **Hover / Focus / Active:** transiciones de 100–120 ms; el estado activo desciende 1 px y el foco usa un anillo visible de doble contraste. Reduced motion elimina transformaciones.

### Cards / Containers

- **Corner Style:** panel calibrado de radio corto.
- **Background:** papel blanco; cabeceras y rieles usan papel sutil.
- **Shadow Strategy:** tarjeta sin borde visible, con sombra suave.
- **Internal Padding:** 11 px con densidad compacta; 13 px en pantalla táctil.

### Inputs / Fields

- **Style:** superficie blanca, borde fuerte, altura compacta y etiqueta superior en microtipografía.
- **Focus:** el borde cambia a grafito y aparece el anillo de foco de doble contraste.
- **Error / Disabled:** el error usa rojo solo en mensaje o estado; el deshabilitado conserva forma y legibilidad con tono hundido.

### Data Tables

- **Header B:** cabecera sticky en papel sutil, peso 700, texto en caja normal y hairline fuerte.
- **Rows:** altura densa, líneas finas sin cebra y hover tonal. Una fila seleccionable usa fondo grafito suave y marca lateral. Las referencias OT se leen como enlaces en grafito y peso 600.
- **Numbers:** cifras tabulares alineadas a la derecha en columnas numéricas; progreso combina canal neutro, barra (cobalto si es parcial, verde si está completo) y valor explícito.
- **Actions:** las acciones secundarias de una fila se agrupan bajo un menú Carbon ⋯; conservan nombres accesibles, permisos y acciones originales. El menú flota fuera del scroll de la tabla.
- **Pagination:** muestra página actual y controles anterior/siguiente con flechas donde el módulo ya las ofrece.
- **Overflow:** las columnas no desaparecen; la envolvente proporciona desplazamiento horizontal.

### Encabezado, navegación, pestañas y filtros

- **Encabezado C:** una sola fila de 58 px en escritorio: logo, módulos al costado y buscador en el espacio anterior a tema, ayuda, avisos y perfil. El buscador sugiere módulos y tareas a los que el usuario tiene acceso; «Cambiar contraseña» abre directamente esa pestaña de Mi perfil. Si el texto no coincide con un destino, busca en el catálogo de OT. En tablet y móvil, la navegación se abre como cajón y la búsqueda usa un control compacto; la línea con el nombre del módulo sólo aparece donde el título no lo dice (formularios y detalles sin ruta propia), para que el nombre no se repita.
- **Menú Actual:** barra superior con accesos directos y grupos Personal, Materiales y Gestión. Conserva su indicación activa, paneles desplegables y cajón por debajo de 1120 px.
- **Pestañas C:** grupo segmentado compacto, activo sobre superficie elevada y sin íconos visibles, salvo el detalle de OT, que conserva sus íconos por pedido del dueño. Se mantienen `tablist`, `tab`, `aria-selected`, foco visible y navegación por teclado; las pestañas verticales del perfil conservan su orientación.
- **Filtros D:** búsqueda con filete inferior y botón «Filtros» que despliega controles secundarios. Sin chip de contexto: repetía el título de la página. Los chips de filtros activos conservan la opción de quitar cada criterio. En móvil el panel se apila sin quitar controles.

### Asistencia: cinco áreas y revisión por jornada aprobadas

El dueño aprobó `docs/muestrario-asistencia-propuestas.html` el 03/10/2026 con «me gusta realiza el cambio» y fijó este orden: **Jornada · Planilla · Histórico · Incidencias · Configuración**. Esta aprobación sustituye la plantilla anterior de cuatro áreas y tarjetas de incidencias por persona. Este apartado registra la implementación real y prevalece únicamente en Asistencia para identidad, navegación y composición; la identidad global, los tokens y las reglas de los demás módulos conservan su alcance.

- **Identidad y estados:** azul TSM para selección y referencias, Figtree servida por la aplicación, cifras tabulares e íconos Carbon. Las superficies operativas usan los fondos neutros del tema claro u oscuro, esquinas suaves (12 px) y sombra tenue. Los estados de presencia, jornada y periodo conservan sus tonos y etiquetas por contexto; la identidad azul no redefine su significado.
- **Cinco áreas:** Jornada (Hoy, Calendario), Planilla (Tareo, Reportes), Histórico, Incidencias y Configuración (Personal, Horarios, Terminales), siempre en ese orden y sin un área padre Revisión. Las áreas no llevan íconos; las vistas secundarias conservan Carbon y aparecen debajo solo cuando el área tiene varias vistas disponibles. La barra compacta mantiene cinco opciones, selección azul con texto inverso y controles principales de 44 px. En móvil las cinco etiquetas permanecen visibles. Se conservan las nueve vistas, sus claves de enlace y el permiso de consulta de Terminales.
- **Hoy:** una tira compartida de cinco celdas compactas, con cifras de 22 px, precede al registro. Comparte la escala de Histórico e Incidencias: primera placa de marca, restantes cifras neutras y puntos semánticos de estado. La quinta celda conserva extras en horas/minutos y Terminadas/En curso; cada celda conserva su filtro y los valores operativos completos. Hay cinco columnas desde 761 px; hasta 760 px, cuatro conteos más un riel de extras; hasta 600 px, dos columnas más el riel. En Hoy, desde 801 px, áreas y Hoy/Calendario comparten una línea, sin modificar las otras vistas. La separación entre bloques es de 12 px. La búsqueda y Filtros comparten una fila de 46 px. La tabla compacta conserva seis columnas: Personal, Ingreso, Salida, Jornada, Salida de ayer y Estado. Cabeceras de 6/10 px y celdas de 5/10 px; Jornada y Estado centrados. En escritorio, tabla y movimientos comparten 400 px de altura y el mismo final, con cinco registros completos antes del scroll interno y 16 px de superficie libre bajo la tabla. Entre 601 y 1100 px, movimientos pasa debajo y la tabla puede crecer hasta 416 px. En 870 × 668 se ven cuatro registros completos al abrir la demostración, frente a ninguno antes de la compactación. En móvil se conservan tarjetas con desplazamiento normal de página; la identidad y primeros datos aparecen al abrir, y la tarjeta completa requiere desplazarse. El nombre abre la ficha sin avatar ni botón Ver. Se conservan búsqueda, grupo, detalle de persona, marcaciones, escala real de jornada y cálculos. Salida de ayer consulta el histórico de la jornada anterior con todas sus páginas; distingue carga, ausencia de salida y error, y añade fecha si la salida ocurrió de madrugada en otro día. Actualizar vuelve a consultar ambos conjuntos.
- **Reloj compartido:** cada fila sitúa los tramos reales de jornada sobre una escala común, con ingreso, salida y horas explícitos. La ventana parte de 06:00–18:00 y se amplía para los horarios, turnos nocturnos o la hora actual; no representa un porcentaje de horas cumplidas. Entre 601 y 1100 px, la cabecera reduce rótulos manteniendo inicio, referencia intermedia y final sin alterar barras ni rango. En móvil, las filas de Hoy se reorganizan en tarjetas y conservan escala, barra, presencia, horas y acceso al detalle.
- **Incidencias por jornada:** usa la misma tira KPI de Histórico antes del panel, con cifra prominente, descripción y selección por condición. El registro muestra ocho columnas alineadas: Fecha, Personal, Por revisar, Horario previsto, Entrada, Salida, Horas calculadas y Acciones. El horario usa el dato existente de la jornada; Horas calculadas suma jornal y extras calculados del registro, sin reemplazar horas aprobadas ni modificar cálculos del servidor. Los días en curso conservan su indicación provisional; entrada y salida son celdas independientes. Búsqueda limitada a 320 px, «Filtros», periodo y un único «Actualizar» comparten el riel de controles. «Revisar» es un botón sin desplegable y abre una ventana modal como Histórico, con cierre por Esc y retorno de foco a la fila: horario, marcaciones originales, cifras calculadas, horas del tareo y estado de justificación o revisión. «Registrar revisión», «Justificar» y «Abrir este día en Tareo» mantienen la fecha seleccionada y sus permisos. Periodo, grupo, Modalidad, Empresa, Incluir inactivos y paginación conservan el trabajo real; los filtros secundarios se alojan en el desplegable. En móvil los KPI ocupan dos columnas, los controles refluyen y cada jornada presenta Entrada y Salida rotuladas por separado, con sus acciones debajo.
- **Tareo e Histórico:** Tareo mantiene una fila por persona, días con columnas J/H.S., totales, estado del periodo, Excel y siguiente acción autorizada. La identidad ocupa 190 px en escritorio y 144 px en móvil; cada día ocupa 96 px (48 px por J/H.S.), sin estirarse para llenar el panel. El botón de cuatro esquinas alterna ampliar/reducir; la ventana ampliada cubre toda el área de Asistencia, incluido título, áreas y submódulos. Reserva la navegación global superior y lateral existente, sin inventar accesos ni permisos, y permite salir con Esc o Reducir. Los filtros, casillas y botones comparten altura y borde inferior: 36 px normales, 32 px al ampliar y 44 px en móvil. «Ver solo» permanece compacto y utilizable; los días conservan 96 px también al ampliar. Los cuatro totales usan rótulos breves: H. normal, H. extras, H. totales y Dominical, sin repetir «Total periodo», y abarcan las dos filas de cabecera. Conservan azul, turquesa, verde y violeta con fondos suaves: 3 % en celdas, 6 % en cabeceras y 8 % en totales visibles; los separadores tienen 1 px. Los rótulos de cabecera usan el color de texto principal. H. totales sigue a H. extras y suma los minutos normales, extras y dominicales por persona y en el total visible, actualizado por filtros; no modifica el cálculo del servidor ni la exportación existente. Identidad, cabeceras y totales siguen visibles con elementos sticky y desplazamiento horizontal. Edición, revisión, aprobación y cierre respetan permisos y estado. Histórico es un área independiente con filas por persona y día, escala horaria y cifras explícitas; los cálculos y APIs existentes se conservan.
- **Cumpleaños del mes:** la lista mensual de Calendario presenta «nombre — día de mes», con el mes escrito completo, además del grupo y la selección del día. Conserva las fechas registradas y solo incluye personal activo.
- **Personal en tabla y cajón:** la tabla conserva búsqueda, grupo, estado y columnas mediante desplazamiento horizontal. Personal usa anchos estables para evitar cortar documentos o palabras; cabeceras y celdas comparten alineación. La columna «Acciones» presenta Editar y Desactivar/Reactivar directamente, sin menú de tres puntos, para los permisos existentes de gestión; su encabezado y sus controles quedan centrados. Las acciones de Horarios y Terminales también se centran en su columna. En escritorio las acciones permanecen a la derecha durante el desplazamiento; en móvil ocupan una fila completa de la tarjeta. Pulsar el nombre abre una ficha a la derecha con datos, horario y últimas jornadas; Editar, Desactivar y Reactivar aparecen según permisos. El cajón usa todo el ancho disponible en móvil y mantiene cierre, foco y retorno a la fila.
- **Encabezado de Asistencia:** todas las áreas conservan 12 px de separación bajo el encabezado. Hora y fecha al extremo derecho; Actualizar se muestra solo con icono. El estado del terminal usa punto y En línea/Desconectado dentro de un borde neutro de 1 px. No hay control, preferencia ni reproducción de sonido. El aviso de desconexión omite el título de equipo/ubicación, conserva Reintentar y usa «equipo de planta» o «equipo en planta» según la situación.
- **Movimiento:** cabecera y navegación conservan su entrada breve. En Hoy, la primera respuesta correcta inicia una secuencia de datos: cinco celdas con retrasos de 45 ms, cinco primeras filas con retrasos de 45 ms desde 160 ms, y movimientos desde 220 ms. Cada entrada dura 280 ms con desaceleración, opacidad desde .45 y desplazamiento de 6 px; termina antes de 720 ms. Los valores operativos aparecen completos desde la respuesta, sin interpolación ni espera artificial. Actualizar, sondeo y filtros posteriores no repiten la entrada. La selección de área se desplaza solo mediante transformación (260 ms) con el puntero y cambia de inmediato con teclado. La entrada del módulo usa un fundido de 320 ms; la ventana ampliada de Tareo entra en 220 ms. La evidencia reutiliza la ventana modal de Histórico. Se conserva la política vigente de animaciones siempre activas de la aplicación.

**The Attendance Scope Rule.** Conserva en Asistencia el azul TSM, las cinco áreas independientes y la revisión de una jornada fechada junto a su evidencia original. Al trabajar en otro módulo, aplica su identidad y composición aprobadas. Las capturas del entorno local usan datos ficticios y no son activos raster del producto ni acreditan escrituras reales.

### Login: plantilla aprobada A/A/C/C/E

El dueño eligió esta plantilla en `docs/muestrario-login.html`: **A composición partida · A escena de torre y soldadores · C azul MES con campos grandes · C saludo del turno · E botón de placa troquelada**, con ajustes manuales posteriores del dueño. Se implementa en `frontend/src/features/auth/`. El login sigue fijo en claro.

- **Composición y escena:** escena animable a la izquierda y formulario sobre blanco a la derecha. En móvil la escena desaparece y queda el logo claro sobre el formulario. La marca del lado oscuro es discreta: logo de 3,5 a 4,25 rem centrado sobre el lema de 9 px, que va en dos líneas («Manufacturing Execution» y «System»). En móvil el lema vuelve a una línea.
- **Formulario:** acento azul MES (`#24439a`, fuerte `#1b3478`) en vez del petróleo anterior. Campos de 48 px con texto de 16 px y etiquetas de 14 px en todo puntero; ojo, enlace de restablecimiento y envío miden 44 px o más.
- **Encabezado:** fecha y hora locales sobre el título («Viernes 2 de octubre · 09:25») y saludo según la hora: días de 05:00 a 11:59, tardes de 12:00 a 18:59 y noches en el resto. El cambio obligatorio de contraseña conserva su título.
- **Columna del formulario:** franjas de «Volver al inicio» (arriba, con su borde derecho alineado al de los campos), hueco del aviso, tarjeta y un hueco igual abajo. Una laptop de 1366 × 768 con la barra del navegador (unos 657 px útiles) muestra todo sin desplazar la página.
- **Avisos:** en escritorio van centrados en alto entre «Volver al inicio» y el saludo, alineados con los campos. Flotan en su franja, así que aparecer o desaparecer no mueve el formulario. En móvil tienen una franja propia después del logo, reservada también vacía para avisos de dos líneas. En pantallas de menos de 36 rem de alto se permite desplazar la página para conservar el aviso sin tapar el saludo ni los campos.
- **Botón de envío:** placa con esquinas cortadas de 12 px. Mientras verifica corren franjas diagonales, sin porcentaje, y quedan quietas con movimiento reducido. Al aprobar se pone verde con destello y flecha. El foco se dibuja por dentro porque el recorte oculta un anillo exterior.

**The Login Plate Exception.** El chaflán del botón de envío es la única excepción a la Short-Radius Rule y vale solo en el login, incluido su modal. No lo extiendas a otros botones del producto.

### Landing: carga de fotografías y recorrido móvil

Las dos fotos usan variantes WebP por ancho y aparecen con una transición de
opacidad de 280 ms después de decodificarse; su espacio queda reservado desde
el inicio. La portada tiene prioridad alta y la foto de beneficios carga de
forma diferida. En pantallas de hasta 860 px, el flujo de OT se recorre sin
sección fija: los cuatro pasos y el esquema completo están visibles. Las entradas
son breves, las fotos no hacen parallax y la cabecera no aplica desenfoque.
En escritorio se conserva el armado por etapas y el parallax de las fotos.

### Mi perfil: plantilla B con resumen y mapa de C

El dueño aprobó la composición B del muestrario de Claude con la placa de identidad, los cuatro resúmenes y el mapa de acceso de C. La identidad aparece una sola vez en Cuenta; el menú izquierdo contiene solo el encabezado compacto «Mi perfil / Tu cuenta y tus ajustes» y sus cinco secciones. La sección activa lleva el único título principal y el contenido empieza junto al menú.

El anillo verde del avatar se dibuja alrededor de las iniciales al entrar en Cuenta, con la misma animación de 1,2 s del muestrario. Las cuentas inactivas mantienen un anillo gris estático.

- **Cuenta:** placa con nombre, usuario, rol principal, avatar y barrido de luz de izquierda a derecha. Debajo, Módulos, Roles, Reportes enviados y Con respuesta muestran los datos de la sesión y del buzón real; la falta de datos se muestra con una raya. El fondo con cuadrícula queda limitado a esta placa aprobada.
- **Edición:** «Editar datos» abre un formulario pequeño centrado con vista previa, descartar y guardar. La contraseña se completa directamente en su sección, como en la opción A. Se conservan las validaciones y el foco del modal.
- **Distribución:** las cinco secciones usan todo el ancho disponible del contenido. En escritorio, Contraseña reparte los campos y sus requisitos en dos columnas; Preferencias alinea las descripciones a la izquierda con sus opciones a la derecha. En celular se apilan.
- **Preferencias:** tema y posición del menú comparten el estado del shell y se recuerdan en el navegador.
- **Tus módulos:** se muestran los trece módulos por área, en columnas que se adaptan al ancho. Los permitidos usan sus iconos canónicos (Producción usa la fábrica) y se iluminan en secuencia al abrir el mapa, como en el muestrario; al pasar el puntero aparece la flecha. Los bloqueados no son enlaces ni se iluminan. Los permisos adicionales, incluido `photos.view`, siguen siendo obligatorios.
- **Móvil:** el índice abre una sección por pantalla con «Mi perfil» para volver. El formulario mantiene scroll interno cuando falta altura.

### KPI Instrument Strip

Los KPI comparables forman una sola superficie con divisores internos y una línea superior de estado. Una celda oscura (placa) puede anclar la población principal, con texto `--tsm-fg-on-plate`; el ámbar solo altera una celda cuando su dato lo justifica.

### Data Visualizations

Las visualizaciones usan canales neutros, cobalto para trabajo en curso y verde para finalización real. Cada gráfico mantiene etiqueta, valor accesible y texto de contexto; una marca visual nunca sustituye el número ni inventa una dimensión ausente.

## Do's and Don'ts

### Do:

- **Do** mantener una población y filtros comunes para todas las comparaciones de una misma vista.
- **Do** usar divisores, alineación y cifras tabulares para que la densidad se sienta precisa y no apretada.
- **Do** presentar ausencia, carga, error y calidad de datos como estados honestos dentro de la misma gramática visual.
- **Do** preservar foco visible, nombres accesibles y una alternativa textual para cada visualización.
- **Do** adaptar por reflujo, wrapping y scroll antes de ocultar funcionalidad.

### Don't:

- **Don't** convertir el workspace en una cuadrícula de tarjetas sueltas con radios grandes: las tarjetas agrupan instrumentos completos.
- **Don't** usar el acento o los colores semánticos como relleno ornamental.
- **Don't** agregar una segunda familia tipográfica ni volver a Google Fonts: Figtree se sirve desde la propia aplicación.
- **Don't** animar la entrada de paneles ni prolongar feedback más allá de una transición breve.
- **Don't** representar como cero, muestra o estimación aquello que la fuente declara no disponible.

### Tareo móvil: línea y selectores persistentes — 05/10/2026

La planilla móvil/tablet inicia en Producción Telecom, seguida de Producción Grating y Todos, con contadores y totales por línea. El formulario guiado conserva un único selector abierto, con cierre explícito por su encabezado, cambio a otro selector o Escape; tocar fuera y seleccionar no lo cierran. La apertura lleva el control a una zona visible y la lista dispone de desplazamiento interior para los últimos procesos. Se conserva el flujo y la identidad aprobados. Evidencia local: 53 pruebas, build y detector correctos, revisión en IAB a 491 × 668, captura output/qa/tareo-movil-procesos.png. Veredicto en el propio hilo: listo para revisión; Android físico no comprobado.


### Fotografías de planta: galería y selección móvil — 05/10/2026

La galería inicia el flujo tras la fecha y la carga principal. Mes/días y contexto de tareo son expansiones opcionales en el flujo, sin desplazar las fotos de entrada. Selección y acciones permanecen sobre la navegación móvil. Carga, identificación/corrección y revisión de envío usan el Modal compartido, con cierre explícito, foco protegido, cuerpo desplazable y acciones visibles. Las personas se filtran Telecom, Grating y Todos, con selección persistente y máximo de doce; el envío sigue exigiendo revisar OT/proceso y autorizarlo. Galería de una columna hasta 600 px y controles móviles de 48 px. La evidencia y el alcance del adaptador local están en el brief de Fotografías de planta; doce pruebas, build y detector correctos.


### Fotografías de planta: mesa de administración — 05/10/2026

La aclaración del administrador reemplaza la composición móvil como referencia principal: escritorio desde 1100 px dispone de archivo diario, galería de dos columnas e inspector con fotografía, captura, personas, destino y tramos. La asignación es inline y el envío permanece visible fuera del scroll del inspector. La identidad mineral/grafito/Figtree y los controles del sistema permanecen. Móvil mantiene una columna, fotografía ampliada y diálogos protegidos con acciones fijas. El flujo parte de carpetas diarias Drive, conserva originales y publica copias mediante «Realizar envíos» según el tareo a la hora de captura. El contrato y las evidencias locales de 1440 × 900 y 412 × 915 están en el brief; 16 pruebas frontend, build y detector correctos. ID de bandeja guardado localmente; activación real pendiente de credenciales Drive y revisión 0088; sin despliegue en esta entrega.

### Dashboard, catálogo OT, detalle e informes — 21/10/2026

Primera etapa solicitada por el usuario: Dashboard, catálogo de OTs, detalle e informes dentro de OT. La primera revisión de agrupación fue rechazada por parecer igual. El usuario aprobó Dashboard y catálogo en la segunda propuesta; se conservan sin cambios en la tercera. Dashboard mantiene distribución, indicadores y orden de foco, con título y etiquetas de lectura más claros. El catálogo pone las cinco categorías filtrables en una navegación lateral de 208 px, junto a la búsqueda/tabla; hasta 900 px pasa a un riel horizontal. La selección tiene contraste explícito y foco visible. No cambian fechas, población, filtros o URL.

El detalle y los informes de la segunda propuesta fueron rechazados. Para la tercera, el usuario eligió explícitamente «Sobrio y compacto: fondos claros, pestañas arriba y contenido bien enmarcado». El detalle usa una sola ficha clara de identidad del proyecto, foto opcional de 200 px y franja inferior de avance y recuentos. La navegación de secciones es horizontal sobre el contenido; ofrece acceso directo a Informes sólo cuando la capacidad de generación lo permite. El resumen conserva sus secciones secundarias en botones compactos y datos en filas con borde. Hasta 760 px usa el selector nativo de sección, apila la cabecera y muestra la foto opcional en una fila propia, sin reservar vacío cuando falta.

Informes pertenece al contexto de la OT y vuelve a esa OT. Una lista de tres tipos permite seleccionar el propósito; a su derecha se muestran el contenido, los diseños disponibles y el enlace «Preparar informe» a la ruta del tipo seleccionado. Se sustituye la composición de tres tarjetas altas con muestras decorativas. Hasta 760 px se apilan selección y detalle. En el editor, guardado/generación y pestañas forman una franja compacta; formulario y documento tienen marcos separados. Las pestañas ocupan una fila sobre el ancho completo, desplazable si no caben, con objetivos táctiles de 44 px. El documento descansa sobre un plano gris. Generar PDF/reporte sigue sin icono. Plantillas documentales, borradores, permisos, API y cálculos no cambian. La hoja dedicada order-document-workspace.css queda aislada de los módulos aprobados. Composición contrastada con Frontend Design de Anthropic y controles con Web Interface Guidelines de Vercel. Los componentes y estilos están integrados en las rutas reales del Dashboard, catálogo, detalle OT y sus informes, con los permisos existentes. La entrada de muestra frontend/design-review.html, marcada «Propuesta 3», usa esos mismos componentes y datos ficticios; sólo esa entrada auxiliar queda fuera del build principal. Al consolidar la integración se retiraron las reglas de tarjetas, navegación interna y cabecera oscura de las versiones descartadas. La revisión visual final sigue pendiente porque el control del navegador está deshabilitado en Work; las capturas anteriores no acreditan esta composición.

### Cuatro documentos de control por OT — 21/10/2026

La biblioteca presenta todos los formatos en una lista agrupada por propósito: «Avance del trabajo», «Registro fotográfico», «Estado de fabricación» y «Materiales y logística». La separación inicial entre «Control de producción» y «Otros formatos» fue rechazada por dificultar la búsqueda. Cada fila abre directamente su editor y explica la diferencia entre texto, fotos por página, diseños por foto y diseños por proceso. En escritorio, el propósito ocupa una columna de 205 px junto a las opciones; en móvil pasa a una cabecera sobre ellas. Se conserva el marco claro y se eliminan el panel duplicado de descripción y el paso intermedio de selección. Los editores mantienen las pestañas superiores, los dos paneles y Generar PDF sin icono. En logística, la búsqueda por marca o perfil y el selector de componente evitan un formulario largo; la actualización por grupo se abre de forma progresiva. Importar/reimportar solo afecta el borrador y el reemplazo se confirma inline.

Los documentos incorporan el formato aprobado por el usuario en los cuatro PDF de OT 138: Arial, azul #002B5C, encabezado de tres columnas únicamente al inicio, código y versión centrados, subtítulos sutiles, tablas de 1 px y fichas fotográficas de 2 px. La razón social y la dirección de planta pertenecen al documento emitido, conforme a la solicitud del usuario. El recorte inferior es visible y ajustable; no modifica los originales. La implementación y las verificaciones se documentan en docs/OT_CONTROL_REPORTS.md. La comprobación visual en navegador continúa pendiente por la configuración desactivada de Work.

El ajuste final de encuadres separa los cuatro grupos con 16 px sobre un fondo sutil y un borde completo de contraste fuerte por grupo. Cada propósito ocupa una cabecera horizontal compacta sobre sus opciones, evitando la columna lateral vacía en grupos con varios formatos. Las opciones conservan divisiones internas y la presentación se separa con una línea vertical. En móvil se usan 12 px de separación, título y ayuda se apilan y la presentación queda debajo de la descripción, sin divisor vertical.
