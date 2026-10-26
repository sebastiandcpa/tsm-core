# Informes de una OT

La opción adicional **Producción → Informes generales** permite preparar partes diarios y períodos con varias OTs. Comparte las herramientas fotográficas y no cambia estas plantillas por OT. Ver [flujo, fuentes y demostración local](../../../../docs/general-production-reports.md).

El módulo prepara documentos para explicar el avance semanal de producción. La OT aporta el contexto inicial; los textos del informe son editables y no actualizan los registros operativos.

## Familias y navegación

El recorrido es `/reports` → elegir OT → `/orders/:number/informes` → elegir familia. Las URL usan el número de OT; las peticiones y los borradores usan su identificador interno. Las tres rutas nuevas de informes admiten recarga directa mediante el enrutamiento de `backend/app.py`.

| Familia | Editor | Formatos |
| --- | --- | --- |
| Fabricación por proceso | `/orders/:number/reporte-fotografico` | Por proceso, Formato controlado y Mosaico; conserva el flujo y la URL existentes. |
| Avance fotográfico | `/orders/:number/informes/avance-fotografico` | `avance_fichas` · Fichas enmarcadas; `avance_control` · Formato de control; `avance_dossier` · Dossier de campo. |
| Informe de producción | `/orders/:number/informes/produccion` | Informe escrito sin fotos, con trabajos realizados, continuidad y responsables opcionales. |

En fabricación, «Cambiar tipo de informe» lleva al selector de familias de la misma OT. Está integrado en la cabecera de la galería y en la barra del editor junto a «Cambiar plantilla», sin una fila aislada de regreso. Este ajuste no cambia las plantillas PDF.

En avance, cada foto tiene título y explicación propios; se puede ordenar o quitar. Cambiar de plantilla conserva fotos, orden y textos. Las fotos verticales conservan el encuadre completo, sin recorte automático. En producción, «Informado por» y «Validado por» se activan por separado; el segundo corresponde al Jefe de producción. Los nombres son opcionales y una sección desactivada no se imprime.

El editor compacto de avance abre en «Fotos» y permite elegir una foto a la vez; «Agregar fotos» conserva el contenido existente y «Cambiar foto» mantiene su título y explicación. Las demás pestañas son «Resumen», «Datos» y «Diseño». Producción abre en «Avance» y ofrece «Trabajos», «Pendientes», «Comentarios», «Datos» y «Firmas»; en «Trabajos» se edita una actividad a la vez. Las pestañas admiten flechas izquierda/derecha, Inicio y Fin para cambiar de sección con el teclado.

## Contenido y borradores

- Cliente, OT, proyecto/estructura y periodo son campos editables. Producción añade trabajo y fecha de emisión.
- Avance requiere al menos una foto para generar; admite 40 en total, incluidas hasta 4 del equipo. Producción admite hasta 40 trabajos y requiere contenido en el resumen, trabajos, pendientes, próximas actividades o comentarios.
- Las fotos locales aceptan JPEG, PNG o WEBP de hasta 12 MB y 16 millones de píxeles. Se validan y optimizan en el navegador a JPEG, con lado máximo de 1600 px.
- Cada OT y familia conserva un borrador independiente en este navegador. Avance y producción usan `tsm.informe.{progress|production}.v1.{orderId}`; fabricación mantiene `tsm.reporte-fotografico.v1.{orderId}`. Fabricación guarda también el último estado al desmontar el editor y en `pagehide`, para conservar una edición al salir antes del guardado diferido de 400 ms.
- Si se agota la cuota local, se intenta guardar el texto y las fotos de la OT sin las fotos del equipo. La interfaz avisa tanto al guardar como al recuperar ese borrador; las imágenes siguen disponibles en la sesión abierta. Si tampoco se puede guardar la versión reducida, se indica que se mantenga la página abierta.
- «Empezar de nuevo» pide confirmación y reinicia únicamente el borrador de esa OT y familia. El reinicio está bloqueado mientras se genera el documento.

Los límites de texto y la restauración defensiva viven en `writtenReport.ts`; el backend vuelve a validar el contenido. Editar, previsualizar y generar no modifica la producción ni sube las fotos locales a Drive.

## Vista previa y generación

Avance y producción comparten una única fuente de documento: las plantillas Jinja de `backend/templates/reports`, construidas por `backend/services/written_report_builder.py`. Los cambios de composición deben llegar a esa fuente para mantener iguales la vista previa y la exportación.

El permiso `reports.generate` corresponde solo a Administrador del sistema y Producción Oficina. Comercial y Costos y presupuestos consultan los reportes existentes sin generarlos; ver `docs/report-cost-access.md`. Los botones de generación usan texto sin icono.

Todos los endpoints siguientes requieren `reports.generate` y usan el prefijo `/api/v1/production/orders/:id`:

| Operación | POST | Contrato |
| --- | --- | --- |
| Vista previa | `/report-preview` | `{ kind, report }`; permite contenido todavía vacío y devuelve `data.html_report`. |
| Avance final | `/progress-report` | `{ report, selected_images }`; reutiliza el procesamiento fotográfico existente. |
| Producción final | `/production-report` | `{ report }`; devuelve un documento sin imágenes y funciona sin Drive ni Pillow. |

