# Estado actual y previsto de TSM Core

Edición del 7 de octubre de 2026

Esta comparación sustituye la descripción de septiembre que trataba la SPA como una superficie principalmente de consulta. El código actual incluye creación de OT, ejecución, horas, planeamiento, requerimientos, asistencia y soporte. Los resultados de pruebas y despliegue de auditorías anteriores conservan su fecha; aquí se revisaron fuentes, sin ejecutar la aplicación ni conectarse a sus bases.

| Capacidad | Estado en código | Alcance y límite |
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

## Acceso por cuenta

Consulta la [matriz vigente](launch/MATRIZ_ACCESOS.md) y las [fichas por perfil](launch/perfiles/README.md). Tener permiso para un dominio previsto no hace que su pantalla exista. Una cuenta puede consultar información publicada dentro de OT sin entrar al módulo global de producción ni al detalle editable.

## Actualización

Si cambia una capacidad, actualiza este documento, el [catálogo](product/MODULE_CATALOG.md), el [mapa](product/MES_CAPABILITY_MAP.md), la [trazabilidad](TRACEABILITY_MATRIX.md) y las guías afectadas. Revisa la implementación completa antes de cambiar previsto o parcial por implementado. La [verificación](launch/VERIFICACION_2026-10-07.md) identifica la fuente y el alcance de esta edición.
