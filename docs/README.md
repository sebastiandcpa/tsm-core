# Documentación de TSM Core

Edición de producto y capacitación actualizada al 7 de octubre de 2026

TSM Core reúne preparación, ejecución y seguimiento de fabricación alrededor de la OT. Este portal distingue documentación vigente para presentar y utilizar el producto, referencias técnicas y antecedentes con su fecha original. La revisión de esta edición se realizó sobre el código local; no acredita el estado desplegado ni el acceso nominal de usuarios.

## Para presentar y utilizar el MES

| Documento | Para qué sirve |
| --- | --- |
| [Paquete de lanzamiento](launch/README.md) | Elegir los documentos para toda la organización y cada persona. |
| [Presentación general](launch/PRESENTACION_GENERAL.md) | Conocer todas las capacidades del MES. |
| [Primeros pasos](launch/GUIA_COMUN.md) | Ingresar, navegar, consultar OT y utilizar avisos y ayuda. |
| [Guía por áreas](launch/GUIA_POR_AREAS.md) | Trabajar con los módulos y acciones de cada perfil. |
| [Fichas por perfil](launch/perfiles/README.md) | Entregar la información adecuada a una persona según sus roles. |
| [Matriz de acceso](launch/MATRIZ_ACCESOS.md) | Ver el acceso base de módulos y acciones sensibles. |
| [Demostración](launch/RECORRIDO_DEMO.md) | Presentar el producto en un recorrido breve. |
| [Verificación de la edición](launch/VERIFICACION_2026-10-07.md) | Revisar qué se contrastó y cómo mantenerlo. |

## Producto y alcance vigente

- [Descripción del producto](product/PRODUCT_OVERVIEW.md)
- [Catálogo de módulos](product/MODULE_CATALOG.md)
- [Áreas roles y permisos](product/ACTORS_AND_ROLES.md)
- [Mapa de capacidades](product/MES_CAPABILITY_MAP.md)
- [Estado actual y previsto](CURRENT_VS_INTENDED.md)
- [Hoja de ruta](product/TSM_CORE_PRODUCT_ROADMAP.md)
- [Trazabilidad documental](TRACEABILITY_MATRIX.md)
- [Brechas vigentes](architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)

## Referencias de negocio

Los siguientes documentos conservan su fecha y alcance originales. Utiliza las guías vigentes para conocer el estado de las funciones y consulta estas referencias para reglas, propuestas o decisiones que deban reconciliarse.

- [Fronteras del MES](product/MES_SCOPE.md)
- [Modelo operativo](TSM_CORE_OPERATING_MODEL.md)
- [Glosario de negocio](product/BUSINESS_GLOSSARY.md)
- [Reglas de negocio](product/BUSINESS_RULES.md)
- [Recorrido de fabricación del 1 de octubre](product/OT_FLUJO_IMPLEMENTADO_2026-10-01.md)
- [Decisiones históricas pendientes](product/PRODUCT_DECISIONS_TBD.md)
- [Decisiones V3](product/PRODUCT_OWNER_DECISIONS_V3.md)
- [Definición de indicadores y avance](product/KPI_AND_PROGRESS_DEFINITIONS.md)

## Arquitectura API y diagramas

Son referencias técnicas con fechas de revisión propias. Las páginas que describen una etapa anterior deben contrastarse con la [trazabilidad vigente](TRACEABILITY_MATRIX.md) antes de afirmar qué endpoints o pantallas están disponibles.

- [Arquitectura del sistema](architecture/SYSTEM_ARCHITECTURE.md)
- [Backend](architecture/BACKEND_ARCHITECTURE.md)
- [Frontend](architecture/FRONTEND_ARCHITECTURE.md)
- [Modelo de datos](architecture/DATA_MODEL.md)
- [Seguridad y permisos](architecture/SECURITY_AND_RBAC.md)
- [Fuentes de verdad](architecture/SOURCE_OF_TRUTH.md)
- [Integración documental](architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md)
- [Referencia de API](api/API_OVERVIEW.md)
- [Diagramas](diagrams/README.md)
- [Decisiones de arquitectura](adr/README.md)
- [Sistema de diseño](design/TSM_CORE_DESIGN_SYSTEM.md)

## Operación e instalación

Los procedimientos técnicos se utilizan según la versión y el entorno. Sus resultados históricos de validación mantienen la fecha original; esta edición documental no volvió a ejecutarlos.

- **[Despliegue real (vigente, 01/12/2026)](operations/CURRENT_DEPLOYMENT.md)**: qué corre hoy en Azure y cómo se publica.
- [Desarrollo local](operations/LOCAL_DEVELOPMENT.md)
- [Pruebas y protección de datos](operations/TESTING.md)
- [Imágenes despliegue y reversión](operations/IMAGE_RELEASES.md)
- [Migraciones](operations/DATABASE_MIGRATIONS.md)
- [Resolución de problemas](operations/TROUBLESHOOTING.md)
- [Operación](operations/RUNBOOK.md)
- [Configuración](operations/ENVIRONMENT_VARIABLES.md)
- [Respaldos y restauración](BACKUP_RESTORE.md)
- [Retención de datos](DATA_RETENTION.md)
- [Fotografías de planta](PHOTO_INBOX.md)
- [Tramos de tareo](PRODUCTION_LABOR_INTERVALS.md)
- [Integración Hikvision](ATTENDANCE_HIKVISION_INTEGRATION.md)
- [Validación local del 2 de octubre](VALIDACION_PRE_DESPLIEGUE_2026-10-02.md)
- [Auditoría histórica de preparación](operations/PRODUCTION_READINESS_CHECKLIST.md)

## Auditorías

| Auditoría | Estado |
| --- | --- |
| [Auditoría integral del 01/12/2026](auditoria-2026-12-01/00_RESUMEN_EJECUTIVO.md) | **Vigente.** Hallazgos en `AUDIT_FINDINGS.json`; estado de las correcciones en `14_PLAN_DE_OPTIMIZACION.md` |
| [Sostenibilidad 02/10/2026](AUDITORIA_SOSTENIBILIDAD_2026-10-02.md), [su progreso](AUDITORIA_SOSTENIBILIDAD_PROGRESO.md) | Histórica |
| [Control de asistencia](CONTROL_ASISTENCIA_AUDITORIA.md), [UX de asistencia 01/10/2026](CONTROL_ASISTENCIA_AUDITORIA_UX_2026-10-01.md) | Histórica |
| [Fotografías, tareo y producción](AUDITORIA_FOTOGRAFIAS_TAREO_PRODUCCION.md) | Histórica |
| [Viabilidad de IA](AUDITORIA_VIABILIDAD_IA_MES_TSM_CORE.md) | Histórica |
| [Soporte y recorrido](SOPORTE_Y_RECORRIDO_AUDITORIA.md), [Tipografía](TIPOGRAFIA_MODULOS_AUDITORIA.md), [Planeamiento](PLANNING_MODULE_AUDIT.md) | Históricas |

Una auditoría histórica conserva su fecha y sus hallazgos; si contradice a la vigente, manda la vigente.

## Antecedentes

La [documentación anterior a esta conciliación](history/before-2026-10-07/README.md) conserva sus hallazgos y fechas. Las propuestas V5, auditorías, reportes de implementación y diagramas anteriores permanecen en el repositorio para reconstruir decisiones. No se cambian sus fechas ni se convierten planes en funciones actuales.
