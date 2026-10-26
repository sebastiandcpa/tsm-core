# Informes generales de producción

Se accede desde **Producción → Informes generales** (`/production/informes-generales`). Es un flujo independiente de la OT. Se mantienen las familias y plantillas actuales de informes por OT.

Las dos plantillas usan `GeneralProductionReportsPage`, los mismos campos, vista previa, selección fotográfica y persistencia: **Parte diario de producción** (una fecha) e **Informe de avance de producción** (rango inclusivo, hasta 367 días). La plantilla y los filtros se aplican con «Recuperar registros». La generación se bloquea si hay filtros pendientes para evitar emitir el documento anterior con una selección distinta en pantalla.

## Datos recuperables y criterio de fechas

| Fuente | Fecha utilizada | Contenido y limitación |
| --- | --- | --- |
| Eventos de ejecución normalizada | Instante del registro convertido al día de planta, UTC−5 | Inicio, pausa, reanudación, variación registrada, ajuste y término. Se identifican como **fecha de registro**, pendiente de confirmar como día trabajado. Las instantáneas de migración y la administración del equipo no se convierten en actividades. |
| Eventos de producción simple | Día de registro en planta | Diferencia entre cantidades anteriores y posteriores, con la unidad declarada. Notas y cambios de fechas se presentan para revisión. No se distribuyen cantidades entre fechas de inicio y término. |
| Tareo activo con OT | `fecha_trabajo` | Proceso y nota declarada; sin nota, la descripción queda pendiente. Se consultan exclusivamente las columnas necesarias, sin horas, personas, jornales ni costos. Identidades estables al cambiar filtros. |
| Fotografías publicadas | Fecha de captura convertida al día de planta | OT y, cuando existe, proceso vinculado en la bandeja. Orden inicial del catálogo de fabricación. Las fotos sin fecha de captura no reciben una fecha inventada. |
| Catálogo de OTs | Contexto actual, sin repartir avance | Número y proyecto. Incluye OTs archivadas para informar períodos históricos; no restringe la búsqueda a las OTs actualmente activas. |

«Todas las OTs con actividad» incorpora las OTs que tienen alguno de esos registros en las fechas consultadas. «Elegir OTs» permite filtrar y completar manualmente una OT sin registros. Una fotografía no acredita por sí sola cantidad fabricada. Los eventos, notas y fotos pueden referirse al mismo trabajo: el editor permite retirar duplicados, agregar trabajos y corregir fechas, proyecto, proceso, descripción, estado y observaciones. Las correcciones se conservan al recuperar un registro coincidente dentro del período.

No se toma el acumulado actual de Producción como avance diario. No se calculan porcentajes ni cantidades estimadas. El documento indica expresamente que las actividades corresponden al período y no representan el avance acumulado de las OTs. Los estados iniciales describen el hecho registrado, no el estado actual de la OT.

## Fotografías, borradores y permisos

Las fotos son opcionales y no se incluyen sin selección. Cada OT reúne sus trabajos en una tabla con fecha y proceso; debajo se muestran sus fotos en una sola fila, numeradas y con proceso y fecha. Se pueden titular, describir, ocultar, retirar y reordenar dentro de la OT, incluso entre días. Con más de seis fotos, los textos se presentan en un detalle numerado debajo para mantener legibles las descripciones sin romper la fila de imágenes. Se admiten 40 en total y hasta cuatro fotos del equipo, coherente con las herramientas existentes. `PhotoEditor`, `ReportPhotoPreview`, `photoEditing` y las validaciones y presupuestos de imagen del servidor se reutilizan. Los recortes y giros producen copias; se conserva el original para restaurarlo. La exportación usa `object-fit: contain` y no impone un recorte automático.

«Guardar borrador» persiste una instantánea en IndexedDB, incluidos textos, contexto, originales locales, transformaciones y copias editadas. Los borradores se filtran por usuario y se recuperan desde la lista de este equipo; permiten guardar varios documentos. El guardado es explícito y avisa si falla. Se advierte al salir con cambios pendientes. **No son borradores compartidos en el servidor**: requieren el mismo navegador y origen, y se pierden si se elimina su almacenamiento.

