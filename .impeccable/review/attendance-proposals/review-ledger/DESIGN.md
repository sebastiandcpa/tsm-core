---
name: TSM Core — correcciones locales de asistencia
description: Registro del muestrario construido; autoridad limitada al contrato local.
colors:
  primary: "#24439a"
  primary-dark: "#b4c5ff"
  background: "#f0f2f4"
  paper: "#fff"
  soft: "#f6f7f9"
  graphite-dark: "#14181e"
  paper-dark: "#20262e"
  ink: "#19222d"
  ink-dark: "#edf0f7"
  muted: "#5d6c7c"
  line: "#dbe1e8"
  selected: "#edf1fc"
  green: "#14765c"
  cyan: "#356878"
  amber: "#975d10"
typography:
  body:
    fontFamily: "Figtree, sans-serif"
    fontSize: "14px"
    lineHeight: 1.45
  row-title:
    fontFamily: "Figtree, sans-serif"
    fontSize: "13px"
    fontWeight: 650
  label:
    fontFamily: "Figtree, sans-serif"
    fontSize: "11px"
rounded:
  bar: "4px"
  navigation: "9px"
  panel: "12px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  area-navigation:
    typography: "{typography.body}"
    rounded: "{rounded.navigation}"
    height: "44px"
  clock-bar:
    backgroundColor: "{colors.soft}"
    rounded: "{rounded.bar}"
    height: "11px"
  incident-row:
    textColor: "{colors.ink}"
    padding: "16px 24px"
---

# Design System: Asistencia — cambio local

## Overview

Registro de [contrato](contract.md), [QA](qa.md) y [veredicto](finish-review.md) para [el muestrario](../../../../docs/muestrario-asistencia-propuestas.html). El único hallazgo, ocultación de marcaciones entre 601–760px, quedó resolved; ship corresponde al fix puntuado. Sin aceptación del usuario ni aprobación completa del MES. Fuera del contrato rige [DESIGN.md global](../../../../DESIGN.md).

## Colors

Azul TSM señala selección y acción; verde, cian y ámbar distinguen estados. Superficies claras y grafito oscuro conservan la identidad existente.

## Typography

Figtree; jerarquía compacta y cifras tabulares para comparar fechas, horas y marcaciones.

## Layout

Cinco áreas directas: Jornada, Planilla, Histórico, Incidencias, Configuración; primera fila sin íconos. A 390px caben en una fila; a 330px, dos, con objetivos de 44px. Entre 601–760px los casos ocupan dos líneas con marcaciones visibles; hasta 600px se reordenan verticalmente. La barra 06:00–18:00 permanece visible en móvil.

## Elevation & Depth

Filetes y cambios tonales separan casos; la selección hereda el relieve breve de navegación.

## Shapes

Conservar los radios observados sin extenderlos como decisiones nuevas del MES.

## Components

[CSS](../../../../output/qa/attendance-review.css) mantiene comparación y detalle inline. [JS](../../../../output/qa/attendance-restart.js) conserva fecha, marcas originales, foco y permisos; apertura breve con ratón, inmediata con teclado. [Generador](../../../../output/qa/build-attendance-restart.py) fija áreas, Carbon real y fábrica en Producción.

## Do's and Don'ts

- **Do** conservar horas escritas, datos ficticios rotulados y ausencia por verificar.
- **Don't** convertir la composición rechazada o reglas locales en sistema global.
