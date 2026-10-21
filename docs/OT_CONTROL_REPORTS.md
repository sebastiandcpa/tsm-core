# Informes de control de producción por OT

En **OT → Informes** se ofrecen los cuatro documentos aprobados, junto a los formatos existentes, agrupados por lo que se necesita comunicar:

| Documento | Contenido |
| --- | --- |
| Reporte semanal de avance | Avance del lote, resumen, actividades, continuidad y registro fotográfico opcional. |
| Evidencia fotográfica | Objeto del registro con dos fotos en la primera hoja y cuatro en las siguientes, en dos filas de dos. |
| Estado de fabricación | Avance general, situación por grupo y siguiente etapa. |
| Estado logístico | Disponibilidad, pendientes, seguimiento y detalle del packing list. |

La selección tiene cuatro grupos visibles: **Avance del trabajo**, **Registro fotográfico**, **Estado de fabricación** y **Materiales y logística**. Cada formato abre directamente su editor. Semanal y producción se comparan como texto con fotos frente a solo texto; los tres registros fotográficos distinguen fichas de dos fotos al inicio y cuatro después, diseños por foto y agrupación por proceso. Las nuevas rutas están bajo `/orders/:orderId/informes/control/` y conservan la resolución del número de OT y el permiso `reports.generate` (administrador del sistema y producción oficina según el catálogo vigente).

## Documentos

La plantilla compartida conserva el encabezado de tres columnas solo al inicio, código `TSM-PR-FOR-01`, versión `01`, azul `#002B5C`, bordes de tabla de 1 px y marcos fotográficos de 2 px. El pie contiene la razón social y dirección de planta aprobadas, con la franja azul y roja. La impresión usa A4 y un pie fijo en cada página; las tablas repiten sus columnas al continuar.

Evidencia fotográfica mantiene dos imágenes en la primera hoja para dar espacio al encabezado y al contexto. Las hojas siguientes agrupan cuatro imágenes de menor altura, en dos filas de dos. Conserva la numeración, las explicaciones y la proporción de las fotos. Avance fotográfico conserva su línea azul y roja de cierre, sin el recuadro de «TSM CORE».

Los datos de cliente, número y descripción se precargan de la OT. Período, lote, porcentaje, textos y fotografías se completan manualmente. No se traslada el avance del 80 %, las fechas de noviembre ni el contenido de la OT 138 a otras órdenes. Para fotos históricas, el editor permite explicar que son de referencia. No se añaden fechas individuales ni nombres de archivo al documento.

El recorte inferior es ajustable entre 0 y 40 % (12 % inicial). Se aplica a la copia usada para generar el documento después de validar la imagen y su pertenencia a la OT. La vista previa aplica el mismo porcentaje. No altera ni reemplaza el original en Drive.

En cada fotografía, **Recortar / girar** abre el mismo editor de las plantillas anteriores: selección libre, proporciones, giro a izquierda/derecha, restauración y Aplicar. La edición queda en el borrador y se envía como copia; no reemplaza el original. Las fotos ya editadas no reciben un segundo recorte inferior automático. Al cambiar una foto se conserva el título y la explicación, pero se descartan los ajustes de la imagen reemplazada.

**Ampliar foto** o pulsar la miniatura abre una vista grande de la fotografía en evidencia, reporte semanal y avance fotográfico. Muestra la copia editada si existe; para fotos de la OT utiliza la imagen completa disponible. Se cierra con Cerrar, Escape o el fondo, recuperando el foco sin modificar el borrador.

El editor de recorte carga sus propios estilos, independientemente de haber visitado antes el detalle de la OT. Usa el espacio de la ventana, ajusta la fotografía al área disponible al girar o redimensionar y mantiene accesibles las acciones de aplicar/cancelar.

## Logística

`GET /api/v1/production/orders/:id/control-report-source` consulta los packing lists activos de la OT. Con `packing_list_id` devuelve marca, cantidad, descripción/ubicación y perfil del listado seleccionado. Se comprueba que pertenezca a la OT antes de entregar sus componentes.

La disponibilidad inicial es **Por confirmar**: registrar un componente no demuestra existencia de material. El editor permite confirmar estados individuales o aplicar un estado a los componentes filtrados por marca/perfil. También permite agregar componentes manualmente. Reimportar solicita confirmación antes de reemplazar componentes y disponibilidad; conserva el resto de textos. Todas estas acciones modifican únicamente el borrador.

## Persistencia y generación

Se reutiliza el almacenamiento local de los informes escritos. Cada combinación de OT y tipo tiene una clave independiente `tsm.informe.<tipo>.v1.<id>`. No se crean tablas ni se requieren migraciones. Los borradores son propios del navegador; las fotos locales que no caben mantienen el aviso y la recuperación parcial ya existentes.

`POST /api/v1/production/orders/:id/report-preview` admite los cuatro tipos nuevos. `POST /api/v1/production/orders/:id/control-report/:kind` genera el documento imprimible con el flujo existente de guardar PDF. Reutiliza límites de imágenes, verificación de pertenencia, optimización, concurrencia y permisos. Las consultas y la generación no escriben producción, almacén ni packing lists.

## Validación

- Backend: cuatro documentos, encabezado único, escape de contenido, permisos, límites, porcentaje, recorte real y aislamiento del packing list por OT.
- Frontend: selección de formatos actuales y nuevos, captura manual, selección de fotografías, importación, actualización por perfil, confirmación de reemplazo y borradores independientes.
- Comprobación de tipos y compilación de producción.
- La revisión visual en navegador requiere habilitar su uso en Work; estaba desactivado durante esta integración. No se ejecutó despliegue.
