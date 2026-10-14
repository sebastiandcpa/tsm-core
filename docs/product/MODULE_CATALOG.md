# Catálogo vigente de módulos de TSM Core

Estado CURRENT en código · Revisión documental del 7 de octubre de 2026

El catálogo tiene 14 entradas de módulo, incluyendo Producción por OT como detalle especializado. La navegación principal ofrece 13 entradas; login, perfil, ayuda, avisos y contenido de OT son capacidades transversales. La existencia de un permiso no equivale a una función implementada. La disponibilidad en el entorno requiere esquema, configuración y acceso efectivo.

Para presentación y capacitación utiliza el [paquete de lanzamiento](../launch/README.md). Las revisiones técnicas anteriores se conservan como [antecedente](../history/before-2026-10-07/product/MODULE_CATALOG.md).

## Dashboard

Situación actual, avance, períodos y OT con filtros, alertas y gráficos operativos.

- Ruta: `/dashboard`.
- Permiso de entrada: `dashboard.view`.
- Perfiles base: Administrador del sistema, Producción Oficina, Planeamiento, Almacén, Logística, Calidad, Comercial, Gerencia, Administración.
- Límites y controles: Horas y costos dependen del permiso específico y de datos disponibles.
- Evidencia: [frontend/src/features/dashboard/DashboardPage.tsx](../../frontend/src/features/dashboard/DashboardPage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_dashboard_analytics.py](../../backend/tests/test_dashboard_analytics.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Órdenes de trabajo

Consulta, creación y edición; PDF de origen revisado; alcance, evidencia, horas e historial dentro de la OT.

- Ruta: `/orders`.
- Permiso de entrada: `ot.view`.
- Perfiles base: Administrador del sistema, Producción Oficina, Producción Planta, Planeamiento, Almacén, Logística, Calidad, Comercial, Gerencia, Administración.
- Límites y controles: Cada pestaña y acción tiene su autorización. Crear y editar requieren permisos distintos de consultar.
- Evidencia: [frontend/src/features/orders/OrderWorkspacePage.tsx](../../frontend/src/features/orders/OrderWorkspacePage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_api_v1_orders_mutations.py](../../backend/tests/test_api_v1_orders_mutations.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Producción

Consulta global de OT y procesos con avance y condiciones de atención.

- Ruta: `/production`.
- Permiso de entrada: `production.tracking.view`.
- Perfiles base: Administrador del sistema, Producción Oficina.
- Límites y controles: El acceso global y el detalle de producción por OT se controlan por separado.
- Evidencia: [frontend/src/features/production/ProductionPage.tsx](../../frontend/src/features/production/ProductionPage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_api_v1_production_tracking.py](../../backend/tests/test_api_v1_production_tracking.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Producción por OT

PL, matriz componente/proceso, rutas, asignaciones, sesiones, avance, fechas e incidencias.

- Ruta: `/production/orders/:orderId`.
- Permiso de entrada: `production.order.view`.
- Perfiles base: Administrador del sistema, Producción Oficina.
- Límites y controles: Las acciones exigen permisos de edición, ruta, asignación o incidencia. La escritura respeta historial, versión y cierre.
- Evidencia: [frontend/src/features/orders/OrderDomainPage.tsx](../../frontend/src/features/orders/OrderDomainPage.tsx), [backend/controllers/production_execution_controller.py](../../backend/controllers/production_execution_controller.py), [backend/tests/test_execution_api.py](../../backend/tests/test_execution_api.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Planeamiento

Plan general, prioridad, compromiso, reprogramación con motivo y fechas y kg por proceso; consulta de carga.

- Ruta: `/planning`.
- Permiso de entrada: `planning.view`.
- Perfiles base: Administrador del sistema, Planeamiento.
- Límites y controles: Requiere el esquema de planificación. Guardar plan general y programación son acciones separadas.
- Evidencia: [frontend/src/features/planning/PlanningPage.tsx](../../frontend/src/features/planning/PlanningPage.tsx), [backend/controllers/planning_controller.py](../../backend/controllers/planning_controller.py), [backend/tests/test_planning_module.py](../../backend/tests/test_planning_module.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Personal de producción

Altas, edición, estado activo, puestos, historial y eliminación condicionada a referencias.

- Ruta: `/production-personnel`.
- Permiso de entrada: `users.manage`.
- Perfiles base: Administrador del sistema.
- Límites y controles: Jornal y horas base exigen production.personnel.rate.manage. Las referencias históricas se conservan.
- Evidencia: [frontend/src/features/production-personnel/ProductionPersonnelPage.tsx](../../frontend/src/features/production-personnel/ProductionPersonnelPage.tsx), [backend/controllers/produccion_controller.py](../../backend/controllers/produccion_controller.py), [backend/tests/test_personnel_directory_safety.py](../../backend/tests/test_personnel_directory_safety.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Control de asistencia

Jornada, Planilla, Histórico, Incidencias y Configuración; marcaciones, calendario, ajustes, revisión de períodos y exportaciones.

- Ruta: `/attendance`.
- Permiso de entrada: `attendance.view`.
- Perfiles base: Administrador del sistema, Gerencia, Administración, Recursos Humanos.
- Límites y controles: Padrón y turnos, justificaciones, aprobación y terminales tienen permisos separados. Integración Hikvision configurada para recibir eventos.
- Evidencia: [frontend/src/features/attendance/AttendancePage.tsx](../../frontend/src/features/attendance/AttendancePage.tsx), [backend/controllers/attendance_controller.py](../../backend/controllers/attendance_controller.py), [backend/tests/test_attendance_timesheet.py](../../backend/tests/test_attendance_timesheet.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Tareo de producción

Registro diario de horas por persona y OT/proceso o centro de costo, carga por lotes, tramos, estructuras opcionales y correcciones.

- Ruta: `/labor`.
- Permiso de entrada: `production.labor.view`.
- Perfiles base: Administrador del sistema, Producción Planta, Planeamiento, Gerencia.
- Límites y controles: Consultar, gestionar, revisar diferencias y ver costos son permisos distintos. Un vínculo con varias estructuras no multiplica horas.
- Evidencia: [frontend/src/features/labor/LaborPage.tsx](../../frontend/src/features/labor/LaborPage.tsx), [backend/controllers/production_labor_controller.py](../../backend/controllers/production_labor_controller.py), [backend/tests/test_production_labor_intervals.py](../../backend/tests/test_production_labor_intervals.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Fotografías de planta

Archivo diario, carga, sincronización explícita de Drive, selección múltiple, imagen completa, personas y captura, cruce de tareo y destino de material.

- Ruta: `/labor/photos`.
- Permiso de entrada: `production.labor.view` + `photos.view`.
- Perfiles base: Administrador del sistema, Planeamiento, Gerencia.
- Límites y controles: Además de consultar tareo requiere photos.view. Identificar, corregir y enviar requieren gestionar tareo. Enviar mueve el original a la OT.
- Evidencia: [frontend/src/features/labor/PhotoInboxPage.tsx](../../frontend/src/features/labor/PhotoInboxPage.tsx), [backend/controllers/photo_inbox_controller.py](../../backend/controllers/photo_inbox_controller.py), [backend/tests/test_photo_movement.py](../../backend/tests/test_photo_movement.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Comparación de horas

Marcador frente a horas de producción por persona y día, diferencias y personas sin vínculo.

- Ruta: `/hours-comparison`.
- Permiso de entrada: `attendance.labor.compare`.
- Perfiles base: Administrador del sistema.
- Límites y controles: No corrige automáticamente fuentes. Vincular padrones requiere también attendance.manage.
- Evidencia: [frontend/src/features/hours-comparison/HoursComparisonPage.tsx](../../frontend/src/features/hours-comparison/HoursComparisonPage.tsx), [backend/controllers/attendance_controller.py](../../backend/controllers/attendance_controller.py), [backend/tests/test_attendance_labor_comparison.py](../../backend/tests/test_attendance_labor_comparison.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Almacén

Consulta y filtros de abastecimiento por OT, componentes de suministro y actualización auditada de estado.

- Ruta: `/warehouse`.
- Permiso de entrada: `warehouse.view`.
- Perfiles base: Administrador del sistema, Almacén.
- Límites y controles: Alcance actual de estado de suministro. Inventario, Kardex y entregas parciales formalizadas continúan pendientes.
- Evidencia: [frontend/src/features/warehouse/WarehousePage.tsx](../../frontend/src/features/warehouse/WarehousePage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_work_order_integrity.py](../../backend/tests/test_work_order_integrity.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Requerimientos

Compras y servicios vinculados a OT; consulta, creación, edición, cambio de estado, eliminación autorizada y Excel.

- Ruta: `/requirements`.
- Permiso de entrada: `requirements.view`.
- Perfiles base: Administrador del sistema, Producción Oficina, Logística.
- Límites y controles: Cada acción tiene su propio permiso. Logística edita y actualiza requerimientos existentes; crear y eliminar están separados.
- Evidencia: [frontend/src/features/requirements/RequirementsPage.tsx](../../frontend/src/features/requirements/RequirementsPage.tsx), [backend/controllers/requirements_controller.py](../../backend/controllers/requirements_controller.py), [backend/tests/test_requirements.py](../../backend/tests/test_requirements.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Reportes

Catálogo de OT y acceso al estudio del reporte fotográfico para preparar su impresión o exportación.

- Ruta: `/reports`.
- Permiso de entrada: `reports.view`.
- Perfiles base: Administrador del sistema, Comercial.
- Límites y controles: Reporte fotográfico disponible. Seis tipos adicionales aparecen como próximos; exportaciones de asistencia y requerimientos están en sus módulos.
- Evidencia: [frontend/src/features/reports/ReportsPage.tsx](../../frontend/src/features/reports/ReportsPage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_photo_report_templates.py](../../backend/tests/test_photo_report_templates.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Administración

Gestión de usuarios, roles asignados y acceso a módulos, actividad de cuentas, restablecimiento de contraseña y buzón de soporte.

- Ruta: `/settings`.
- Permiso de entrada: `users.manage`.
- Perfiles base: Administrador del sistema.
- Límites y controles: Administración técnica corresponde al perfil Administrador del sistema. Atender soporte requiere support.manage.
- Evidencia: [frontend/src/features/users/SettingsPage.tsx](../../frontend/src/features/users/SettingsPage.tsx), [backend/controllers/api_v1_controller.py](../../backend/controllers/api_v1_controller.py), [backend/tests/test_support_center.py](../../backend/tests/test_support_center.py). La referencia de pruebas acredita cobertura existente; su ejecución no forma parte de esta revisión documental.

## Capacidades transversales

Alcance de OT, preparación de Packing Lists, consulta y publicación de evidencia, mensajes, incidencias, historial, cierre de fabricación, reporte fotográfico dentro de OT, perfil, restablecimiento de contraseña, notificaciones y recorrido de bienvenida se explican en la [presentación general](../launch/PRESENTACION_GENERAL.md). Cada una conserva sus permisos y dependencias; ver la [matriz](../launch/MATRIZ_ACCESOS.md).
