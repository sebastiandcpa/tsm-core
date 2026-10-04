# Barra superior e indicadores de OT

STATUS: Implementado y comprobado. Pendiente de la publicación conjunta del commit exacto; el recibo de despliegue registra su estado final.

ROOT CAUSE: El usuario señaló acciones abajo a la izquierda dentro de la ficha y avance aislado. Pidió acciones arriba a la derecha fuera de la ficha, y reunir lotes, elementos completados y personal con avance.

FILES CHANGED: OrderEditorialHeader.tsx, editorialHeader.css, OrderWorkspacePage.tsx, OrderSummaryPanel.tsx, pruebas de Workspace y documentación local de la superficie.

WHAT CHANGED: Ruta a la izquierda y acciones a la derecha fuera de la ficha. Se conservan permisos, Avisos, Mensajería, Editar OT cuando corresponde, Volver al catálogo y editor de foto. Sin referencia, Elegir foto aparece en esa barra; con referencia, Cambiar foto conserva su posición en la esquina de la imagen. Una franja compacta reúne Avance general, Lotes, Elementos completados/total y Personal asignado, en ese orden; en celular usa dos columnas y conserva la barra. Suministro no repite contadores; conserva área y observaciones. Fechas permanece exclusiva. Los ceros reales son cero, la indisponibilidad de lotes/personal es —.

TESTS EXECUTED / RESULTS: 97 pruebas correctas entre Workspace, Reader, Scope, EditorialHeader, HeaderProposals y SummaryPanel. Typecheck y build correctos; advertencia existente de paquetes mayores de 500 kB. Las comprobaciones preservan acciones fuera de la ficha, contadores reales y cero, ausencia de duplicados, permisos, indisponibilidad, editor de referencia y foco. La verificación remota del commit exacto será la autoridad para producción.

MANUAL / BROWSER QA: Navegador de Codex, componentes reales y datos sintéticos. Ronda agrupada 1480×900, 820×1000, 390×844 y 320×740, claro y oscuro, con referencia elegida y sin referencia, con registros y ceros. Sin desbordamiento horizontal. La barra de acciones envuelve a la derecha en celular. Mensajería abre/cierra y devuelve foco; Avisos abre/cierra. Elegir referencia abre Drive de esa OT, selección y publicación simuladas cierran el modal y enfocan Cambiar foto. No se modificó ninguna OT real. El control de tamaño de una pestaña anterior quedó fijado en 390px; se abrió una pestaña de revisión y se verificaron las dimensiones efectivas antes de capturar cada tamaño.

FINISH REVIEW / VERDICT: Cumple el movimiento de acciones y agrupación solicitados, conserva el vocabulario, Carbon, Figtree y tokens TSM Core. Sin tarjetas KPI adicionales ni nueva función operativa. Una única ejecución del detector; los hallazgos consultivos son tamaños, radios y colores heredados de componentes ya aprobados. Ningún hallazgo no consultivo. Apto para publicar tras CI completa del commit exacto. La valoración estética final corresponde al usuario.

RISKS NOT VERIFIED: Referencia real de Drive en sesión administrativa de producción, otros navegadores y lectores de pantalla externos. Las fotos de la demostración siguen siendo ilustrativas; no se asigna una imagen predeterminada en la app.

GIT STATUS: Commit dedicado incluye este ajuste y conservación del desplazamiento; cambios ajenos de asistencia permanecen fuera.

RASTER PROVENANCE: Capturas localhost tomadas por el navegador de Codex. Evidencia de prueba, no assets de producción. La ilustración elegida explícitamente en la demo conserva la procedencia de media/PROCEDENCIA.md.
