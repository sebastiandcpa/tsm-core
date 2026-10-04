# Muestrario de Detalle por OT

Abre [el prototipo local](http://127.0.0.1:8843/muestrario-detalle-ot.html) con el servidor estático activo. Es un estudio independiente con datos sintéticos: diez secciones y Mensajería en ventana, cuatro diseños por cada una, **44 exploraciones**. Ninguna alternativa está elegida para implementar en el MES.

## Cómo probar y elegir

1. Consulta una sección y pulsa A, B, C o D en el selector inferior. Cambia solo la sección actual; las otras conservan su diseño. Cada módulo tiene cuatro nombres y estructuras propios.
2. Prueba registros, filtros, lectores, desplegables y acciones. «Elegir este diseño» marca tu preferencia por sección; en Mensajería usa el selector de su ventana y «Elegir».
3. «Mi combinación» muestra las once elecciones y permite volver a explorarlas. «Restablecer elecciones» borra la combinación guardada.
4. Cambia **Tema** y **Rol** para evaluar claro, oscuro y permisos. En celular abre **Ajustes** para esos controles; A–D permanece visible y la sección se elige con un selector nativo.
5. «Repetir movimiento» muestra la entrada otra vez y activa «Animación completa» si estaba apagada. Desmarca «Animación completa» para detenerlo.

Las elecciones se guardan por separado en este navegador (`tsm.ot-studio.choices.v3`). Recargar recupera esas elecciones y restaura las OT de ejemplo. «Reiniciar» descarta cambios simulados y restaura los cinco escenarios; conserva tus elecciones.

## Movimiento

«Animación completa» empieza activa por la petición de movimiento visible de este estudio. ON habilita entradas, barras, luces y desplegables principales aunque el dispositivo solicite reducción; OFF cancela los efectos y hace inmediata la interacción. Entradas de 500–660 ms, barras de 760 ms, luz de 1100 ms y desplegables de 300 ms. Repetir no acumula luces ni animaciones. Los datos se pueden leer desde el inicio.

## Escenarios

Desde «Órdenes de trabajo» abre el catálogo para elegir otra OT.

| OT | Qué permite evaluar |
| --- | --- |
| 2026-0133 | Datos abundantes: fabricación, dos lotes, seis personas, 286,5 HH y archivos; una estructura con site pendiente. |
| 2026-0141 | Alcance en borrador, cantidades pendientes y fechas de fabricación por definir. |
| 2026-0148 | Falta de documento, alcance y registros operativos; estados vacíos. |
| 2026-0119 | Fabricación terminada, avance completo y despacho real de ejemplo. |
| 2026-0124 | Fabricación en pausa con marca adicional «Fuera de fecha». |

Guía incluye «Probar recuperación de una sección» para ver el error y reintentar.

## Permisos

| Rol de ejemplo | Consulta y acciones representadas |
| --- | --- |
| Administrador | Todas las secciones, costos y acciones de ejemplo. |
| Producción Oficina | Edita OT, alcance y seguimiento; consulta medios, envía mensajes y abre Producción. Sin HH ni costos. |
| Planeamiento | Consulta fotografías, documentos, mensajes y HH con costos; envía mensajes y avisos (`messages.write`). Sin edición de OT ni Alcance. |
| Producción Planta | Consulta resumen, avance, personal, HH, incidencias e historial; accede al destino simulado de tareo. Sin fotografías, documentos, Mensajería ni costos. |

La sección sin permiso se oculta; la sección sin registros conserva su estado vacío. El prototipo no concede permisos reales ni cambia su definición.

## Acciones y propuestas

Guardar, enviar, publicar, retirar, preferencias de avisos y descargas se simulan en el navegador. Los cambios permanecen en memoria al cambiar de módulo, diseño u OT; recargar o reiniciar los descarta. Producción, Tareo y Reporte fotográfico son destinos existentes representados de forma limitada para probar el retorno. Porcentajes y distribución de costos son ilustrativos; el PDF de origen no se conserva.

Guía identifica como **propuestas de presentación** todas las composiciones A–D y sus lectores/selectores internos, el filtro por formato de Otros documentos C y la ficha de consulta de un registro HH. «Mi combinación» pertenece exclusivamente al muestrario. Mensajería conserva su ventana aparte.

## Recursos y procedencia

Referencias: landing, dashboard y Mi perfil reales. Figtree local, Carbon, logos y roles de color vigentes. `demo.css` aporta la base; `concepts.css` la presentación del estudio. `concepts.js`, `motion.js`, `demo.js`, `assets.js` y `data.js` contienen composiciones, movimiento, acciones, iconos y escenarios. [DESIGN.md](DESIGN.md) registra este sistema sin cambiar el de la app.

- Iconos SVG de `frontend/src/shared/ui/icon-paths.ts`, IBM Carbon (Apache-2.0).
- Figtree local (400/600/700) desde `@fontsource/figtree` (OFL).
- Logos claro/oscuro y favicon existentes del repositorio, sin modificar.
- `fabricacion.webp`: copia de `frontend/public/assets/hero-acero-chispas-ai-600.webp`.
- `plancha-conceptual.webp`: copia de `frontend/src/features/landing/media/plancha-cuerpo-proceso-ai-640.webp`.

Las imágenes industriales se declaran ilustrativas o conceptuales; no son evidencia de las OT. No se generaron imágenes nuevas. El escaneo registró cinco imágenes con procedencia y cero sin ella; los archivos `.json` junto a las imágenes registran el origen disponible.

## Validación y límites

[validacion.json](validacion.json) reúne **168 comprobaciones de representación y 33 de interacción, todas aprobadas**, más las verificaciones estáticas allí detalladas. Evidencia en `.impeccable/review/ot-radical-studio/`: `checks.json`, `flows.json`, `motion-samples.json`, capturas de escritorio/celular, `user-1254.jpg`, `entrega.jpg` y recapturas del reviewer. Los controles de representación cubren claro/oscuro y anchos de 1440/390 px; las capturas son muestras, sin inspección visual de las 168 combinaciones. La entrega se revisó también en el panel nativo de 1254 × 884 px.

La [revisión final](../../.impeccable/review/ot-radical-studio/revision-final.md) cerró la separación de fecha y cantidad en Fotografías D con `resolved`, `remaining: clear` y `disposition: ship`. Ese cierre corresponde a la corrección puntual; no aprueba una variante para producción. Las muestras demuestran movimiento efectivo sin medir FPS. El detector visual se ejecutó una vez con salida parcial; sus avisos se contrastaron con los tokens vigentes y se ajustaron borde y sombra del selector.

La validación corresponde al prototipo y sus recorridos. No cambia React ni backend, no prueba servicios reales y no sustituye una validación del MES. Para comentar una variante: «Resumen B · fechas · más iluminación» o «Alcance C · ficha T04 · ajustar acciones».
