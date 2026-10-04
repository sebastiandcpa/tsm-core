---
name: "TSM Asistencia — navegación provisional"
description: "Capa visual acotada a #navigation del muestrario"
colors:
  tsm-selected: "#3154b3"
  tsm-selected-deep: "#24439a"
  tsm-selected-dark: "#4567c6"
  tsm-selected-dark-deep: "#304fa5"
  inverse: "#fff"
typography:
  area:
    fontFamily: "Figtree"
    fontSize: "14px"
    fontWeight: 650
  view:
    fontFamily: "Figtree"
    fontSize: "13px"
    fontWeight: 550
rounded:
  area-group: "13px"
  area-selected: "9px"
  mobile-group: "12px"
  compact-control: "8px"
components:
  selected-area:
    textColor: "{colors.inverse}"
    rounded: "{rounded.area-selected}"
    height: "44px"
  secondary-view:
    rounded: "{rounded.compact-control}"
    height: "40px"
  secondary-view-mobile:
    rounded: "{rounded.compact-control}"
    height: "44px"
---

# Design System: Navegación de asistencia

## Overview

Capa provisional: disposición ship exclusiva de #navigation, sin aceptación del usuario. Reemplaza únicamente la sección anterior de navegación.

## Colors

Selección azul TSM: gradiente (125°; segundo tono al 72%), texto inverso y variante oscura.

## Typography

Figtree; áreas con mayor peso que vistas.

## Layout

Grupo de ancho natural en escritorio; cuatro columnas proporcionadas en móvil. Estado móvil solo en Hoy.

## Components

Selección compartida (260ms), sin transición con teclado o movimiento apagado; conserva reduced-motion. Primera fila sin íconos; vistas secundarias con Carbon real.
