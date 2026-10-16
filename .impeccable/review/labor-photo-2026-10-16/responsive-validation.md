# Tareo y Fotografías: comprobación adaptable del 16/10/2026

El usuario aprobó el acabado de escritorio de ambos módulos. Esta revisión conserva esa composición y ajusta exclusivamente las reglas de móvil y tablet.

## Comprobaciones realizadas

- Las 127 pruebas de los 11 archivos de `frontend/src/features/labor` pasaron con un solo worker. Incluyen identificación móvil, material, filtros, carga, conservación del borrador y el registro guiado de tareo al cambiar entre tamaños.
- La compilación de producción y comprobación de tipos pasaron después de los ajustes de CSS.
- Se revisó la cascada de estilos en los intervalos 320–380, 381–700 y 701–1099 px, así como los controles con `pointer: coarse`. Es una inspección de código; no equivale a medir el render en esos tamaños.
- El diff no presenta errores de espacios.

## Ajustes de esta revisión

- Tareo: controles principales, recursos, filtros y acciones de al menos 44 px en tablet; fecha de 48 px con fuente de 16 px. El grupo de fecha pierde su columna vacía en móvil. Por debajo de 381 px, fecha y acción principal se apilan para evitar competir por el ancho.
- Fotografías: navegación, enlaces, filtros, personas elegidas y resúmenes de detalles tienen objetivos táctiles de al menos 44 px. La región de información de las tarjetas conserva altura estable y dispone de 196 px en móvil/tablet para las acciones táctiles.
- El encabezado de la galería permite contraer el título y limita el botón de selección en móvil para que pueda envolver su texto. Se reduce a 24 px el espacio inferior general en móvil/tablet.
- Se mantiene la vista de escritorio aprobada, incluido su visor de altura estable y su barra flotante de selección.

## Límite de la validación

La herramienta del navegador devolvió `Local browser use is disabled in Work settings`, también después de intentar abrir los ajustes mediante el enlace oficial `codex://settings/browser-use`. No hay una herramienta disponible que active ese permiso. No se tomaron capturas nuevas, no se verificó el render móvil/tablet ni la interacción táctil real, y no se asigna una puntuación visual. Las capturas anteriores de esta carpeta documentan revisiones previas y no acreditan estos últimos ajustes.

La reproducción local está preparada en `frontend/labor-photo-review.html`, con parámetros `module=photos` o `module=labor`, `width` y `height`, usando datos ficticios. La comprobación visual queda pendiente cuando se habilite el navegador. No se sincronizó Drive real ni se realizaron escrituras operativas.
