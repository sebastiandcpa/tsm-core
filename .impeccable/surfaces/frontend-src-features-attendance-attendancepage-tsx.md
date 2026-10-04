---
primary_target: "frontend/src/features/attendance/AttendancePage.tsx"
related_targets: ["frontend/src/features/attendance/AttendanceNavigation.tsx", "frontend/src/features/attendance/AttendanceViews.tsx", "frontend/src/features/attendance/AttendanceVisuals.tsx", "frontend/src/features/attendance/components/PresenceTable.tsx", "frontend/src/features/attendance/AttendanceTimesheet.tsx", "frontend/src/features/attendance/attendance.css", "frontend/src/features/attendance/attendance-approved.css"]
---

# Control de asistencia

Operate: RR. HH. consulta jornadas, revisa incidencias y prepara el tareo. La referencia vigente es `docs/muestrario-asistencia-propuestas.html`, aprobada el 03/10/2026 con «me gusta realiza el cambio». El dueño fijó cinco áreas independientes en este orden: Jornada, Planilla, Histórico, Incidencias, Configuración. Esta aprobación sustituye el brief anterior A/A/B/A/D/C/B de cuatro áreas y tarjetas de incidencias por persona, únicamente en Asistencia. Se conservan APIs, cálculos, RBAC y las nueve vistas con sus claves de enlace. El móvil conserva barras de reloj, acciones y datos de las hojas. No hay nuevos activos raster de producto.

## Direction contract

THESIS: Distinguir la presencia de un vistazo y revisar una jornada fechada en el lugar donde se selecciona.

OWN-WORLD: Azul TSM, Figtree local, íconos Carbon, controles compactos, fondo mineral claro y grafito oscuro. Superficies operativas neutras con esquinas de 12 px y sombra tenue; colores de estado actuales. Sin cuadrícula de fondo ni valores de producción inventados.

STORY: Encontrar el área, leer presencia sobre un reloj común, abrir una jornada con sus marcaciones originales, registrar la acción autorizada y continuar al tareo de esa fecha o al periodo.

FIRST VIEWPORT: Cinco áreas sin íconos: Jornada (Hoy, Calendario), Planilla (Tareo, Reportes), Histórico, Incidencias y Configuración (Personal, Horarios, Terminales). Las áreas con varias vistas ofrecen una segunda fila con Carbon. Hoy reúne resúmenes y búsqueda sobre la tabla de personal, con movimientos a la derecha en escritorio y debajo en anchos menores. Incidencias presenta un registro a todo el ancho con una fila por persona y fecha y un único detalle expandido debajo de la selección.

FORM: La escala de reloj compartida parte de 06:00–18:00 y se amplía para horarios tardíos/nocturnos y la hora actual; las barras representan tramos reales. Hoy conserva escala y barra al pasar a tarjetas móviles. A 601–1100 px la cabecera de su tabla reduce rótulos sin alterar rango ni posiciones. Se retienen el quinto filtro de horas extras, periodo/grupo/modalidad/empresa/inactivos, paginación, todos los tipos de incidencia, evidencia original y estados de revisión/justificación. Registrar revisión, Justificar y el enlace al día de Tareo siguen permisos y fecha. Tareo conserva hoja J/H.S., totales, Excel, estado y siguiente acción; Personal conserva tabla y ficha lateral. Terminales mantiene su permiso de consulta. Traducción del demo aprobada, adaptada al trabajo real.

MOTION: Selección compartida por transformación (260 ms) al cambiar área con puntero; cambio inmediato con teclado. El detalle seleccionado con puntero usa una entrada breve (180 ms). La política vigente de animaciones siempre activas del dueño, comprobada en `frontend/src/styles/motionPolicy.test.ts`, gobierna esta superficie.

FINISH: Revisión independiente y documentación limitadas a Asistencia. `DESIGN.md` registra la implementación actual bajo Components → Asistencia; la pasada de veredicto declara `ship` para las tres correcciones materiales, todas resueltas. Ese veredicto cubre la lista de correcciones, sin constituir una nueva revisión de toda la superficie. No se regeneran el sistema global ni su frontmatter, no se crea sidecar global y no hay raster de producto que documentar.

## Implementación registrada

La implementación vigente concreta el orden **Jornada · Planilla · Histórico · Incidencias · Configuración**, sin padre Revisión. Hoy comparte resúmenes, filtros y tabla; el filtro de horas extras conserva su valor real en una franja horizontal que puede envolver el contenido. El reloj común permanece en las tarjetas móviles. Incidencias muestra jornadas fechadas con un detalle en línea, marcaciones originales, horario, cifras calculadas/tareo y acciones autorizadas. Tareo, Histórico, Personal, Calendario, Reportes, Horarios y Terminales siguen disponibles con su función real.

La revisión inicial pidió tres correcciones: rótulos del reloj a 870 px, dirección de la franja de horas extras y documentación obsoleta. La pasada de veredicto del mismo reviewer, guardada en `.impeccable/review/attendance-implementation/finish-review.md`, confirma **3/3 resueltas, 0 parciales y 0 sin resolver**, con `disposition: ship`. Reabrió y validó las catorce capturas actualizadas; no vio regresiones de esta tanda de correcciones. El veredicto cubre solo esas tres correcciones y no es una nueva aprobación de toda la superficie. El veredicto de la plantilla anterior no acredita esta implementación.

## Verificación y evidencia

- Evidencia recibida del constructor y registrada en `.impeccable/review/attendance-implementation/contract.md`: **96 pruebas aprobadas** en 15 archivos de asistencia y política de movimiento; build TypeScript/Vite final aprobado. Las escrituras, fechas y permisos se comprueban con interceptores de solicitudes. Esta pasada documental no volvió a ejecutar pruebas ni build.
- El entorno de QA `frontend/src/attendance-local-preview.tsx` usa datos ficticios identificados y bloquea todas las mutaciones. Las capturas no acreditan escrituras en producción. No se tocó la base de datos del backend.
- La evidencia visual de esta implementación vive en `.impeccable/review/attendance-implementation/`: escritorio de 1400 px, móvil de 390 px, teléfono de 330 px, tablet de 760 px y ancho real de 870 px, en claro/oscuro. La pasada de veredicto reabrió y validó las doce capturas principales y las dos suplementarias actualizadas, con el encuadre de página completa o viewport/detalle que corresponde a cada una y sin regiones negras. Esta pasada documental inspeccionó código y textos, no imágenes nuevas.
- Solo el escritorio tiene evidencia de página completa. En anchos menores, la captura de página completa del navegador integrado produjo regiones inferiores negras que se descartaron; se conservan capturas de viewport y detalles/acciones tras desplazarse. No se declara una revisión de página completa en móvil.
- El navegador cambió el valor nativo de un campo de fecha sin activar la actualización del informe. Ese recorrido de navegador queda sin verificar; el manejador/API y las pruebas de solicitudes permanecen como evidencia disponible. No se declara inspección visual del Excel descargado.
- Se hizo una sola pasada del detector. Su hallazgo sobre animar ancho/alto de la selección se corrigió dejando únicamente transformación; esta pasada documental no volvió a ejecutar el detector. La auditoría de dependencias recibida informa el aviso moderado existente de uuid/ExcelJS (dos paquetes), con dependencias sin cambios.
- Cambios de esta pasada: solo el apartado Asistencia de `DESIGN.md` y este brief. No se modificaron código de aplicación, datos, detector, frontmatter global, otras superficies ni activos raster; no se creó un sidecar global.
