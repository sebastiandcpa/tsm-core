# Detalle por OT · Combinación aprobada

Modo: Operate. Extensión local de la app; el marco global conserva su identidad. Aprobación: elección explícita del usuario, 2026-10-03, «escogí estos diseños comienza con el cambio». Referencia funcional y visual: `docs/muestrario-detalle-ot.html` y `docs/muestrario-detalle-ot/concepts.js`.

## Direction contract

THESIS: Los módulos son el centro de consulta; una cabecera editorial compacta identifica la OT sin repetir toda su información.

OWN-WORLD: Figtree, Carbon y tokens TSM Core; ficha editorial con referencia fotográfica elegida por el administrador para cada OT, superficies limpias y azul de selección en ambos temas.

STORY: Identificar orden y estado; elegir sección; seleccionar un registro o desplegar una jornada; consultar datos y ejecutar acciones autorizadas.

FIRST VIEWPORT: Ruta a la izquierda y acciones arriba a la derecha, fuera de la ficha; identidad, suministro breve y estado en la ficha. Avance, lotes, elementos completados y personal asignado se agrupan inmediatamente antes de los módulos. Una foto publicada para esa OT aparece a la derecha, pequeña en celular. Sin referencia publicada no hay marco vacío ni foto predeterminada.

FORM: E adaptada por petición humana para reducir texto y altura. Suministro, cantidad y entrega se consultan directamente en «Suministro y entrega», sin desplegable superior ni repetición de contadores. Las fechas quedan exclusivamente en «Fechas», según la corrección del usuario. La petición posterior mueve Avisos, Mensajería y Volver al catálogo fuera de la ficha, arriba a la derecha; la franja reúne avance, lotes, elementos completados y personal. El administrador busca una foto en la carpeta de Drive de esa OT, encuadra y publica una única referencia; conserva la carga local como alternativa. Movimiento finito. Conserva módulos C/C/C/D/D/C/D/D/B/A. Sin sorteo.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Elección por módulo

| Sección | Elección |
|---|---|
| Resumen | C · Expediente |
| Alcance | C · Mesa de trabajo |
| Avance de producción | C · Packing Lists |
| Fotografías | D · Jornadas |
| Personal asignado | D · Actividad, con índice de resumen y procesos solicitado después |
| Horas hombre | C · Procesos, con índice de resumen, procesos, personas y tareo solicitado después |
| Planos | D · Índice técnico |
| Otros documentos | D · Registro documental |
| Incidencias | B · Casos |
| Historial de cambios | A · Recorrido |
| Mensajería | Sin elección: conserva presentación y comportamiento |

## Límites

La instrucción del 04/10/2026 cambia la pestaña activa de los módulos a la superficie blanca del tema claro, con texto normal y sombra tenue. El tema oscuro usa la superficie correspondiente. La ruta global conserva su diseño: el usuario descartó las propuestas de navegación por el momento.

La corrección posterior de «Ver actividad» centra texto y flecha y agrega relleno horizontal de 10px al control, con etiqueta de 12px y altura mínima de 32px/44px. Conserva el capítulo y su movimiento existente. Evidencia: `ot-module-feedback-2026-10-04/activity-action/qa.md`.

La petición posterior del 2026-10-04 elimina las etiquetas ovaladas: estados, severidades y roles de asignación usan radio de 3px, limitado al Detalle por OT. Conserva su texto, significado y colores. Evidencia en `ot-module-feedback-2026-10-04/label-shapes/qa.md`.

Los comentarios del 2026-10-04 priorizan el avance general por proceso, visible primero, seguido de Packing Lists. Incidencias conserva B · Casos y adopta exactamente la envolvente de los otros lectores, sin encabezado exterior duplicado, con contexto separado y resolución íntegra. La siguiente petición da relevancia al contenido con rojo y naranja: severidad media naranja, alta/crítica roja, estado abierto rojo y en revisión naranja; resolución verde. Texto e ícono acompañan siempre la señal; las descripciones resueltas o canceladas quedan neutras. Día, Proceso y Tipo de hora del tareo usan desplegables nativos que no agregan opciones en el flujo bajo los filtros. Conservan selección al cambiar de apartado, cálculos y permisos. Revisión: `.impeccable/review/ot-module-feedback-2026-10-04/qa.md` y `incident-colors/qa.md`.

La corrección del 2026-10-04 iguala a 12px el espacio antes y después de los indicadores. Personal agrega un índice con todas las personas, cada proceso real y los registros sin proceso informado; conserva actividad y estados de toda la OT. Horas agrega Resumen general, Horas por proceso con costos autorizados, Horas por persona y Detalle del tareo con sus filtros persistentes. No infiere relaciones por puesto ni crea información ausente. La siguiente corrección reduce todos los títulos de módulos a 16px y compacta índices, filas y márgenes: ver más datos sin sacrificar controles de 44px en celular. Esta petición explícita amplía las composiciones aprobadas, sin reemplazar las funciones existentes.

La petición posterior del usuario añade a Alcance el mismo índice lateral de Resumen. Organiza Estructuras, Cantidades y aclaraciones, Tipos y plantillas, Sites heredados cuando existen y Guía de preparación. Conserva filtros y selección al cambiar de apartado. El selector de estructuras pasa a una franja horizontal; en celular el índice de apartados usa dos columnas. No agrega funciones operativas ni permisos.

Se conservan autorización, fechas, archivos, filtros, formularios y persistencia real. Los lotes muestran los datos efectivamente suministrados por el workspace; no se inventa una lista de elementos ausente del recurso. Costos de horas siguen `incluye_costo` del servidor. El expediente solo monta la consulta seleccionada. Al cambiar a consultas más cortas, el lector reserva únicamente la altura necesaria para conservar la posición actual sin desplazar la página. La cabecera conserva estado; avance y contadores pertenecen a la franja, suministro completo y cantidad documental a «Suministro y entrega». Las fechas pertenecen exclusivamente a «Fechas» y las ausentes dicen «Por definir»; indisponibilidad de lotes o personal no se convierte en cero.

La vista aislada `frontend/ot-selected-preview.html` utiliza el componente real con datos sintéticos y respuestas locales. El guardado y el selector de Drive se simulan; otras escrituras están desactivadas. No forma parte de la entrada de producción. Las capturas de prueba no son recursos publicados. Las imágenes ilustrativas de la galería de ejemplo tienen procedencia existente; ninguna se asigna automáticamente a una OT. La fotografía conceptual anterior conserva su procedencia como referencia histórica del muestrario, pero dejó de ser el recurso predeterminado de producción.

La documentación de esta extensión se escribe en `frontend/src/features/orders/DESIGN.md`. El DESIGN.md global permanece fuera del alcance; no se corrige su deriva gráfica como efecto secundario.
