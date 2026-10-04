# Correcciones de módulos de Detalle por OT

STATUS: Implementado y verificado localmente; la publicación del commit exacto queda registrada en el recibo de despliegue.

ROOT CAUSE: El avance general estaba detrás del lote y cerrado. Incidencias repetía la envolvente y su encabezado; el contexto parecía una sola línea porque su contenedor seguía siendo flex. Los filtros del tareo agregaban una cuadrícula de opciones en el flujo y empujaban los datos hacia abajo.

FILES CHANGED: OrderWorkspacePage.tsx, OrderIncidentList.tsx, orderDetail.css, OrderLaborDetail.tsx, orderLaborTab.css, pruebas de Workspace, LaborDetail y LaborTab, documentación local y evidencia de esta revisión.

WHAT CHANGED: Avance general por proceso visible primero, luego Packing Lists con selección intacta. Casos de incidencias usan el lector común, con un único encabezado compacto, estado y severidad, descripción, contexto separado y resolución cuando existe. La presentación list usada en otras superficies permanece intacta. El tareo usa tres desplegables nativos, con selección, filtrado y costos existentes; no agrega otra fila de opciones. Controles de 44px y ancho completo en celular. No cambia APIs ni persistencia ni permisos.

TESTS EXECUTED / RESULTS: 87 pruebas correctas de Workspace, LaborDetail y LaborTab. Build y tipos correctos. Verifican orden visible antes de lotes, cambio de caso y resolución, carga diferida de incidencias, error y reintento vacío, combinación de filtros, total/costo filtrado, cero coincidencias, limpieza y conservación al cambiar de apartado. Advertencia de paquetes grandes ya existente. El CI remoto completo del commit exacto verifica el artefacto publicado.

MANUAL / BROWSER QA: Navegador de Codex, componente real con datos sintéticos, escritorio 1191×668, celular 390×844 y tamaño normal 1280×720; claro y oscuro. Cambio de incidencia CALIDAD a MATERIAL muestra su resolución. Día 23/09/2026 + Armado + Solo extras devuelve 1 HH y S/ 12.00; Habilitado + Solo extras muestra cero coincidencias y limpiar restaura todas las asignaciones. Planta consulta sin columnas ni importes de costo. Órdenes sin registros muestran estados vacíos de proceso, lotes e incidencias. Sin desbordamiento de página; la tabla conserva su desplazamiento horizontal propio. Al abrir el desplegable con clic en su posición visible: tabla Y=369.800018px, scrollY=215.199997px y altura de documento=980px, idénticos antes y después. El desplazamiento automático del clic de un localizador para enfocar un control fuera de su centro no se atribuye al componente. Controles móviles: 314.4×44px. Encabezado de caso: 16px. Contexto: grid real. Valores de color y medidas: metrics.json.

FINISH REVIEW / RECOMMENDED VERDICT: Cumple las tres correcciones y mantiene el estilo aprobado, Figtree, Carbon y tokens de ambos temas. Una inspección agrupada y una corrección de ancho de los selectores en celular, confirmada. Una ejecución del detector: 0 hallazgos principales, 35 consultivos de tamaños/radios heredados; no se alteró el sistema global para silenciarlos. Apto para publicar tras la verificación remota del commit exacto; la valoración estética final pertenece al usuario.

RISKS / NOT VERIFIED: QA visual utiliza datos de ejemplo; no modifica ninguna OT real. No se verificaron otros navegadores, un teléfono físico ni lectores de pantalla externos. Los desplegables son nativos: la lista emergente depende del navegador y sistema operativo; la captura de página no incluye su ventana nativa, pero la accesibilidad confirmó apertura y opciones. La publicación es una actualización de frontend, sin migración de datos.

GIT STATUS: Commit dedicado con rutas explícitas. Los cambios y capturas ajenos de asistencia permanecen fuera.

RASTER PROVENANCE: Capturas locales del componente real tomadas por el navegador de Codex en esta revisión. Evidencia de QA, sin alteraciones y sin publicación como recursos de la app. La foto ilustrativa elegida de la demo conserva su procedencia existente en media/PROCEDENCIA.md; no constituye una referencia predeterminada de producción.
