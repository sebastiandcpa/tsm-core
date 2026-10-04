---
name: TSM Core — propuesta de asistencia
description: Extracción provisional del prototipo, pendiente de revisión del usuario.
colors:
  attendance-blue: "#24439a"
  attendance-blue-hover: "#19347f"
  selected-blue: "#edf1fc"
  mineral-canvas: "#f0f2f4"
  paper: "#fff"
  soft-paper: "#f6f7f9"
  ink: "#19222d"
  muted-ink: "#5d6c7c"
  hairline: "#dbe1e8"
  presence-green: "#14765c"
  pending-amber: "#975d10"
  departed-cyan: "#356878"
  justified-violet: "#7045a1"
  danger-red: "#b43238"
  dark-canvas: "#14181e"
  dark-paper: "#20262e"
  dark-soft-paper: "#282f39"
  dark-ink: "#edf0f7"
  dark-muted-ink: "#acb8c8"
  dark-hairline: "#39424f"
  dark-selection-ink: "#b4c5ff"
  dark-selected-blue: "#29344f"
typography:
  headline:
    fontFamily: "Figtree, sans-serif"
    fontSize: "29px"
    fontWeight: 720
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Figtree, sans-serif"
    fontSize: "14px"
    lineHeight: 1.45
  record:
    fontFamily: "Figtree, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    lineHeight: 1.35
  label:
    fontFamily: "Figtree, sans-serif"
    fontSize: "11px"
rounded:
  control: "7px"
  surface: "12px"
  mobile-surface: "10px"
spacing:
  gap-workspace: "22px"
  surface-padding: "24px"
components:
  button-primary:
    backgroundColor: "{colors.attendance-blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 13px"
---

# Design System: TSM Core — propuesta de asistencia

## Overview

**Creative North Star: "Equipo y jornada a la vista"**

Descripción provisional del prototipo construido, no decisión de marca ni aceptación del usuario. La fuente es el HTML y su CSS/JS de restart. No modifica el canon global.

**Key Characteristics:**

- Padrón primero, movimientos complementarios y evidencia por fecha.
- Cuatro áreas sin iconos; nueve vistas con IBM Carbon.
- Densidad compacta, paridad claro/oscuro y movimiento contextual.

## Colors

Azul identifica selección, foco y acciones. Verde indica presencia; cian, salida; ámbar, pendiente; violeta, justificación. Siempre acompañan texto. Lienzo mineral, papel y líneas estructuran ambos temas.

## Typography

Figtree en toda la interfaz. Tablas de 12px, metadatos de 11px y cifras tabulares. El título principal baja a 26px en móvil. Los pesos son solicitudes CSS; el HTML incorpora archivos 400/600/700.

## Layout

Máximo 1500px, padding lateral 36px. Jornada: Hoy/Calendario. Revisión: Incidencias/Histórico. Planilla: Tareo/Reportes. Configuración: Personal/Horarios/Terminales.

Hoy combina padrón flexible y movimientos de 260px. A 1100px se compacta; a 900px se apilan movimientos y calendario; a 600px el padding lateral pasa a 16px. Los registros móviles conservan identidad, presencia, IN/OUT y revisión visible. El tareo y la cola móvil desplazan localmente. El calendario móvil usa marcadores contenidos y agenda textual.

## Elevation & Depth

Separación tonal y sombra difusa; valores en sidecar. Hover oscuro con elevación negra neutral. Sin cuadrícula decorativa general.

## Shapes

Controles de curva corta, superficies suaves y puntos circulares de estado. Drawer derecho de hasta 440px y altura completa; diálogo de hasta 560px.

## Components

Botones y campos comunes: mínimo 36px; foco de 2px separado 3px. El acceso móvil a ficha mide al menos 44px. Tablists con izquierda/derecha/Home/End. Carbon inline, viewBox 32 y tamaño habitual 18px; Producción usa fábrica real. Logo existente, blanco en oscuro.

Subrayado compartido 250ms, drawer 260ms, contexto de fecha 220ms y evento recibido 650ms. La simulación actualiza cantidad, fila y feed. Entradas omitidas con teclado. Previsualización explícita inicia activa; apagado y reduced-motion fuera de ella reducen duración a 1ms.

Carga, vacío, desconectado y error tienen recuperación. Fechas viajan a ficha, justificación, tareo e informes. Roles limitan escrituras; aprobación/cierre bloquean horas.

## Do's and Don'ts

- **Do** conservar fecha, población, permisos y texto de estado.
- **Don't** presentar la demo como producción o promover esta extracción al canon sin decisión del usuario.