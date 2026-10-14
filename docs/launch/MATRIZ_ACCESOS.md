# Matriz de acceso de TSM Core

Edición del 7 de octubre de 2026

La matriz muestra visibilidad de módulos en el catálogo base de roles. **Sí** significa que el perfil reúne el permiso principal y los permisos adicionales del módulo; **—** significa que ese rol por sí solo no lo habilita. La consulta no concede automáticamente permisos de modificación.

La cuenta puede reunir varios roles activos y su configuración en la base puede diferir del catálogo base. No se consultaron las asignaciones de usuarios reales. El módulo Producción del menú es distinto de consultar el avance publicado dentro de una OT.

## Operación

| Perfil | Dashboard | Órdenes de trabajo | Producción | Producción por OT | Planeamiento |
| --- | --- | --- | --- | --- | --- |
| Administrador del sistema | Sí | Sí | Sí | Sí | Sí |
| Producción Oficina | Sí | Sí | Sí | Sí | — |
| Producción Planta | — | Sí | — | — | — |
| Planeamiento | Sí | Sí | — | — | Sí |
| Almacén | Sí | Sí | — | — | — |
| Logística | Sí | Sí | — | — | — |
| Calidad | Sí | Sí | — | — | — |
| Comercial | Sí | Sí | — | — | — |
| Gerencia | Sí | Sí | — | — | — |
| Administración | Sí | Sí | — | — | — |
| Recursos Humanos | — | — | — | — | — |

## Personal

| Perfil | Personal de producción | Control de asistencia | Tareo de producción | Fotografías de planta | Comparación de horas |
| --- | --- | --- | --- | --- | --- |
| Administrador del sistema | Sí | Sí | Sí | Sí | Sí |
| Producción Oficina | — | — | — | — | — |
| Producción Planta | — | — | Sí | — | — |
| Planeamiento | — | — | Sí | Sí | — |
| Almacén | — | — | — | — | — |
| Logística | — | — | — | — | — |
| Calidad | — | — | — | — | — |
| Comercial | — | — | — | — | — |
| Gerencia | — | Sí | Sí | Sí | — |
| Administración | — | Sí | — | — | — |
| Recursos Humanos | — | Sí | — | — | — |

## Materiales

| Perfil | Almacén | Requerimientos |
| --- | --- | --- |
| Administrador del sistema | Sí | Sí |
| Producción Oficina | — | Sí |
| Producción Planta | — | — |
| Planeamiento | — | — |
| Almacén | Sí | — |
| Logística | — | Sí |
| Calidad | — | — |
| Comercial | — | — |
| Gerencia | — | — |
| Administración | — | — |
| Recursos Humanos | — | — |

## Gestión

| Perfil | Reportes | Administración |
| --- | --- | --- |
| Administrador del sistema | Sí | Sí |
| Producción Oficina | — | — |
| Producción Planta | — | — |
| Planeamiento | — | — |
| Almacén | — | — |
| Logística | — | — |
| Calidad | — | — |
| Comercial | Sí | — |
| Gerencia | — | — |
| Administración | — | — |
| Recursos Humanos | — | — |

## Acciones con acceso separado

| Acción | Permisos requeridos | Perfiles base |
| --- | --- | --- |
| Preparar y confirmar alcance | `ot.scope.edit` + `ot.scope.confirm` | Administrador del sistema, Producción Oficina |
| Registrar y corregir tareo | `production.labor.manage` | Administrador del sistema, Producción Planta |
| Consultar costos de mano de obra | `production.labor_cost.view` | Administrador del sistema, Planeamiento, Comercial, Gerencia |
| Revisar producción frente a tareo | `production.labor.audit` | Administrador del sistema, Planeamiento, Gerencia |
| Identificar y enviar fotos de planta | `production.labor.manage` + `photos.view` | Administrador del sistema |
| Configurar jornales y horas base | `production.personnel.rate.manage` | Administrador del sistema |
| Preparar padrón turnos y feriados | `attendance.manage` | Administrador del sistema, Recursos Humanos |
| Justificar y corregir jornadas | `attendance.justify` | Administrador del sistema, Recursos Humanos |
| Aprobar períodos de asistencia | `attendance.approve` | Administrador del sistema, Administración |
| Administrar terminales | `attendance.devices.manage` | Administrador del sistema |
| Vincular padrones de asistencia y producción | `attendance.labor.compare` + `attendance.manage` | Administrador del sistema |
| Generar reporte fotográfico | `reports.generate` | Administrador del sistema, Comercial |
| Atender soporte | `support.manage` | Administrador del sistema |

## Distinciones importantes

- Comercial conserva consulta de horas y costos dentro de la OT mediante `production.labor_cost.view`; no recibe acceso al tareo global.
- Producción Planta registra tareo sin acceso base a costos ni a Fotos de planta.
- Gerencia y Planeamiento consultan Fotografías de planta, pero no identifican ni envían sin `production.labor.manage`.
- Publicar documentos y fotografías desde el seguimiento de OT exige `production.edit` en sus rutas actuales. La presencia de permisos `documents.upload` o `photos.upload` por sí sola no habilita esa interfaz.
- Administración aprueba asistencia; Administrador del sistema administra usuarios y configuración. Son roles diferentes.
- Calidad, despacho, Kardex y portal de cliente incluyen permisos reservados; no se presentan como superficies operativas disponibles.

## Fuentes

- [backend/utils/rbac_catalog.py](../../backend/utils/rbac_catalog.py)
- [backend/models/usuario.py](../../backend/models/usuario.py)
- [frontend/src/app/layouts/AppSidebar.tsx](../../frontend/src/app/layouts/AppSidebar.tsx)
- [frontend/src/app/router/AppRoutes.tsx](../../frontend/src/app/router/AppRoutes.tsx)
- [frontend/src/shared/session/policy.ts](../../frontend/src/shared/session/policy.ts)
- [backend/tests/test_rbac_module_matrix.py](../../backend/tests/test_rbac_module_matrix.py)
- [backend/tests/test_rbac_final_matrix.py](../../backend/tests/test_rbac_final_matrix.py)
