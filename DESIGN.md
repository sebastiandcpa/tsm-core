---
name: TSM Core
description: Metrología de planta para operar fabricación con alta densidad, calma y trazabilidad.
colors:
  verification-blue: "#2e679f"
  verification-blue-strong: "#245580"
  verification-blue-soft: "#e8f1f8"
  mineral-canvas: "#edf0f1"
  paper-white: "#fbfcfc"
  paper-subtle: "#f3f5f5"
  sunken-steel: "#e5e9eb"
  graphite-ink: "#1c262e"
  secondary-ink: "#596873"
  faint-ink: "#66757f"
  hairline: "#d3dadd"
  hairline-strong: "#aeb9bf"
  instrument-plate: "#182832"
  data-track: "#dce2e5"
  verified-green: "#0f7755"
  verified-green-soft: "#e3f6ee"
  attention-amber: "#96590a"
  attention-amber-soft: "#fdf1dc"
  danger-red: "#bc2b2b"
  information-cyan: "#0b6f88"
typography:
  display:
    fontFamily: "Space Grotesk, Inter, Segoe UI, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.028em"
  kpi:
    fontFamily: "Space Grotesk, Inter, Segoe UI, sans-serif"
    fontSize: "29px"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tabular-nums"
  title:
    fontFamily: "Space Grotesk, Inter, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Inter, Segoe UI, -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, Segoe UI, sans-serif"
    fontSize: "10.5px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "0.035em"
  data:
    fontFamily: "Inter, Segoe UI, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    lineHeight: 1.25
    fontFeature: "tabular-nums slashed-zero"
rounded:
  chart: "2px"
  status: "3px"
  control: "4px"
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
    backgroundColor: "{colors.verification-blue}"
    textColor: "{colors.paper-white}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "34px"
  button-secondary:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "34px"
  field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "36px"
  panel:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.panel}"
  kpi-anchor:
    backgroundColor: "{colors.instrument-plate}"
    textColor: "{colors.paper-white}"
    typography: "{typography.kpi}"
    rounded: "{rounded.panel}"
    padding: "14px 15px 16px"
---

# Design System: TSM Core

## Overview

**Creative North Star: "Metrología de planta"**

TSM Core toma su carácter de certificados de calibración, bancos de inspección y rieles de instrumentos: superficies claras, divisiones exactas y cifras que se comparan sin ruido. La interfaz es industrial, seria y moderna, pero deliberadamente calmada; la marca aparece en la estructura y en el uso disciplinado del azul, no en decoración.

Es un sistema Operate de alta densidad para escritorio. Conserva contexto operativo, jerarquía y acciones autorizadas en cada adaptación responsiva; la compactación puede reorganizar, envolver o habilitar desplazamiento, pero no esconder funcionalidad esencial. El modo oscuro conserva las mismas funciones semánticas mediante tokens, con profundidad principalmente tonal.

**Key Characteristics:**

- Lienzo mineral y superficies blanco papel separadas por bordes finos.
- Tinta grafito, azul de verificación restringido y semánticos que siempre llevan datos.
- Space Grotesk para títulos y cifras principales; Inter para interfaz y datos densos.
- Densidad alta, radios cortos, sombras bajas y movimiento casi imperceptible.
- Resúmenes unidos como rieles de instrumentos, no colecciones de tarjetas flotantes.

## Colors

La paleta es una escala mineral fría con un solo acento operativo estable y semánticos reservados para evidencia real.

### Primary

- **Azul de verificación:** identifica acciones primarias, selección, referencias navegables y progreso activo.
- **Azul de verificación fuerte:** refuerza hover y estados presionados sin aumentar la saturación del resto de la pantalla.
- **Azul de verificación suave:** contiene selecciones y hover informativo sobre superficies claras.

### Secondary

- **Placa de instrumento:** ancla una cifra o identidad excepcional sobre fondo oscuro; no es una segunda paleta de navegación.

### Tertiary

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

**The Verification Restraint Rule.** El azul aparece en acción, selección, enlace o avance; no colorea paneles completos para decorar.

**The Data-Earns-Color Rule.** Verde, ámbar, rojo y cian solo aparecen cuando una condición de datos, seguridad o calidad justifica su significado.

## Typography

**Display Font:** Space Grotesk (con Inter y Segoe UI como fallback)  
**Body Font:** Inter (con Segoe UI y fuentes del sistema como fallback)  
**Label/Data Font:** Inter (con cifras tabulares)

**Character:** Space Grotesk aporta precisión geométrica a títulos y cifras principales. Inter sostiene controles, texto de apoyo y tablas sin convertir la interfaz en una exhibición tipográfica.

### Hierarchy

- **Display:** títulos de página de peso medio y tracking cerrado.
- **KPI:** cifras principales compactas, tabulares y de lectura inmediata.
- **Title:** títulos de panel sobrios; nunca compiten con el dato.
- **Body:** interfaz y descripciones de alta densidad con altura de línea contenida.
- **Label:** microetiquetas breves, normalmente en mayúsculas y con tracking moderado.
- **Data:** referencias OT, porcentajes, horas y valores comparables usan cifras tabulares; las columnas numéricas se alinean a la derecha.

### Named Rules

**The Two-Type Rule.** Space Grotesk se limita a marca, títulos y cifras principales; toda operación, etiqueta y tabla permanece en Inter.

