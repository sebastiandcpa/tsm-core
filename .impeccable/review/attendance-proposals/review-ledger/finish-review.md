disposition: fix

Insumos: no hay comp, quality card, seed, spec ni build-state nuevos; no son obligaciones de este refinamiento solicitado directamente. Los tres marcadores del usuario no tienen ruta local; se toman sus palabras y su aclaración posterior como autoridad, y restart/review-desktop.png solo como anti-referencia. Fuentes muestreadas en los tres bloques; el resto del MES no se revisó. Revisión realizada por un subagente, sin sustitución inline.

## persistence

pass para el alcance. PRODUCT.md y DESIGN.md existen. El contrato local conserva la autoridad global de DESIGN.md y documenta la instrucción posterior que sustituye las cuatro áreas y la composición rechazada únicamente en este muestrario. No hay registro de aceptación del usuario. Las diez capturas requeridas existen, se abrieron y son válidas: escritorio y viewport del usuario 1469×1018; abierto y oscuro 1469×1185; Histórico 1480×668; Jornada 1470×663; móvil 380×822 para 390 solicitado; estrecho 320×755 para 330 solicitado. Son imágenes reconocidas por el visor aunque la API haya entregado JPEG bajo nombres .png. Incidencias de escritorio muestra el documento desde arriba; Histórico y móviles son capturas de viewport, con detalle móvil separado, y no se declaran páginas completas. No se repitió el detector.

## fidelity

| Elemento y autoridad | Estado | Evidencia |
|---|---|---|
| Cinco módulos principales, en el orden de la aclaración posterior | match | Jornada, Planilla, Histórico, Incidencias y Configuración aparecen sin íconos en la primera fila. El generador conserva nueve vistas y no contiene Revisión como área padre. |
| Acceso directo a Histórico e Incidencias | match | historico-desktop.png e incidencia-abierta-desktop.png muestran el contenido correspondiente sin una segunda fila redundante. Jornada conserva Hoy/Calendario. Planilla y Configuración conservan sus vistas y permisos en la definición de áreas y la QA suministrada. |
| Barra compartida de 06:00 a 18:00 | match | Jornada de escritorio y móvil muestran eje, horario previsto, tramo real y marca de ahora junto a las horas escritas. shiftBar convierte minutos respecto de 360/720, equivalente a AX0=360/AX1=1080 de la referencia antigua; José representa 06:54–10:24 y 3:30. |
| Incidencias reemplaza lista lateral y tarjeta gigante | match | Las cinco filas de escritorio comparan persona, fecha, motivo e ingreso/salida en una envolvente. El caso abierto despliega contexto y resolución debajo de su propia fila. La anti-referencia conserva la composición rechazada y no manda sobre este resultado. |
| Incidencias en 390px y 330px | adaptation | Reordenación vertical motivada por el ancho móvil indicado en el contrato: persona/fecha, motivo, marcaciones y apertura conservan lectura y acciones; el contexto queda debajo. Cinco áreas en una fila a 390 solicitado y dos filas a 330 solicitado. |
| Comparación de marcaciones en 601–760px | contradicted | attendance-review.css aplica display:none a .incident-summary>.incident-original y al cuarto encabezado en ese intervalo; la misma regla está en el HTML generado. Las marcaciones desaparecen de las filas cerradas y obligan a abrir cada caso para compararlas, incumpliendo la promesa de conservar juntas persona, fecha, motivo y marcaciones. |
| TYPE | match | Figtree existente, jerarquía sobria y cifras tabulares. Los avisos del detector sobre 17px/14px son advisory; las capturas no muestran desbordamiento o pérdida de jerarquía en esos tamaños. |
| MATERIAL | match | Superficies operativas, filetes y barras de datos reales; no se simulan materiales físicos ni hay obligaciones de nuevos raster. Carbon se conserva y Producción toma la fábrica del catálogo. |
| GROUND | match | Las capturas conservan el fondo limpio, superficies claras y grafito en oscuro que nombra el contrato, sin decoración añadida. |
| Veracidad y comportamiento de los tres bloques | match | La demostración está rotulada como ficticia. Los casos sin marcas dicen “Sin registro por verificar”, y el detalle explica que no confirma una falta. Las fuentes usan entrada/salida originales y fecha del caso; la QA suministrada documenta revisión 5→4 sin modificar marcas, filtros, permisos, foco, estados y movimiento breve con teclado inmediato. |

## ceiling

reached en el acabado verificable de estos tres cambios a los tamaños capturados. La precisión propia de Operate está en la alineación de casos, cifras, escala horaria, estados y detalle contenido. No hay quality card nueva que establezca otro techo. No se pide ornamentación ni movimiento adicional; el fallo del intervalo intermedio impide cerrar el alcance. Los avisos 17px/14px y radio 7 heredado no constituyen por sí solos una reparación material.

## material_fixes

1. Fidelidad / comparación y responsive: en output/qa/attendance-review.css, elimina la ocultación de .incident-original y su encabezado entre 601 y 760px; refluye las filas completas en ese intervalo para mantener persona, fecha, motivo y ambas marcaciones visibles sin abrir cada caso, regenera el HTML y comprueba un ancho dentro de ese tramo.

## keep

Conservar las cinco áreas directas y su orden, las nueve vistas, la barra 06:00–18:00 también en celular, las filas con detalle integrado, las fechas y marcas originales, el lenguaje de ausencia por verificar, permisos y foco, Figtree, azul TSM y Carbon; el dictamen no aprueba el resto del MES ni afirma aceptación del usuario.

## verdict

1. resolved — El único material fix, marcaciones ocultas entre 601 y 760px, queda resuelto: tablet-601-light.png, tablet-601-dark.png, tablet-760-light.png y tablet-760-dark.png son capturas válidas del inicio de Incidencias y muestran ingreso/salida junto a persona, fecha y motivo sin abrir el caso. Las fuentes y el HTML generado mantienen .incident-original con display:block en todo ese intervalo; las filas distribuyen identidad/fecha arriba y motivo/marcaciones debajo, con la acción al extremo. Las capturas son de viewport, no de la lista completa; la regla conserva las mismas marcaciones para las cinco filas.

Regresiones del lote: ninguna visible en las cuatro recapturas. Navegación conserva las cinco áreas legibles; búsqueda y filtros refluye sin recortes; fecha, motivo, datos originales y acción siguen juntos en claro y oscuro. No se realizó un nuevo hunt ni se repitió el detector.

## remaining

clear. Este ship cubre el material fix puntuado; no aprueba el resto del MES ni afirma aceptación del usuario. El bloque anterior conserva el dictamen inicial como registro del hallazgo ya resuelto.

disposition: ship
