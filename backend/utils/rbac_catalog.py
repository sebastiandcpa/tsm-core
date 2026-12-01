"""Catálogo canónico de roles y permisos del MES V2."""

PERMISSION_SEED = (
    # Dashboard tenía la misma llave que el catálogo de OTs. La matriz de
    # acceso pide que Producción Planta vea las órdenes SIN ver el Dashboard,
    # así que deja de ser el mismo permiso.
    ('dashboard.view', 'Consultar el dashboard'),
    ('dashboard.labor.view', 'Consultar horas hombre en el dashboard'),
    ('ot.view', 'Consultar órdenes de trabajo'),
    ('ot.create', 'Crear órdenes de trabajo'),
    ('ot.edit', 'Editar órdenes de trabajo'),
    ('ot.archive', 'Archivar órdenes de trabajo'),
    ('ot.close', 'Cerrar OT manualmente'),
    # Contexto operativo corto que se lee desde el listado. No es editar la OT:
    # quien puede escribirlo no tiene por qué poder cambiar cliente o fechas.
    ('ot.note.edit', 'Editar la nota operativa de una OT'),
    # El alcance operativo: qué estructuras se fabrican y a qué site van.
    # Confirmar una cantidad frente al documento es una decisión aparte de
    # preparar las estructuras, así que tiene su propia llave.
    ('ot.scope.edit', 'Preparar el alcance operativo: estructuras y sites'),
    ('ot.scope.confirm', 'Confirmar el alcance operativo y registrar aclaraciones'),
    ('production.complete', 'Marcar producción como terminada'),
    ('ot.dispatch', 'Registrar y corregir el día real de despacho'),
    ('production.view', 'Consultar producción'),
    # Seguimiento (la cola de planta) y el espacio de trabajo por OT compartían
    # `production.view`. Siete roles ven el seguimiento pero no deben entrar al
    # detalle editable de una OT, así que el detalle tiene su propia llave.
    ('production.order.view', 'Abrir la producción de una OT'),
    ('production.tracking.view', 'Acceder al módulo Seguimiento / Producción'),
    ('production.summary.view', 'Consultar resumen de producción'),
    ('production.edit', 'Registrar avances de producción'),
    # La planta llena el avance diario desde el celular (mover piezas entre
    # estados, guardar borrador y guardar el avance del día). Gestionar lotes,
    # importar el Excel, rutas, personal o quitar códigos sigue en production.edit.
    ('production.progress.record', 'Registrar el avance diario de producción'),
    ('production.lot.correct', 'Corregir lotes: archivar, eliminar códigos y restar piezas'),
    ('production.process.edit', 'Configurar procesos y rutas'),
    ('production.personnel.assign', 'Asignar personal de producción'),
    ('production.labor.view', 'Consultar tareo de producción'),
    ('production.labor.manage', 'Registrar y corregir tareo de producción'),
    ('production.labor_cost.view', 'Consultar costos de mano de obra'),
    # Comparar lo que producción registró contra lo que el tareo declara. Es
    # una revisión de gestión, no una herramienta de planta: quien llena las
    # horas no tiene por qué verse auditado mientras las llena.
    ('production.labor.audit', 'Revisar diferencias entre producción y tareo'),
    ('production.personnel.rate.manage',
     'Configurar jornal y horas base del personal'),
    ('production.incident.create', 'Registrar incidencias de producción'),
    ('production.progress.view', 'Consultar avance operativo de producción'),
    ('messages.view', 'Consultar mensajes de órdenes de trabajo'),
    ('messages.write', 'Registrar mensajes de órdenes de trabajo'),
    ('planning.view', 'Consultar planeamiento'),
    ('planning.edit', 'Editar planeamiento'),
    ('planning.schedule.edit', 'Editar programación'),
    ('warehouse.view', 'Consultar almacén'),
    ('warehouse.movements.create', 'Registrar movimientos de almacén'),
    ('warehouse.kardex.view', 'Consultar Kardex'),
    ('warehouse.adjust', 'Ajustar existencias de almacén'),
    ('logistics.view', 'Consultar logística'),
    ('logistics.dispatch.create', 'Crear despachos'),
    ('logistics.dispatch.edit', 'Editar despachos'),
    ('quality.view', 'Consultar calidad'),
    ('quality.inspect', 'Registrar inspecciones'),
    ('quality.release', 'Liberar elementos'),
    ('quality.documents.upload', 'Subir documentos de calidad'),
    ('documents.view', 'Consultar documentos'),
    ('documents.upload', 'Subir documentos'),
    ('documents.publish', 'Publicar documentos'),
    ('photos.view', 'Consultar fotografías'),
    ('photos.upload', 'Subir fotografías'),
    ('photos.publish', 'Publicar fotografías'),
    ('reports.view', 'Consultar reportes'),
    ('reports.generate', 'Generar reportes'),
    ('reports.export', 'Exportar reportes'),
    ('client_portal.create', 'Crear enlaces de portal cliente'),
    ('client_portal.publish', 'Publicar en portal cliente'),
    ('client_portal.revoke', 'Revocar enlaces de portal cliente'),
    ('requirements.view', 'Consultar requerimientos'),
    ('requirements.create', 'Crear requerimientos'),
    ('requirements.edit', 'Editar requerimientos'),
    ('requirements.status', 'Actualizar estado de requerimientos'),
    ('requirements.export', 'Exportar requerimientos a Excel'),
    ('requirements.delete', 'Eliminar requerimientos'),
    # Control de asistencia: módulo independiente del MES (ingresos y salidas
    # del personal). No se cuelga de `users.manage` para poder concederlo a
    # RR. HH. sin entregar la administración de usuarios.
    ('attendance.view', 'Consultar control de asistencia'),
    # Padrón, turnos y feriados: quien empareja a una persona con su
    # employeeNo del equipo, le asigna jornada y marca los días no laborables.
    # Es configuración del módulo, no lectura del tablero, y por eso va
    # aparte de `attendance.view`.
    ('attendance.manage', 'Administrar padrón, turnos y feriados de asistencia'),
    # Justificar una jornada —obra, permiso, vacaciones— es el trabajo diario de
    # RR. HH., no configuración del módulo: estrena su propia llave para poder
    # dársela sin entregar el padrón ni los terminales.
    ('attendance.justify', 'Justificar jornadas de asistencia'),
    ('attendance.approve', 'Aprobar y cerrar periodos de asistencia'),
    # Marcador frente a tareo por OT del obrero de producción. Sólo lee los
    # dos módulos; por ahora es exclusivo del administrador del sistema.
    ('attendance.labor.compare', 'Comparar marcador con tareo de producción'),
    # El terminal es la única pieza del módulo que no es trabajo de oficina:
    # dar de alta un equipo o rotar el token del agente deja marcaciones sin
    # entregar si sale mal. Se separa de `attendance.manage` para que RR. HH.
    # administre padrón, turnos y feriados sin poder tocar los equipos.
    ('attendance.devices.manage', 'Administrar terminales de asistencia'),
    ('users.manage', 'Gestionar usuarios'),
    ('roles.manage', 'Gestionar roles'),
    ('permissions.manage', 'Gestionar permisos'),
    ('settings.manage', 'Gestionar configuración técnica'),
    ('audit.view', 'Consultar auditoría'),
    # Buzón de soporte: cualquier sesión puede reportar; atender y responder
    # es sólo del administrador del sistema (revisión 20260926_0071).
    ('support.manage', 'Atender reportes de soporte y sugerencias'),
)

