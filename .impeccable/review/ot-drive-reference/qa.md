# Referencia por OT y consulta sin duplicación

## STATUS

Implementación y revisión local completas. La publicación remota se acredita en el recibo de despliegue de `output/qa`, independiente de esta revisión visual.

## ROOT CAUSE

La cabecera asignaba una imagen conceptual por defecto y ocultaba cantidades, seguimiento y fechas en un desplegable. El administrador necesitaba escoger una referencia real para cada OT. La corrección final del usuario deja las fechas exclusivamente en su consulta existente.

## FILES CHANGED

- Cabecera editorial, selector administrativo de Drive, resumen, integración del workspace, contratos y vista aislada.
- Servicio y rutas de referencia por OT; columna lateral nullable `drive_file_id`, migración 0086 y capacidad opcional.
- Pruebas de permisos, pertenencia a la OT, publicación, encuadre, cancelación, concurrencia y preservación de fotos.
- DESIGN.md de la ruta, sidecar y contrato de superficie. Sin rediseño global.

## WHAT CHANGED

«Suministro y entrega» muestra suministro íntegro, cantidad documental, destino, elementos completados/total, lotes y personal. Conserva área y observaciones existentes. Las cinco fechas sólo aparecen en «Fechas», con «Por definir» cuando falta la fecha; no se inventan ceros por errores de consulta.

Sin referencia publicada no se monta ninguna fotografía ni marco vacío en la cabecera. Las fotos explícitamente publicadas antes de este cambio se conservan. Sólo el administrador del sistema puede buscar en la carpeta de Drive de esa OT, elegir una imagen, ajustar y publicar. El selector tiene permisos administrativos propios; no exige `production.edit`. El archivo original y la selección de la galería permanecen separados. La carga local existente queda como alternativa. Publicar/quitar devuelve el foco al botón vigente de la cabecera.

## TESTS EXECUTED / TEST RESULTS

- Tipos y build frontend: aprobados. Build conserva el aviso conocido de fragmentos superiores a 500 kB.
- 80 pruebas de workspace y muestrarios aprobadas en la última ejecución de esos archivos; la prueba de fechas del resumen aprobada aparte tras ajustar la expectativa de pendiente. Total local de esta validación: 81 pruebas frontend.
- 29 pruebas del servidor aprobadas; la prueba adicional de migración 0086 aprobada después de corregir su identificación de columna y rol de lectura. Comprueba conservación exacta de la foto binaria y catálogo de 14 columnas, upgrade/downgrade idempotentes en una base local desechable. Total: 30 pruebas backend.
- Las expectativas antiguas de desplegable y fechas «—» se actualizaron al contrato solicitado; no se eliminaron las comprobaciones de datos o permisos.
- `git diff --check`: sin errores de espacios.
- Detector Impeccable: una ejecución sobre los archivos UI modificados; 50 avisos informativos de tamaños, radios y colores locales heredados, sin hallazgos no informativos. Los tratamientos locales ya están descritos en DESIGN.md; no se promueven a tokens globales. La corrección posterior retiró la columna duplicada y sus estilos, sin introducir otro tratamiento visual.

## MANUAL/BROWSER QA

Dos rondas acotadas en el navegador de Codex: escritorio 1480×900, intermedio 820×1000, celulares 390×844 y 320×740; temas claro y oscuro. Consulta con registros y sin registros, rol de administrador y consulta sin edición. Búsqueda por nombre, selección, ajuste por teclado, publicación simulada, cancelación, retirada y regreso desde un error de Drive. Confirmada ausencia de fechas en suministro y conservación en «Fechas». No se observó desbordamiento horizontal en los tamaños medidos. El navegador recupera el foco al publicar/quitar; la última vista mantiene la demostración abierta.

Evidencia local: `desktop-dark.png`, `desktop-light.png`, `desktop-dates.png`, `mobile-dark-no-photo.png`, `mobile-dark-information.png`, `mobile-light-320.png`, `empty-office.png`, `drive-error.png`. Algunas capturas móviles usan el viewport porque la API de captura de página completa no estuvo disponible. El registro de consola conservó un aviso de `createRoot` durante la recarga de Vite al editar; no se añadió una reparación ajena al alcance.

## RISKS / NOT VERIFIED

El navegador y las pruebas usan respuestas de Drive controladas. No se ha publicado ni quitado ninguna fotografía real del usuario como parte de la validación. Queda por comprobar la selección real con su sesión administrativa y los archivos disponibles en la carpeta de una OT. La disponibilidad de Drive depende de la conexión ya configurada por el sistema; los errores conservan la foto guardada y permiten reintentar.

No hay raster nuevo de producción. Las ilustraciones de la galería de demostración reutilizan los recursos y procedencia existentes. El antiguo raster conceptual mantiene su procedencia en los muestrarios históricos y dejó de importarse como cabecera predeterminada de producción. Las capturas son evidencia de prueba, no recursos de interfaz.

## GIT STATUS / RECOMMENDED VERDICT

Cambio listo para validación completa remota y despliegue por digest, con respaldo/PITR y migración aditiva previos. Recomendación técnica: aceptar el cambio de interfaz y permisos sujeto al resultado remoto; el propietario conserva la decisión final.
