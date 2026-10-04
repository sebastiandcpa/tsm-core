# Posición de lectura entre apartados

STATUS: Corregido en el lector compartido de Resumen y Alcance.

ROOT CAUSE: Cambiar a una ficha más corta reducía la altura total del documento; el navegador limitaba scrollY al nuevo final. En la reproducción inicial, 158.4px pasaban a 37.6px (salto de 120.8px). No había una orden explícita de subir.

FILES CHANGED: OrderReader.tsx, OrderReader.test.tsx, orderDetail.css y documentación local.

WHAT CHANGED: Antes de cambiar el lector, reserva sólo la altura necesaria para mantener la posición actual considerando viewport, zoom y contenido posterior. Altura CSS conserva decimales y un píxel de tolerancia de redondeo. Desactiva anclaje automático únicamente dentro del lector. Se recalcula cada elección y se libera cuando se elige estando arriba. No usa scrollTo ni animación del desplazamiento; conserva las transiciones de selección y contenido. No conserva la mayor altura visitada.

TESTS EXECUTED / RESULTS: Reader, Scope y Workspace: 89 pruebas correctas; incluidas después en el conjunto de 97 de la barra superior. Dos casos nuevos verifican cálculo con zoom, ausencia de scrollTo, liberación arriba, contenido posterior y paneles ocultos semánticamente. Typecheck/build correctos.

MANUAL / BROWSER QA: Clics reales con ratón sobre controles ya visibles, evitando el desplazamiento automático del ejecutor de locators. Escritorio 1480×668: Suministro → Fechas, 201.600006px antes y después (delta 0px). Celular 390×844: Suministro → Fechas, 200px antes y después (delta 0px). Alcance con el nuevo encabezado: Estructuras → Preparar el alcance, 280.799988px antes y después (delta 0px). Capturas antes/después en esta carpeta. Un primer cálculo perdía 0.8px por redondear offsetHeight; se corrigió con altura CSS decimal y tolerancia. El documento no sube al cambiar de apartado.

FINISH REVIEW / VERDICT: Conserva la ubicación de lectura con fichas de distinto tamaño, sin rediseñar módulos ni introducir una segunda barra de desplazamiento. Apto para publicación tras CI exacta.

RISKS NOT VERIFIED: Lectores de pantalla externos y navegadores adicionales. Cuando se llega al final de una ficha corta, la reserva mínima puede dejar espacio al pie; desaparece al seleccionar estando arriba y no acumula la altura máxima.

GIT STATUS: Corrección publicada junto al cambio solicitado de acciones e indicadores. Archivos ajenos preservados.

RASTER PROVENANCE: Capturas de componentes reales con datos de ejemplo en localhost, tomadas por el navegador de Codex; no se publican como recursos de la app.