# Módulos visibles del sistema, en el orden y los grupos del menú superior.
# Esta tupla es la definición única de "qué permiso hace visible cada módulo".
#
# Fuente: hoja "Matriz de acceso" de TSM_CORE_Permisos_Detallados_Completados,
# que el proyecto declara fuente de verdad para VER cada módulo.
MODULE_CATALOG = (
    # (clave, etiqueta, permiso que da visibilidad, grupo)
    ('dashboard', 'Dashboard', 'dashboard.view', 'operaciones'),
    ('orders', 'Órdenes de trabajo', 'ot.view', 'operaciones'),
    ('production', 'Seguimiento / Producción', 'production.tracking.view', 'operaciones'),
    ('production_order', 'Producción por OT', 'production.order.view', 'operaciones'),
    ('planning', 'Planeamiento', 'planning.view', 'operaciones'),
    ('production_personnel', 'Personal de producción', 'users.manage', 'personal'),
    ('attendance', 'Control de asistencia', 'attendance.view', 'personal'),
    # Tareo: horas por OT y proceso. Lo ve quien puede consultarlas; el
    # costo de esas horas vive aparte, en production.labor_cost.view.
    ('labor', 'Tareo de producción', 'production.labor.view', 'personal'),
    # Entrada propia; conserva el acceso ya exigido por la bandeja diaria.
    ('plant_photos', 'Fotografías de planta', 'production.labor.view', 'personal'),
    ('hours_comparison', 'Comparación de horas', 'attendance.labor.compare', 'personal'),
    ('warehouse', 'Almacén', 'warehouse.view', 'materiales'),
    ('requirements', 'Requerimientos', 'requirements.view', 'materiales'),
    ('reports', 'Reportes', 'reports.view', 'gestion'),
    ('settings', 'Administración', 'users.manage', 'gestion'),
)