**The Column-Comparison Rule.** Todo número que se compare verticalmente usa cifras tabulares y una alineación consistente.

## Layout

El workspace se centra hasta un ancho máximo amplio y organiza las superficies con una retícula base de 4 px. La separación habitual entre bloques es compacta, mientras que cabeceras, rieles de filtros y paneles conservan suficiente aire para escanear a distancia. Las composiciones analíticas pueden ser asimétricas cuando el peso informativo lo exige; los resúmenes comparables deben compartir una sola envolvente y divisores internos.

La adaptación responsiva refluye paneles y controles antes de reducir legibilidad. Las tablas operativas mantienen todas sus columnas mediante desplazamiento horizontal, los textos cortos pueden envolver y las cifras permanecen visibles. Ningún breakpoint elimina una función operativa.

**The Preserve-the-Instrument Rule.** En anchos estrechos, reordena o apila el instrumento completo; no sustraigas métricas, filtros ni acciones para hacer caber la composición.

## Elevation & Depth

La profundidad es híbrida y muy baja: el borde hairline y el cambio tonal hacen casi todo el trabajo. Los paneles en reposo reciben una sombra ambiental mínima; la elevación media se reserva para elementos transitorios o interactivos que realmente se separan del plano. En modo oscuro, el contraste entre tonos sustituye gran parte de la sombra.

### Shadow Vocabulary

- **Panel ambiental:** sombra casi plana para separar papel y lienzo sin producir tarjetas flotantes.
- **Elevación interactiva:** se reserva para superficies que se levantan o superponen temporalmente.
- **Popover:** la sombra más profunda pertenece exclusivamente a menús, diálogos y capas transitorias.

### Named Rules

**The Hairline-First Rule.** Separa estructura con borde y tono; usa sombra solo cuando la relación de planos la necesita.

## Shapes

La geometría es ortogonal y calibrada. Barras de datos y marcas pequeñas usan esquinas de 2–3 px; controles usan 4 px; paneles y rieles estructurales usan 6 px. Las píldoras se reservan para contadores o estados verdaderamente compactos, no como forma universal.

**The Short-Radius Rule.** Mantén la arquitectura operativa entre 3 y 6 px; un radio circular solo es correcto cuando la silueta comunica estado, conteo o control circular.

## Components

### Buttons

- **Shape:** control compacto de esquina corta, altura consistente y etiqueta de peso medio.
- **Primary:** azul de verificación con texto blanco; representa la acción principal del contexto inmediato.
- **Secondary:** papel blanco, borde fuerte e ink grafito; en hover toma el azul suave.
- **Quiet:** texto azul sobre fondo transparente; el hover añade apenas borde y tono.
- **Hover / Focus / Active:** transiciones de 100–120 ms; el estado activo desciende 1 px y el foco usa un anillo visible de doble contraste. Reduced motion elimina transformaciones.

### Cards / Containers

- **Corner Style:** panel calibrado de radio corto.
- **Background:** papel blanco; cabeceras y rieles usan papel sutil.
- **Shadow Strategy:** sombra ambiental baja y borde hairline permanente.
- **Internal Padding:** normalmente 12–16 px según densidad y jerarquía.

### Inputs / Fields

- **Style:** superficie blanca, borde fuerte, altura compacta y etiqueta superior en microtipografía.
- **Focus:** el borde cambia a azul de verificación y aparece el anillo de foco de doble contraste.
- **Error / Disabled:** el error usa rojo solo en mensaje o estado; el deshabilitado conserva forma y legibilidad con tono hundido.

### Data Tables

- **Header:** cabecera sticky en papel sutil, etiqueta compacta y hairline fuerte.
- **Rows:** altura densa, divisores finos y hover tonal; referencias OT se leen como enlaces azules.
- **Numbers:** cifras tabulares, alineadas por función; progreso combina canal neutro, barra azul y valor explícito.
- **Overflow:** las columnas no desaparecen; la envolvente proporciona desplazamiento horizontal.

### KPI Instrument Strip

Los KPI comparables forman una sola superficie con divisores internos y una línea superior de estado. Una celda oscura puede anclar la población principal; azul y ámbar solo alteran una celda cuando su dato lo justifica.

### Data Visualizations

Las visualizaciones usan canales neutros, azul para actividad y verde para finalización real. Cada gráfico mantiene etiqueta, valor accesible y texto de contexto; una marca visual nunca sustituye el número ni inventa una dimensión ausente.

## Do's and Don'ts

### Do:

- **Do** mantener una población y filtros comunes para todas las comparaciones de una misma vista.
- **Do** usar divisores, alineación y cifras tabulares para que la densidad se sienta precisa y no apretada.
- **Do** presentar ausencia, carga, error y calidad de datos como estados honestos dentro de la misma gramática visual.
- **Do** preservar foco visible, nombres accesibles y una alternativa textual para cada visualización.
- **Do** adaptar por reflujo, wrapping y scroll antes de ocultar funcionalidad.

### Don't:

- **Don't** convertir el workspace en una cuadrícula de tarjetas flotantes con sombras y radios grandes.
- **Don't** usar azul o colores semánticos como relleno ornamental.
- **Don't** aplicar Space Grotesk al cuerpo, controles o tablas densas.
- **Don't** animar la entrada de paneles ni prolongar feedback más allá de una transición breve.
- **Don't** representar como cero, muestra o estimación aquello que la fuente declara no disponible.
