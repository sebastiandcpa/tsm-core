# Mapa vigente de capacidades de TSM Core

Edición del 7 de octubre de 2026

Actualización del propietario y backend, 14 de octubre: Calidad, Planeamiento
y Almacén son bases para futuro y no bloquean la operación actual. El backend
incorpora [día de despacho manual](../api/ORDER_DISPATCH.md), con responsables,
auditoría y fabricación completa cuando hay PL; sin PL admite el dato histórico.
Esto no equivale a inventario, embarques parciales ni logística integral.

Implementado significa que existe una superficie y su soporte en el código revisado. La operación en una instalación depende de su esquema, configuración y acceso. Parcial identifica un alcance limitado; previsto conserva una función que todavía no puede presentarse como disponible.

| Capacidad | Estado | Alcance |
| --- | --- | --- |
| OT y documento de origen | Implementado | Crear, editar, consultar, extraer y revisar PDF; fechas documentales y operativas separadas. |
| Alcance de fabricación | Implementado | Sub-OT, tipos, estructuras, sites, confirmación y contexto histórico. |
| Preparación de Packing Lists | Implementado con límites | Lotes independientes, importación revisada y ajustes declarados; protección del historial. |
| Revisiones publicables integrales de PL | Parcial y objetivo | Hay registros de importación y estructuras V5; el reemplazo con historial se bloquea. Falta un flujo integral de supersesión segura. |
| Ruta manual por OT | Implementado | Configurar y activar secuencia con permisos y reglas de precedencia. |
| Versionado integral de rutas | Parcial y objetivo | El dominio V5 tiene versiones; no equivale a un editor completo de publicación y supersesión. |
| Ejecución y asignaciones | Implementado | Asignar, sesiones, cantidades, completar, ajustar con motivo, fechas y declaración retrospectiva. |
| Incidencias y trazabilidad | Implementado | Registro, revisión, resolución, eventos e historial; independencia de horas y avance. |
| Terminar fabricación y cerrar OT | Implementado con límites | Acciones separadas con validaciones actuales; falta el gobierno integral de calidad, materiales y despacho. |
| Planeamiento | Implementado | Plan, prioridades, compromiso, reprogramación, procesos y carga por período. |
| Tareo de producción | Implementado | Horas declaradas, carga diaria, tramos, estructuras y PL opcional; corrección e historial. |
| Costos y auditoría de tareo | Implementado con permisos | Costos de mano de obra y revisión producción/tareo para cuentas autorizadas. |
| Fotografías de planta | Implementado con integración | Drive, galería propia, identificación manual, captura, cruce, material y movimiento a OT. |
| Asistencia | Implementado con integración | Marcaciones, jornadas, turnos, incidencias, justificaciones, períodos y exportaciones. |
| Comparación marcador frente a tareo | Implementado con permisos | Consulta por persona/día; vínculo de padrones con permisos adicionales. |
| Suministro de almacén | Implementado con límites | Estado y auditoría por OT; no inventario integral ni Kardex operativo. |
| Requerimientos | Implementado | Compras/servicios por OT, estados, cambios, permisos por acción y Excel. |
| Evidencia documental por OT | Implementado con integración | Fotografías, planos y documentos publicados; archivos en Drive y referencias en TSM Core. |
| Reporte fotográfico | Implementado | Selección y organización de imágenes de OT para impresión o exportación. |
| Otros reportes del catálogo | Previsto | Seis tipos se anuncian como próximos. Las exportaciones de otros módulos ya tienen su propio alcance. |
| Usuarios perfil avisos y ayuda | Implementado | Roles, sesión, contraseñas, notificaciones, soporte y bienvenida por módulos habilitados. |
| Calidad formal | Previsto | Inspecciones, no conformidad y liberación; permisos reservados no son una pantalla activa. |
| Entregas inventario y despacho formal | Previsto | Requiere definición operativa y flujos adicionales al estado de suministro. |
| Completitud documental y portal cliente | Previsto | Ampliaciones a confirmar; no se afirman como capacidades disponibles. |
| Contabilidad facturación nómina y CRM integral | Fuera del núcleo MES | Gestión financiera, comercial y de personal especializada corresponde a sistemas externos. |

Referencias: [catálogo de módulos](MODULE_CATALOG.md), [trazabilidad](../TRACEABILITY_MATRIX.md), [presentación general](../launch/PRESENTACION_GENERAL.md), [hoja de ruta](TSM_CORE_PRODUCT_ROADMAP.md).
