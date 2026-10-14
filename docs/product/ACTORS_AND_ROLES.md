# Áreas roles y permisos de TSM Core

Edición del 7 de octubre de 2026

Un área expresa una responsabilidad de negocio. Un rol reúne permisos. La cuenta puede tener varios roles activos y su acceso efectivo es la unión de los permisos de esos roles. Los nombres legacy de rol no deben interpretarse como accesos adicionales.

## Perfiles base

| Perfil | Clave | Módulos base |
| --- | --- | --- |
| Administrador del sistema | `administrador_sistema` | Dashboard, Órdenes de trabajo, Producción, Producción por OT, Planeamiento, Personal de producción, Control de asistencia, Tareo de producción, Fotografías de planta, Comparación de horas, Almacén, Requerimientos, Reportes, Administración |
| Producción Oficina | `produccion_oficina` | Dashboard, Órdenes de trabajo, Producción, Producción por OT, Requerimientos |
| Producción Planta | `produccion_planta` | Órdenes de trabajo, Tareo de producción |
| Planeamiento | `planeamiento` | Dashboard, Órdenes de trabajo, Planeamiento, Tareo de producción, Fotografías de planta |
| Almacén | `almacen` | Dashboard, Órdenes de trabajo, Almacén |
| Logística | `logistica` | Dashboard, Órdenes de trabajo, Requerimientos |
| Calidad | `calidad` | Dashboard, Órdenes de trabajo |
| Comercial | `comercial` | Dashboard, Órdenes de trabajo, Reportes |
| Gerencia | `gerencia` | Dashboard, Órdenes de trabajo, Control de asistencia, Tareo de producción, Fotografías de planta |
| Administración | `administracion` | Dashboard, Órdenes de trabajo, Control de asistencia |
| Recursos Humanos | `recursos_humanos` | Control de asistencia |

## Uso personal y acceso efectivo

Las [fichas por perfil](../launch/perfiles/README.md) explican las tareas de cada rol. La [matriz de acceso](../launch/MATRIZ_ACCESOS.md) distingue módulos y acciones. La documentación muestra el catálogo base del código; no se consultaron las asignaciones de usuarios de la instalación. Antes de entregar una ficha a una persona, comprueba sus roles activos y módulos visibles.

## Controles que deben conservarse

Producción Oficina no recibe tareo en el catálogo base. Producción Planta registra horas sin ver costos ni Fotos de planta. Comercial consulta horas y costos por OT sin abrir tareo global. Recursos Humanos prepara asistencia; Administración aprueba los períodos. Administrador del sistema configura usuarios, terminales y soporte.

Calidad y Logística conservan permisos de dominios previstos. La publicación de evidencia desde seguimiento se controla actualmente por `production.edit`; los permisos de carga reservados no conceden por sí solos esas acciones. La consulta general de OT y la entrada al espacio de producción editable son accesos distintos.

Fuentes: [backend/utils/rbac_catalog.py](../../backend/utils/rbac_catalog.py), [backend/models/usuario.py](../../backend/models/usuario.py), [frontend/src/app/layouts/AppSidebar.tsx](../../frontend/src/app/layouts/AppSidebar.tsx), [frontend/src/app/router/AppRoutes.tsx](../../frontend/src/app/router/AppRoutes.tsx), [backend/tests/test_rbac_module_matrix.py](../../backend/tests/test_rbac_module_matrix.py).
