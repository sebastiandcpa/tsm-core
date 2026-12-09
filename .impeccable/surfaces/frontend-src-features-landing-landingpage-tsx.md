---
version: 1
slug: "frontend-src-features-landing-landingpage-tsx"
primary_target: "frontend/src/features/landing/LandingPage.tsx"
related_targets: ["frontend/src/features/landing/landing.css", "frontend/src/features/landing/media/PROCEDENCIA.md"]
---

Superficie pública de tsmcore.com, modo Persuade. Presenta TSM Core como MES para fabricación metalmecánica y explica la relación entre OT, Packing List, componentes, procesos y registros. Por solicitud del dueño, la comunicación pública describe la gestión de producción en general, sin inventarios de módulos activos o pendientes ni detalles de integraciones implementadas. El mapa desplegable explica las funciones generales de la disciplina MES con dos columnas: función y qué resuelve. No publicar estados de cobertura ni atribuir todas esas funciones a TSM Core. No inventar métricas, clientes, testimonios ni pantallas del sistema.

El usuario pidió un rebranding integral de esta landing. El lenguaje actual combina papel mineral `#F3F0E8`, grafito `#182421`, azul técnico `#2E679F` y cobre `#B75B2B`. Barlow Condensed lleva titulares y nombre de marca; Manrope lleva el cuerpo. Hay tres fotos conceptuales generadas para esta página: torre ventada de portada, componentes de torre en el flujo y planchas/cuerpo plegado en beneficios. El resto de las visualizaciones (plan versus planta, cronograma y suministros) son HTML/CSS, sin capturas fingidas. La procedencia de las fotos está en `media/PROCEDENCIA.md`.

La landing usa el mismo logotipo completo de engranaje que la aplicación, recoloreado en cobre para esta superficie. El pie oscuro presenta el logo junto a navegación y acceso para personal autorizado. El login, app.tsmcore.com y las pantallas internas conservan el azul original. No tocar asistencia: otro colaborador trabaja esa área.

La página usa como referencias concretas las planchas estructurales, barras, ángulos, pernería, arandelas, cable y herrajes de una torre ventada y un monopolo plegado. Las imágenes son conceptuales, no una OT concreta ni una conexión certificada. Evitar atribuir gestión de inventario completo, costes laborales, tiempos o resultados que el producto no acredita.

## Actualización 2026-12-08: familia MES + ERP

El dueño reposicionó la landing: TSM Core son dos sistemas de la misma familia, el MES (planta, mes.tsmcore.com, en uso) y el ERP (oficina, erp.tsmcore.com, construido y aún no en línea). Mensaje: «La planta y la oficina, en un solo sistema». El recorrido «Cómo funciona» cruza los dos sistemas (OT, packing list, avance y personal en el MES; compras y factura con cobro en el ERP) y la sección «Una familia, dos sistemas» sí enumera los módulos de cada uno, por decisión del dueño. Lo que falta (ERP en línea, envío a SUNAT, conexión automática MES–ERP, contabilidad) se dice como próximo, nunca como hecho. Visual: se conserva el diseño, pero el azul marino pasa a negro grafito (portada, cómo funciona, panel del MES, etapa actual de la hoja de ruta, pie y botones principales en fondo claro) para dar más seriedad; el azul y el cian quedan como acentos. El pie sigue sin «Ingresar» ni «Preguntas».

## Direction contract

THESIS: Un editorial de fabricación que une la materia física con los datos necesarios para seguir cada orden.

OWN-WORLD: Papel mineral, tipografía condensada amplia, paneles de grafito y azul, fotografía industrial usada con moderación, información explicada mediante diagramas accesibles del propio frontend.

STORY: Primero la promesa de una orden legible, después qué conecta un MES, luego la ruta de OT a registro, beneficios en monopolos y torres, gestión de producción y mapa general de la disciplina.

FIRST VIEWPORT: Titular y acciones a la izquierda, torre ventada conceptual a la derecha; acceso a la aplicación en la barra superior.

FINISH: Verificación visual en escritorio y móvil, construcción de frontend y detector de diseño.
