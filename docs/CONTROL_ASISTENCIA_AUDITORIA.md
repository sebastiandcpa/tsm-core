# Control de asistencia — ampliación y operación

## Vistas y permisos

| Vista | Contenido | Acciones del administrador del sistema |
| --- | --- | --- |
| Hoy | Presencia y marcaciones del día, filtros de KPI | Consulta |
| Histórico | Rango de hasta 31 días, personal/grupo/estado, ingreso, salida, jornal y horas extras, páginas de 50 filas | Consulta |
| Reportes | Cálculo basado en reportetsm, vista previa y descargas Excel/CSV con jornal, extras y domingo/feriado | Configurar calendario de feriados |
| Personal | Activos e inactivos, documento, grupo, puesto, empresa/contrato del reporte, turnos nocturnos con vigencia y última marcación | Editar datos administrativos y turnos |
| Terminales | Una fila por equipo, modelo, ubicación, contacto, marcación y diagnóstico fechado | Solicitar sincronización de personal |
| Incidencias | Falta ingreso/salida, ingresos consecutivos y tardanza según el horario actual | Consulta de pendientes de revisión |

Gerencia y Administración tienen lectura. Las mutaciones requieren `attendance.manage` en el servidor y se ocultan a quienes no tienen ese permiso. La migración 0056 concede lectura a los roles canónicos; la 0057 añade cuatro campos de diagnóstico y sincronización al equipo.

## Lectura de jornadas

- Hora de planta (Perú); el servidor consulta el rango completo sin hacer una consulta por persona.
- Sin registro no se considera ausencia y no genera una incidencia automática.
- Una entrada aún abierta hoy se calcula hasta el momento de consulta. Una jornada pasada sin salida solo suma los tramos cerrados y queda provisional.
- Se conserva el histórico de personal inactivo. No se inventan días sin registro anteriores al alta del personal.
- Los cálculos usan el **grupo actual** y los horarios existentes: planta lunes–sábado 07:00–16:00, oficinas lunes–viernes 08:30–18:30, refrigerio 12:00–13:00, tolerancia 5 minutos. No hay todavía versiones históricas de horarios, vacaciones, permisos, feriados ni turnos nocturnos.
- No se aplican descuentos, sanciones ni aprobación de horas extras. Resolver incidencias con observaciones y auditoría requiere definir esas reglas del negocio.

## Reporte basado en la herramienta anterior