La ruta, la entrada desde Producción y los tres endpoints requieren `reports.generate`. Se conserva el permiso vigente para Administrador del sistema y Producción Oficina. Comercial, Costos y presupuestos y Producción Planta no reciben generación por este cambio. No se añaden permisos ni migraciones.

## Vista previa y PDF

`backend/templates/reports/general_production.html` es la única fuente del documento; ambos diseños y la exportación comparten el mismo renderizador. Se reutilizan el logo, Figtree y el azul `#002b5c` con líneas de 1–1.5 px de las plantillas actuales, sin códigos documentales nuevos.

El encabezado completo aparece una sola vez. Las cabeceras de tabla se repiten cuando es necesario y se mantienen unidas a sus filas. Las fotos y sus pies permanecen juntos. El pie legal se imprime en cada página mediante el margen de página CSS, separado del contenido. Se comprobó la exportación en Edge/Chromium con soporte de márgenes de página CSS.

«Generar PDF» sigue el mecanismo de los informes existentes: prepara un HTML con fotos incrustadas, abre el documento e incorpora el botón de impresión del origen de la app. Para guardar se elige **Guardar como PDF**, **A4**, escala **100 %**, sin encabezados/pies del navegador. Si se bloquea la ventana emergente, queda un enlace para abrir el documento. No se guarda un PDF en el servidor ni se suben fotos a Drive.

Endpoints bajo `/api/v1/production/general-reports`: `GET /source?start=AAAA-MM-DD&end=AAAA-MM-DD&order_id=…` (OT repetible), `POST /preview` (`{report}`) y `POST /generate` (`{report, images}`). La vista previa solo recibe metadatos; los bytes se envían al generar. El servidor valida fechas y pertenencia de cada fila a la selección y de cada foto publicada a su OT antes de procesar imágenes. Un fallo de foto no produce un informe silenciosamente incompleto.

## Demostración local y verificación

Después de compilar el frontend, desde la raíz:

```powershell
npm --prefix frontend run build
.venv\Scripts\python.exe backend/scripts/run_general_reports_demo.py
```

El script crea una **base SQLite nueva y desechable en la carpeta temporal**, distinta de la configurada. Solo escucha en `127.0.0.1:5086`, con identidad local de Producción Oficina. No requiere credenciales ni conexión a Drive. Incluye dos OTs con actividad del 19 al 21 de octubre de 2026 y una sin actividad. Tanto la interfaz como los documentos identifican los datos como **EJEMPLO**. Las imágenes ilustrativas ya existentes en el repositorio se sirven exclusivamente en este proceso de demostración; no representan trabajos reales. Detener el proceso termina el acceso de demostración.

- Período: `http://127.0.0.1:5086/production/informes-generales?start=2026-10-19&end=2026-10-21`
- Diario: `http://127.0.0.1:5086/production/informes-generales?kind=daily&start=2026-10-20&end=2026-10-20`

Validación automatizada:

```powershell
.venv\Scripts\python.exe -m pytest backend/tests/test_general_production_reports.py backend/tests/test_written_reports.py backend/tests/test_control_reports.py backend/tests/test_photo_report_selection.py backend/tests/test_photo_report_letterhead.py backend/tests/test_report_cost_roles.py -q
npm --prefix frontend test -- src/features/reports src/features/production/ProductionPage.test.tsx src/app/layouts/navigationGroups.test.tsx --maxWorkers=1 --no-file-parallelism --testTimeout=20000
```

La evidencia de navegador y PDF está en `.impeccable/review/general-production-2026-10-26/`. La revisión comprende filtros, trabajo manual, giro/recorte, ampliación, orden y visibilidad de fotos, comparación de bytes del original, guardado y recuperación tras recargar, las dos plantillas, navegación móvil y PDF. Las capturas móviles se toman como vistas reales del contenedor de desplazamiento del cuerpo. Los PDF finales de ejemplo están en `output/pdf/informes-generales-2026-10-26/`. No se ha hecho commit ni despliegue.