La vista previa espera 400 ms tras los cambios y cancela peticiones obsoletas. Envía los textos e identificadores, títulos y descripciones de las fotos; **no envía bytes de imagen**. El backend devuelve marcadores `data-report-image`; la interfaz les adjunta miniaturas autenticadas de la OT o imágenes locales dentro del documento de vista previa.

En la generación final de avance, `selected_images` aporta las fotos seleccionadas y, solo entonces, los datos de las fotos locales. El servidor comprueba la correspondencia con el informe, la pertenencia de las fotos a la OT, formatos y límites de recursos mediante la canalización fotográfica existente. Los documentos finales devuelven `html_report`, `image_count` y `generated_at`.

«Generar PDF» abre el HTML preparado para imprimir o guardar como PDF desde el navegador. La vista previa representa el documento A4 continuo; la paginación definitiva corresponde a la impresión.

## Criterio visual

La interfaz de edición hereda la interfaz operativa de TSM Core descrita en `DESIGN.md`. Los documentos aplican los formularios TSM aprobados: A4, marcos cerrados azul marino, Figtree incrustada y registros claramente delimitados. Producción usa un título compacto centrado y un logotipo contenido.

El relato sigue datos generales → resumen → fotos o trabajos → continuidad y responsables cuando corresponda. El primer tramo del documento mantiene juntos encabezado, datos y resumen. El editor se adapta al ancho disponible; la hoja conserva su geometría A4. No sustituir los campos reales por texto decorativo ni duplicar las plantillas de impresión en React.

## Fuentes de mantenimiento

| Archivo | Responsabilidad |
| --- | --- |
| `OrderReportsPage.tsx` | Selección de familia y carga del contexto de la OT. |
| `WrittenReportStudio.tsx` | Secciones, campos, responsables y acciones del editor compacto. |
| `WrittenEditorTabs.tsx` | Pestañas accesibles y navegación por teclado con flechas, Inicio y Fin. |
| `WrittenContentEditors.tsx` | Selección y edición de una foto o actividad a la vez; incorporación y reemplazo de fotos. |
| `writtenReport.ts` | Modelo, plantillas, límites, restauración y contratos HTTP. |
| `useWrittenReportDraft.ts` | Persistencia local, galería, orden de fotos y generación. |
| `WrittenReportPreview.tsx` | Actualización diferida, imágenes de vista previa y escala A4. |
| `writtenReports.css` | Presentación adaptable del editor. |
| `backend/services/written_report_builder.py` | Validación y renderizado compartido de documentos escritos. |
| `backend/templates/reports/` | Plantillas, estilos de impresión y fuentes incrustadas. |
| `backend/controllers/api_v1_controller.py` | Permisos, endpoints y procesamiento final de imágenes. |

## Validación

Comandos para repetir desde la raíz, con las dependencias de frontend y backend instaladas; esta documentación no implica que se hayan ejecutado en cada edición:

```text
npm --prefix frontend run build
npm --prefix frontend test -- src/features/reports
.venv/Scripts/python.exe -m pytest backend/tests/test_written_reports.py backend/tests/test_photo_report_selection.py backend/tests/test_photo_report_letterhead.py backend/tests/test_photo_report_templates.py backend/tests/test_photo_report_uses_ot_metadata.py -q
```

La evidencia PDF de integración del 20 de octubre de 2026 está en `.impeccable/review/informes-integrados-2026-10-20/pdf-audit.json`: los tres formatos de avance y producción cortos ocupan una página cada uno; el caso de 40 fotos ocupa seis y el de 40 trabajos, ocho. Son resultados de esas muestras, no un número fijo de páginas. La revisión final se acotó a la corrección del pie: Dossier corto y largo muestran el cierre completo y Formato de control no presenta regresión en ese alcance.

El cierre de integración registró una compilación final de frontend correcta y 127 casos distintos aprobados entre la suite principal y sus reintentos focalizados, incluidos ocho del nuevo editor. Backend cubrió 55 casos de informes, incluida la OT inexistente, y 39 pruebas de enlaces: 94 en total. Estos resultados corresponden a esa revisión, no a una ejecución realizada al editar este README.

La pasada posterior de navegación y edición compacta registró 31 pruebas aprobadas de `WrittenReportStudio`, `PhotoReportStudio` y `PhotoReportStudioPage`, además de una compilación correcta. El navegador local sigue deshabilitado: no hay aprobación visual posterior ni capturas de la interfaz en vivo. Esta evidencia no acredita despliegue ni una revisión completa de la interfaz en vivo.

La comprobación posterior del reinicio durante un reemplazo pasó los 11 casos de `WrittenReportStudio.test.tsx`; junto a los 21 de galería/navegación son 32 casos distintos. La compilación final pasó. La revisión independiente resolvió el estado de reemplazo obsoleto; sigue limitada a fuentes, sin aprobación visual.
