# Detalle por OT · Combinación aprobada

Modo: Operate. Extensión local de la app; el marco global conserva su identidad. Aprobación: elección explícita del usuario, 2026-10-03, «escogí estos diseños comienza con el cambio». Referencia funcional y visual: `docs/muestrario-detalle-ot.html` y `docs/muestrario-detalle-ot/concepts.js`.

## Direction contract

THESIS: Los módulos son el centro de consulta; una cabecera editorial compacta identifica la OT sin repetir toda su información.

OWN-WORLD: Figtree, Carbon y tokens TSM Core; ficha editorial con referencia fotográfica elegida por el administrador para cada OT, superficies limpias y azul de selección en ambos temas.

STORY: Identificar orden y estado; elegir sección; seleccionar un registro o desplegar una jornada; consultar datos y ejecutar acciones autorizadas.

FIRST VIEWPORT: Identidad, suministro breve, estado y acciones compactos; avance y módulos inmediatamente debajo. Una foto publicada para esa OT aparece a la derecha, pequeña en celular. Sin referencia publicada no hay marco vacío ni foto predeterminada.

FORM: E adaptada por petición humana para reducir texto y altura. Suministro, cantidad, entrega y contadores se consultan directamente en «Suministro y entrega», sin desplegable superior. Las fechas quedan exclusivamente en «Fechas», según la corrección final del usuario. El administrador busca una foto en la carpeta de Drive de esa OT, encuadra y publica una única referencia; conserva la carga local como alternativa. Movimiento finito. Conserva módulos C/C/C/D/D/C/D/D/B/A. Sin sorteo.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Elección por módulo

| Sección | Elección |
|---|---|
| Resumen | C · Expediente |
| Alcance | C · Mesa de trabajo |
| Avance de producción | C · Packing Lists |
| Fotografías | D · Jornadas |
| Personal asignado | D · Actividad |
| Horas hombre | C · Procesos |
| Planos | D · Índice técnico |
| Otros documentos | D · Registro documental |
| Incidencias | B · Casos |
| Historial de cambios | A · Recorrido |
| Mensajería | Sin elección: conserva presentación y comportamiento |

## Límites

La petición posterior del usuario añade a Alcance el mismo índice lateral de Resumen. Organiza Estructuras, Cantidades y aclaraciones, Tipos y plantillas, Sites heredados cuando existen y Guía de preparación. Conserva filtros y selección al cambiar de apartado. El selector de estructuras pasa a una franja horizontal; en celular el índice de apartados usa dos columnas. No agrega funciones operativas ni permisos.

Se conservan autorización, fechas, archivos, filtros, formularios y persistencia real. Los lotes muestran los datos efectivamente suministrados por el workspace; no se inventa una lista de elementos ausente del recurso. Costos de horas siguen `incluye_costo` del servidor. El expediente solo monta la consulta seleccionada. La cabecera conserva estado y avance; suministro completo, cantidades y contadores pertenecen a «Suministro y entrega». Las fechas pertenecen exclusivamente a «Fechas» y las ausentes dicen «Por definir»; indisponibilidad de lotes o personal no se convierte en cero.

La vista aislada `frontend/ot-selected-preview.html` utiliza el componente real con datos sintéticos y respuestas locales. El guardado y el selector de Drive se simulan; otras escrituras están desactivadas. No forma parte de la entrada de producción. Las capturas de prueba no son recursos publicados. Las imágenes ilustrativas de la galería de ejemplo tienen procedencia existente; ninguna se asigna automáticamente a una OT. La fotografía conceptual anterior conserva su procedencia como referencia histórica del muestrario, pero dejó de ser el recurso predeterminado de producción.

La documentación de esta extensión se escribe en `frontend/src/features/orders/DESIGN.md`. El DESIGN.md global permanece fuera del alcance; no se corrige su deriva gráfica como efecto secundario.
