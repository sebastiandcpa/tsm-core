# Control de asistencia · commit de cierre 04/10/2026

STATUS: PASS local. Commit separado solicitado por el usuario; publicación conjunta después de CI exacta.

ROOT CAUSE: Ajustes de Hoy, Incidencias y Tareo pendientes de guardar. El usuario pidió expresamente incluir Control de asistencia y publicar en Docker/Azure.

FILES CHANGED: AttendancePage/Timesheet/Views y sus pruebas, PresenceTable, attendance-approved.css, nuevo usePreviousDayExits, DESIGN.md, contrato y evidencia de Asistencia.

WHAT CHANGED: Hoy ordena Personal, Ingreso, Salida, Jornada, Salida de ayer, Estado; nombre abre ficha sin avatar ni botón redundante. Ayer consulta el histórico existente paginado y diferencia ausencia/error/carga, con fecha de salida nocturna. Actualizar relee ambos recursos. Incidencias abre la ventana de evidencia compartida con Histórico y conserva fecha, revisión y permisos. Tareo amplía en ventana no modal reservando el shell global, vuelve con Escape, conserva edición anidada y agrega H. totales del periodo con los minutos existentes y total del conjunto visible. Filtros alineados y días de ancho fijo; cinco filas completas en Hoy.

TESTS EXECUTED / RESULTS: 100 pruebas de asistencia en 14 archivos y una prueba de motionPolicy pasan (101 total). TypeScript/build pasan. La revisión del endpoint confirma attendance.view para Hoy e Histórico. Se inspeccionó el código de consulta paginada, cancelación, estados de error, foco, columnas y totales. No se ejecutaron escrituras reales.

MANUAL/BROWSER QA: Nueva confirmación en datos sintéticos: 1280×800, columnas en el orden pedido, Tareo ampliado con cuatro totales, Escape reduce y devuelve foco a Ampliar. Incidencia de Ana Torres abre evidencia original; Escape cierra y devuelve foco a Revisar. Hoy en celular oscuro 390×844 conserva acceso a los seis datos sin desbordamiento. Capturas previas claras/oscuras y filtros en attendance-floating-2026-10-04 y attendance-today-order-2026-10-04 complementan esta revisión. La reserva del shell global se verifica en las pruebas de componentes; el demo no lo contiene.

RISKS: No cambia APIs, nómina, permisos ni Excel; agrega una consulta de solo lectura por jornada previa, paginada, cancelada al salir. No se verifican teléfonos físicos ni sesión privada de producción. Conserva advertencia existente de bundles grandes. Los totales usan las categorías vigentes del recurso.

GIT STATUS: Se incluyen rutas explícitas de Asistencia y toda su evidencia pendiente. El commit de Órdenes se mantiene separado; materiales de landing no se incluyen. Capturas ficticias locales, no activos publicados.

RECOMMENDED VERDICT: Apto para CI completa y publicación conjunta. La autorización de commit/push/Docker/Azure viene del usuario.

CI: El primer run conjunto (37210028131) pasó 754 pruebas y falló únicamente la nueva expectativa literal de hora de ayer: los instantes ficticios estaban fijados a -05:00 y el runner usa UTC. Se corrigió exclusivamente el fixture para generar ISO a partir de las horas locales esperadas, manteniendo paginación y salida nocturna. Las 15 pruebas de AttendancePage pasan también con TZ=UTC. Se ejecuta nueva CI completa del commit corregido; el run fallido no publica una imagen.
