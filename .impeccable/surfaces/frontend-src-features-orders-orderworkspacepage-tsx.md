# Detalle por OT · Combinación aprobada

Modo: Operate. Extensión local de la app; el marco global conserva su identidad. Aprobación: elección explícita del usuario, 2026-10-03, «escogí estos diseños comienza con el cambio». Referencia funcional y visual: `docs/muestrario-detalle-ot.html` y `docs/muestrario-detalle-ot/concepts.js`.

## Direction contract

THESIS: Los módulos son el centro de consulta; una cabecera editorial compacta identifica la OT sin repetir toda su información.

OWN-WORLD: Figtree, Carbon y tokens TSM Core; ficha editorial con fotografía de fabricación, superficies limpias y azul de selección en ambos temas.

STORY: Identificar orden y estado; elegir sección; seleccionar un registro o desplegar una jornada; consultar datos y ejecutar acciones autorizadas.

FIRST VIEWPORT: Identidad y suministro breve a la izquierda, foto a la derecha; estado y acciones compactos. Avance y «Datos de la OT» en una línea; módulos inmediatamente debajo. Celular: foto pequeña junto al texto.

FORM: E adaptada por petición humana para reducir texto y altura: fechas, cantidad y contadores se despliegan bajo demanda. Foto administrada por OT; movimiento finito. Conserva módulos C/C/C/D/D/C/D/D/B/A. Sin sorteo.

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

Se conservan autorización, fechas, archivos, filtros, formularios y persistencia real. Los lotes muestran los datos efectivamente suministrados por el workspace; no se inventa una lista de elementos ausente del recurso. Costos de horas siguen `incluye_costo` del servidor. El expediente solo monta la consulta seleccionada. La cabecera conserva estado y avance; fechas, cantidades y contadores se despliegan en «Datos de la OT». El suministro completo también está disponible en Información.

La vista aislada `frontend/ot-selected-preview.html` utiliza el componente real con datos sintéticos y respuestas locales. El guardado de foto se simula; otras escrituras están desactivadas. No forma parte de la entrada de producción. Las capturas de prueba no son recursos publicados. La visual conceptual reutiliza la fotografía generada de fabricación de TSM Core, con procedencia documentada en `features/orders/media`.

La documentación de esta extensión se escribe en `frontend/src/features/orders/DESIGN.md`. El DESIGN.md global permanece fuera del alcance; no se corrige su deriva gráfica como efecto secundario.
