# Revisión local: Sites → Sub-OT → Packing List

Fecha: 05/10/2026. Veredicto: aprobado para revisión del cambio local; despliegue pendiente.

## Diagnóstico verificado

La estructura T02 de 42 m estaba bajo el alcance en borrador de la Sub-OT de 18 m. El alcance confirmado de la Sub-OT de 42 m no tenía estructuras. Producción ocultaba las unidades del alcance pendiente, por lo que un código T02 y un site visible en Alcance no ofrecían un destino elegible. Archivar existía, pero eliminar errores de PL vacío no.

## Cambio y comprobaciones

- Sub-OT explícita al vincular site y unidad; código automático para nuevos destinos.
- Corrección mantiene identidad y exige motivo; se bloquea ante cobertura o historial.
- Confirmación de cantidad explícita con referencia. El guardado de confirmación, estructura y site es atómico y valida permisos/versiones.
- El PL conserva el vínculo por ID; el nombre libre del site no lo sustituye. Renombrar un PL cubierto conserva el destino real.
- Borrado permanente sólo vacío/sin historial, confirmación visible, auditoría y compactación del orden. Borrar el lote conserva site y estructura.
- Escape devuelve del formulario al gestor sin cerrar ambos. Navegación por teclado utiliza el Modal existente.

Pruebas: 41 pruebas de regresión de servidor aprobadas; 17 nuevas pruebas de servidor aprobadas (el último conjunto de 20 también incluye las 3 de preparación de lotes); 25 pruebas de interfaz aprobadas. Compilación TypeScript/Vite aprobada. Se revisaron el gestor, la corrección y el selector nuevo en escritorio y celular. Se ajustó el ancho de los diálogos al contenido disponible para quitar el desborde de 13 px en celular. El detector mecánico señaló únicamente cuatro tamaños tipográficos preexistentes en scope.css.

## Evidencia

- [Corrección de Sub-OT en escritorio](desktop-correction.jpg).
- [Resultado del selector en escritorio](desktop-result.jpg).
- [Confirmación de borrado en celular, ancho corregido](mobile-delete-confirmed.jpg).
- [Vínculo nuevo en celular](mobile-new-site.jpg).

Las capturas provienen de los componentes reales con respuestas locales simuladas. La vista de prueba temporal no forma parte de producción. La OT real 2026-0136 permanece intacta y el cambio aún no está desplegado en app.tsmcore.com.