# "Recursos" reunía personal, asistencia, tareo, almacén y requerimientos en
# la misma gaveta, y esas cinco pantallas no se parecen: tres hablan de gente y
# dos de material. Se separan por el área que las usa.
# Plant photographs require both the labor directory and photograph access.
# This uses existing grants; Producción Planta retains only its tareo access.
MODULE_REQUIRED_PERMISSIONS = {'plant_photos': ('photos.view',)}

MODULE_GROUPS = (
    ('operaciones', 'Operaciones'),
    ('personal', 'Personal'),
    ('materiales', 'Materiales'),
    ('gestion', 'Gestión'),
)


# Ver el seguimiento de planta: la cola, el avance, la mensajería y el material
# publicado. La matriz lo trata como un único VER del módulo.
_SEGUIMIENTO_VER = (
    'production.view', 'production.summary.view', 'production.progress.view',
    'messages.view', 'documents.view', 'photos.view',
)

# Casi todos los roles de consulta llevan la misma observación en el Excel:
# "pueden ver todo y escribir mensajes". Escribir en la bitácora de la OT no es
# editar producción, así que acompaña al VER y no a las acciones de edición.
_SEGUIMIENTO_CONSULTA = _SEGUIMIENTO_VER + ('messages.write',)


ROLE_SEED = (
    # "Acceso a todo": los nueve módulos con las siete acciones en SÍ.
    #
    # El costo de mano de obra entra aquí junto con el tareo: quien administra
    # el sistema es quien registra las horas en planta y quien responde por lo
    # que cuestan, y no podía ver el resultado de lo que él mismo carga.
    ('administrador_sistema', 'Administrador del sistema', (
        'dashboard.view', 'dashboard.labor.view',
        'ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive', 'ot.note.edit',
        'ot.scope.edit', 'ot.scope.confirm',
        'production.view', 'production.summary.view', 'production.progress.view',
        'production.edit', 'production.progress.record',
        'production.complete', 'production.incident.create',
        'ot.dispatch',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
        'production.order.view', 'production.tracking.view', 'production.process.edit',
        'production.personnel.assign', 'production.lot.correct',
        'production.labor.view', 'production.labor.manage',
        'production.labor_cost.view', 'production.labor.audit',
        'production.personnel.rate.manage',
        'planning.view', 'planning.edit', 'planning.schedule.edit',
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
        'reports.view', 'reports.generate', 'reports.export',
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export', 'requirements.delete',
        'attendance.view', 'attendance.manage', 'attendance.justify',
        'attendance.approve',
        'attendance.devices.manage', 'attendance.labor.compare',
        'users.manage', 'roles.manage', 'permissions.manage',
        'settings.manage', 'audit.view',
        'support.manage',
    )),

    # "Puede hacer casi todo dado que él llenaría la información": órdenes,
    # seguimiento, producción por OT y requerimientos. Sin Personal de
    # Producción, sin Almacén y sin Administración; puede generar informes.
    ('produccion_oficina', 'Producción Oficina', (
        'dashboard.view', 'dashboard.labor.view',
        'ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive', 'ot.note.edit',
        'ot.scope.edit', 'ot.scope.confirm',
        'production.view', 'production.summary.view', 'production.progress.view',
        'production.edit', 'production.progress.record',
        'production.complete', 'production.incident.create',
        'ot.dispatch',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
        'production.order.view', 'production.tracking.view', 'production.process.edit',
        'production.personnel.assign',
        'reports.view', 'reports.generate', 'reports.export',
        # Sin tareo: las horas del personal se coordinan sólo entre Gerencia y
        # el coordinador de planta, y Producción Oficina no participa de eso.
        # Crear, editar, cambiar estado y exportar; eliminar queda en NO.
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export',
    )),

    # "Solo pueden ver las órdenes de trabajo para información, no más."
    # Es el único rol al que la matriz cierra Dashboard y Seguimiento.
    #
    # El tareo diario es la excepción acordada: el coordinador de planta es
    # quien sabe qué hizo cada trabajador, así que registra y consulta horas.
    # El costo de esas horas sigue fuera: `production.labor_cost.view` no le
    # pertenece, y sin él no ve jornales ni soles en ninguna respuesta.
    #
    # Desde 2026-11-30 la planta también llena el avance de producción de cada
    # OT desde su celular: abre la producción de la OT y registra el avance
    # diario, sin gestionar lotes, rutas, personal ni borrar códigos. También lee
    # y escribe la mensajería de la OT para reportar lo que pase en planta.
    # La planta sólo trabaja en Producción (revisión 20261201_0105): ve la
    # lista, abre la producción de cada OT, llena las celdas y escribe
    # mensajes. No ve Órdenes ni el tareo, y no crea packing list ni lotes.
    ('produccion_planta', 'Producción Planta', (
        'production.view', 'production.tracking.view',
        'production.order.view', 'production.progress.record',
        'messages.view', 'messages.write',
    )),

    # Planeamiento consulta el tareo y su costo: es quien
    # cotiza y programa, y sin saber cuántas horas costó una OT parecida
    # estaría presupuestando a ciegas. Consultan y revisan diferencias; las
    # horas las carga la planta.
    ('planeamiento', 'Planeamiento', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        # Planeamiento no es un módulo de la matriz: sus permisos propios se
        # conservan tal como estaban.
        'planning.view', 'planning.edit', 'planning.schedule.edit',
        'production.labor.view', 'production.labor_cost.view',
        'production.labor.audit',
    )),

    # El módulo Almacén "todavía no está operativo" y sus acciones figuran como
    # N/A, no como NO: sus permisos de operación se conservan sin tocar.
    ('almacen', 'Almacén', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
    )),

    # Requerimientos: ver, editar, cambiar estado y exportar. Ni crear ni
    # eliminar — "es para que miren los requerimientos de producción y cambien
    # el estado si se compró".
    ('logistica', 'Logística', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'requirements.view', 'requirements.edit',
        'requirements.status', 'requirements.export',
        'documents.upload',
        'logistics.view', 'logistics.dispatch.create', 'logistics.dispatch.edit',
    )),

    ('calidad', 'Calidad', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'documents.upload', 'photos.upload',
        'quality.view', 'quality.inspect', 'quality.release',
        'quality.documents.upload',
    )),

    # Comercial consulta los informes existentes; no genera ni consulta HH/costos.
    ('comercial', 'Comercial', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'reports.view', 'reports.export',
    )),

    # Mismo alcance de Comercial, con consulta de HH/costos en Dashboard y OT.
    # No abre el tareo global ni permite corregir horas o mantener jornales.
    ('costos_presupuestos', 'Costos y presupuestos', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'reports.view', 'reports.export',
        'production.labor_cost.view',
    )),

    # Control de asistencia lo ven Gerencia, Administración y RR. HH. además
    # del administrador del sistema. RR. HH. prepara el tareo; Administración
    # puede aprobarlo sin editar las horas de cada jornada.
    ('gerencia', 'Gerencia', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'production.labor.view', 'production.labor_cost.view',
        'production.labor.audit',
        'attendance.view',
    )),

    # Administración revisa y aprueba el periodo que preparó RR. HH., sin
    # permiso para corregir las horas de una persona.
    ('administracion', 'Administración', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'dashboard.labor.view', 'ot.view',
        'attendance.view', 'attendance.approve',
    )),

    # Recursos Humanos existe para una sola pantalla: control de asistencia.
    # Dentro de ella hace el trabajo completo —padrón, turnos, feriados y
    # justificación de jornadas— y fuera de ella no ve nada, ni el dashboard
    # ni las órdenes de trabajo: la operación del taller no es asunto suyo.
    # Los terminales quedan fuera (`attendance.devices.manage`): un token mal
    # rotado deja de entregar marcaciones y eso es soporte, no personal.
    ('recursos_humanos', 'Recursos Humanos', (
        'attendance.view', 'attendance.manage', 'attendance.justify',
    )),
)



