---
name: TSM Core · Muestrario de asistencia por partes
description: Patrones observados en una demostración; ninguna alternativa está aprobada para la aplicación.
colors:
  primary: "#24439a"
  primary-dark-theme: "#a8bdf8"
  field: "#f2f4f8"
  field-dark-theme: "#101923"
  surface: "#ffffff"
  surface-dark-theme: "#182530"
  text: "#182737"
  text-dark-theme: "#e9f0f6"
  plate: "#243b50"
  plate-ink: "#f4f8fc"
  presence: "#087650"
  exited: "#0b6f88"
  pending: "#8e570b"
  justified: "#76539c"
typography:
  headline:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "30px"
    fontWeight: 750
    letterSpacing: "-0.035em"
  body:
    fontFamily: "Figtree, Segoe UI, sans-serif"
    fontSize: "14px"
    lineHeight: 1.45
rounded:
  control: "5px"
  surface: "6px"
spacing:
  group: "8px"
  field: "16px"
  section: "18px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "7px 12px"
---

# Design System: Muestrario de asistencia

## Overview

**Creative North Star: "Operación con identidad TSM Core"**

Registro descriptivo del HTML, limitado a esta demostración. El usuario pidió comparar cuatro composiciones y elegir cada parte; no eligió todavía una nueva identidad para la app. La landing, el dashboard y Mi perfil aportan jerarquía, selección desplazada, iluminación de iconos y placa de identidad.

**Key Characteristics:**

- Cuatro composiciones por pantalla y selección independiente.
- Identidad real, datos ficticios y funciones sujetas a permisos.
- Movimiento como respuesta a selección, entrada o cambio de estado.

## Colors

El azul vigente identifica acciones y selecciones. La placa de grafito aporta presencia en A y en los inspectores. El campo general queda limpio. Los colores de estado acompañan etiquetas escritas; verde representa presencia, cian salida, ámbar pendientes y violeta justificación. Los estados y el texto tienen variantes claras y oscuras.

## Typography

Figtree embebida en el HTML, con números tabulares. B da mayor escala a títulos y horas; C reduce el título para concentrar la consulta. Los títulos de alternativa van de 25 a 38 px según composición y ancho. Los controles funcionales tienen al menos 11 px. No se inventan fuentes ni iconos de texto.

## Layout

El comparador muestra selección a la izquierda y demostración a la derecha. Bajo 1000 px el selector se abre a demanda; las opciones Actual/A/B/C/D permanecen visibles. Las tablas anchas desplazan dentro de su propia región. El riel C se utiliza desde 1050 px de ancho interno. La cabecera móvil utiliza fecha breve y la comparación comparte fila con las opciones.

**The Independent Selection Rule.** Una elección modifica una de las 14 partes y conserva las otras trece.

## Elevation & Depth

Las superficies de trabajo usan principalmente tono y borde. La identidad A y los controles elegidos reciben profundidad suave. El brillo responde al puntero y al cambio de vista; no se utiliza como fondo general.

## Shapes

Controles compactos y esquinas suaves. D de submódulos utiliza una cápsula con indicador claro desplazado. La navegación principal nunca añade iconos; los submódulos conservan los SVG Carbon reales.

## Components

### Navigation

A es una placa, B un índice tipográfico, C un selector centrado y D cuatro accesos separados. Los submódulos son accesos iluminados, barra de tareas, riel o cápsula. Flechas y foco permiten navegación por teclado.

### Views

Hoy: equipos, diario, registro con inspector, columnas. Calendario: mes, semana, agenda, matriz. Incidencias: bandeja, motivos, fechas, matriz. Histórico: diario, comparación, persona, grupos. Tareo: hoja, persona, preparación, semanas. Reportes: preparar, consulta, contenido, documento. Personal: directorio, grupos, padrón con perfil, ficha. Horarios: semana, escala diaria, reglas, asignaciones. Terminales: actividad, inspector, registro, recorrido.

### Motion

Las entradas duran 300 ms, los iconos 490 ms y el barrido A 1050 ms. La cápsula se desplaza en 270 ms. Las animaciones utilizan ease-out y contenido visible como punto de partida. El sistema de movimiento reducido se respeta hasta que el usuario activa explícitamente Ver animación o las transiciones. Se puede desactivar; la navegación por teclado responde inmediatamente.

## Do's and Don'ts

- **Do** conservar datos de demostración, etiquetas de estado, foco y permisos.
- **Do** comprobar la composición real en celular y ambos temas.
- **Don't** trasladar estas alternativas al diseño global antes de la elección del usuario.
- **Don't** añadir cuadrícula al fondo ni iconos a la primera fila.

No canonizado: medidas o advertencias mecánicas de la composición Actual se preservan únicamente para comparación; no representan recomendaciones nuevas para la app.