Fuente revisada: [reportetsm](https://github.com/sebastianxx230/reportetsm). La pestaña **Reportes** aplica sus reglas a las marcaciones guardadas por TSM Core, sin modificar los eventos. Excel incluye RESUMEN, TAREO GLOBAL, MARCACIONES, ANOMALIAS y REGLAS; CSV incluye el resumen. Hasta 31 días por descarga.

- Turno diurno general: lunes a sábado 07:00–16:00, jornal de 8 h y refrigerio 12:00–13:00. Es el horario del reporte anterior para todos los grupos, distinto al cálculo de la vista diaria para oficinas. Los turnos 19:00–04:00 y 18:00–03:00 se asignan por persona y fechas; la salida de madrugada pertenece a la fecha de ingreso.
- Marcaciones del mismo sentido dentro de tres minutos: se señalan y se excluyen del cálculo. Se conservan en la hoja MARCACIONES.
- Ingreso antes del inicio: no suma. Ingreso tardío: se ajusta al inicio de hora si pasaron 0–15 minutos, a media hora si pasaron 16–35, o a la hora siguiente si pasaron más de 35. Una tardanza superior a 15 minutos se señala para revisión.
- Se descuenta la intersección con el refrigerio solo cuando la última salida es más de 30 minutos después de su fin. Con 10 minutos o menos faltantes se reconoce el jornal completo; si no, se redondea hacia abajo a media hora y no se generan extras.
- Extras: 1–34 minutos no suman, 35–50 suman media hora, 51–59 suman una hora; máximo 6 h por jornada.
- Los domingos y feriados configurados se suman por separado. La migración 0058 registra únicamente el 2 y 3 de abril de 2026 que aparecen en la fuente; el administrador mantiene el calendario.
- Empresa y contrato quedan vacíos hasta que el administrador los configure por persona. No se importan correspondencias por similitud de nombres, porque podrían atribuir horas a otra persona. Tampoco se asignan por nombre los turnos nocturnos del archivo anterior.
- La hoja no convierte automáticamente días sin marca en ausencias. Se indican como pendientes de verificar. Los resultados son cálculos de reporte, sin aprobación de extras ni descuentos de nómina.

La migración 0058 agrega dos campos opcionales al personal y tablas nuevas para turnos y feriados. No modifica marcaciones históricas. Para usar Reportes en Neon o Azure hay que aplicar esa migración a cada base autorizada antes de desplegar el código que la requiere.

## Recuperación del agente

Se corrigió un cierre por `SystemExit` ante cualquier HTTP de error. Ahora los errores de servidor, red y credenciales mantienen vivo el proceso, con reintentos de hasta cinco minutos. Los modos `--once`, `--check` y `--sync-roster` devuelven un código de error si fallan. `--check` verifica también autenticación real contra Hikvision.

El agente mide el desfase del reloj, conserva el cursor tras una entrega fallida y lo guarda de forma atómica. El diagnóstico publica códigos controlados, sin contraseñas ni cuerpos HTTP. Validar el token por sí solo ya no hace aparecer un terminal como conectado.

La sincronización solicitada desde Terminales se ejecuta cuando el agente vuelve. Solo una respuesta que confirma la solicitud vigente la marca como completada. Se preservan documento, grupo, puesto y estado manuales de las personas existentes. Una solicitud pendiente necesita esta versión del agente.

### Configuración en Windows

1. En el equipo que alcanza al Hikvision, ejecutar `backend/scripts/configure_attendance_agent.py`. Solicita el token y la contraseña de forma oculta; guarda `.env.attendance`, excluido de Git.
2. Ejecutar `backend/scripts/start_attendance_agent.ps1`. Inicia el proceso independiente de la consola; los registros quedan junto al script como `attendance_agent.log` y `attendance_agent_error.log` (excluidos de Git).
3. `-InstallStartup` registra una tarea al entrar en Windows y la inicia enseguida. El supervisor reinicia el agente si termina; el propio agente reintenta mientras la red de planta no esté disponible. La laptop debe estar encendida para entregar marcaciones.
4. Verificar en Terminales un contacto reciente y diagnóstico de conexión. Si cambia una credencial, actualizar el archivo privado; el agente lo relee en cada intento.

No intercambiar el destino local y Azure: tienen bases independientes. No copiar ni reimportar marcaciones entre ellas sin verificar antes cuál es la fuente que se desea operar.

### Corrección de operación en tsmcore.com

Se confirmó que el dominio apunta al Container App de Azure. La configuración de esta laptop debe usar `TSM_API_BASE=https://tsmcore.com` y un token emitido para el terminal de esa base. La vinculación y recuperación de las marcaciones del 22 de septiembre fueron autorizadas expresamente por el usuario.

Se corrigió también el rango de consulta ISAPI: el cursor conserva hora de planta corregida, pero al consultar debe convertirse al reloj y la zona declarados por el terminal. Solo corregir los eventos de respuesta dejaba fuera marcaciones nuevas cuando el equipo declaraba UTC+8. Una prueba protege esta conversión inversa.

## Hallazgos y límites

- Fallo comprobado de código: error HTTP temporal cerraba el agente. No se dispone del log de la desconexión original para atribuirle ese incidente concreto.
- Al diagnosticar esta laptop, el proceso estaba detenido, el terminal respondía por HTTP y la base local estaba en 0055. La aplicación local usa Neon; Azure usa PostgreSQL de Azure.
- Pendientes de negocio: reglas de resolución, vacaciones/feriados, horarios con vigencia, aprobación de extras y exportaciones. Se mantienen fuera de los cálculos automáticos hasta definirlas.