# Permisos que la matriz del Excel gobierna, agrupados por el módulo al que
# pertenecen. Es el alcance exacto que la sincronización puede conceder o
# retirar: lo que no está aquí (planeamiento, logística, calidad, portal de
# cliente, costos de mano de obra) pertenece a dominios que el Excel no
# describe y se deja intacto.
MODULE_PERMISSIONS = {
    'dashboard': ('dashboard.view',),
    'orders': (
        'ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive',
        'ot.note.edit', 'ot.scope.edit', 'ot.scope.confirm',
    ),
    'production': (
        'production.view', 'production.tracking.view',
        'production.summary.view', 'production.progress.view',
        'production.edit', 'production.complete', 'production.incident.create',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
    ),
    'production_order': (
        'production.order.view', 'production.process.edit',
        'production.personnel.assign', 'production.progress.record', 'production.lot.correct',
        'production.labor.view', 'production.labor.manage',
    ),
    'production_personnel': (
        'users.manage', 'production.personnel.rate.manage',
    ),
    'attendance': (
        'attendance.view', 'attendance.manage', 'attendance.justify',
        'attendance.approve',
        'attendance.devices.manage',
    ),
    'warehouse': (
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
    ),
    'reports': ('reports.view', 'reports.generate', 'reports.export'),
    'requirements': (
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export', 'requirements.delete',
    ),
    'settings': (
        'users.manage', 'roles.manage', 'permissions.manage',
        'settings.manage', 'audit.view',
    ),
}

MANAGED_PERMISSIONS = frozenset(
    key for keys in MODULE_PERMISSIONS.values() for key in keys
)


ROLE_KEYS = frozenset(role[0] for role in ROLE_SEED)
