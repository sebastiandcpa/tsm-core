# Etiquetas rectangulares · Detalle por OT

STATUS: Implementado y validado localmente el 2026-10-04. Esta evidencia no certifica la publicación a Azure.

ROOT CAUSE: Los roles Responsable y Apoyo y la severidad heredaban el radio de pastilla. El usuario pidió sustituir ese aspecto redondeado.

FILES CHANGED: orderDetail.css, DESIGN.md y sidecar locales, contrato de la superficie y esta evidencia.

WHAT CHANGED: Una regla limitada a `.ot-detail` establece radio de 3px para estados, severidades y roles. Conserva los colores, texto y dimensiones existentes. No altera permisos, datos ni comportamiento operativo.

TESTS EXECUTED: Build de producción con comprobación TypeScript; una inspección Impeccable; revisión agrupada de Personal asignado e Incidencias en escritorio 1191×668 y celular 390×844, claro y oscuro.

TEST RESULTS: Build y tipos correctos. Todas las etiquetas observadas tienen radio calculado de 3px; cero desbordamiento de página en las ocho combinaciones. El detector no encontró problemas primarios; avisos sobre valores heredados de la escala y el radio intencional, ahora documentado en frontmatter. No se agregó una prueba que reproduzca el CSS; la CI completa del commit final precede la publicación.

MANUAL QA: Las capturas muestran Responsable, Apoyo, En ejecución, Asignado, Severidad MEDIA y ABIERTA rectangulares. Rojo y naranja siguen distinguiendo el caso abierto; los valores de color por tema constan en metrics.json. Navegación y selectores de tema y sección responden. Revisión visual sin cambios adicionales. Se restableció el tamaño normal y se dejó Personal asignado abierto en Codex.

RISKS: Datos sintéticos en la vista aislada del componente real. No se guardaron OTs de producción. No se probaron dispositivos físicos o navegadores externos. El juicio estético final pertenece al usuario.

GIT STATUS: Sólo se incluyen rutas propias de OT; el trabajo concurrente de Asistencia permanece fuera. Las capturas son evidencia local de QA, no recursos de la app ni imágenes de usuarios.

RECOMMENDED VERDICT: Apto para revisión del usuario y publicación una vez concluida la CI del commit exacto.
