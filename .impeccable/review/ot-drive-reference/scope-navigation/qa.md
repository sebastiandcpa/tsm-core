# Alcance · Menú lateral compartido con Resumen

STATUS: Implementado y validado localmente. La publicación conjunta conserva los cambios de referencia fotográfica por OT y fechas de la revisión superior.

ROOT CAUSE: Los apartados de Alcance aparecían en capítulos separados debajo de Estructuras. El usuario pidió explícitamente el mismo índice lateral que le gustó en Resumen.

FILES CHANGED: OrderScopeTab.tsx, OrderScopeTab.test.tsx, scope.css, OrderReader.tsx; DESIGN.md local, su sidecar y contrato de superficie. Esta carpeta contiene evidencia de navegador, no recursos de producción.

WHAT CHANGED:

- Índice de Estructuras, Cantidades y aclaraciones, Tipos y plantillas cuando están disponibles, Sites en Packing Lists cuando existen y Preparar el alcance.
- Una lectura visible a la vez. Los paneles operativos se mantienen montados y ocultos semánticamente para conservar filtros, estructura y selección múltiple durante la consulta. Los demás lectores conservan su montaje anterior.
- Selección de estructuras en una franja horizontal, evitando dos índices laterales anidados. El índice de apartados pasa a dos columnas en celular; las tablas desplazan dentro de su envolvente.
- Formularios, versiones de guardado, autorizaciones y devolución de foco existentes. Ninguna función nueva. La presentación tabular usada fuera de este detalle conserva su composición.
- El mensaje sin estructuras dirige a «Cantidades y aclaraciones», en vez de referirse a una tabla «de arriba» que ya no está allí. El indicador de selección múltiple usa un separador de 1px.

TESTS EXECUTED / RESULTS: Typecheck y compilación de producción correctos. OrderScopeTab: 11 pruebas correctas; OrderWorkspacePage: 73 pruebas correctas. Nuevos casos recorren todos los apartados, conservan filtro y selección al volver, abren/cancelan el formulario de tipo y verifican foco, ausencia de escrituras y permisos en datos vacíos. El primer caso falló por usar un nombre de diálogo abreviado; se corrigió al nombre real «Nuevo tipo de estructura» y volvió a pasar. La compilación conserva la advertencia existente sobre tamaño de paquetes.

MANUAL / BROWSER QA: Navegador de Codex, vista real de componentes con datos de ejemplo. Una ronda agrupada de escritorio 1480×900, intermedio 820×1000 y celulares 390×844 y 320×740, temas claro y oscuro, datos completos y escenario vacío. Selección NP-01, navegación a cantidades y regreso preservan la selección; teclado Enter abre el apartado de tipos, formulario cancela y devuelve foco a «Nuevo tipo». El documento no desborda horizontalmente; la tabla de cantidades conserva su desplazamiento interno. El índice móvil mantiene controles mayores de 44px. Una confirmación final verifica el texto vacío y el separador corregidos. Vista final abierta en Alcance.

FINISH REVIEW / VERDICT: El índice replica los tokens, Figtree, Carbon, jerarquía y movimiento finito del lector aprobado de Resumen. El contenido interior permanece plano, con un único índice lateral de apartados. El detector se ejecutó una vez sobre los tres archivos de interfaz: el único hallazgo no consultivo era un borde de 3px preexistente en selección múltiple, corregido a 1px. Las advertencias consultivas corresponden a tamaños y radios heredados, sin introducir escala tipográfica nueva. Recomendación técnica: apto para publicar tras la CI completa del commit exacto. La valoración estética final corresponde al usuario.

RISKS NOT VERIFIED: La vista aislada no guarda cambios operativos; el guardado real de alcance se cubre con sus pruebas existentes y la CI. No se modifica información de OTs reales desde la demostración. No se certifican aquí otros navegadores, lectores de pantalla externos ni toda la aplicación.

GIT STATUS: Los archivos de esta revisión se guardan en el commit dedicado al menú de Alcance. Los archivos ajenos al alcance se conservan sin incluirlos.

RASTER PROVENANCE: Capturas de interfaz generadas desde localhost por el navegador de Codex. No son fotografía industrial ni recursos incorporados a producción. Los recursos de la galería de ejemplo conservan su procedencia registrada en media/PROCEDENCIA.md.
