# Antigravity MES UI redesign

## Alcance

Esta fase redefine únicamente la presentación del frontend React. Conserva los contratos `/api/v1`, la sesión Flask, las reglas de permisos, las rutas legacy y toda la lógica de dominio existente. No introduce cambios de esquema, migraciones, datos simulados ni nuevas operaciones de escritura.

## Shell definitivo

- Sidebar de 224 px en escritorio y 72 px en modo compacto.
- Drawer superpuesto en móvil; nunca consume ancho permanente del contenido.
- Topbar de 62 px con control de navegación, contexto de página y breadcrumb.
- Cuenta del usuario en el pie del sidebar, sin duplicarla en la topbar.
- Workspace localmente desplazable dentro de un frame que ocupa casi todo el viewport.
- Navegación agrupada en Principal, Operaciones, Gestión y Sistema.

## Estados de módulos

| Área | Estado React | Comportamiento |
| --- | --- | --- |
| Órdenes | Operativa | Lista y resumen consumen datos reales de `/api/v1`. |
| Producción / Ejecución | Operativa | Conserva el read model y los enlaces de operación existentes. |
| Producción / Seguimiento | Operativa | Conserva filtros, progreso y alertas reales. |
| Producción / Consulta OT | Operativa, solo lectura | Se abre desde el contexto de una OT; la edición continúa en legacy. |
| Dashboard | Preparada | Placeholder honesto con acceso al dashboard legacy. |
| Almacén | Bloqueada por V5.7/V5.8 | Placeholder honesto con acceso al módulo legacy. |
| Reportes | Pendiente de contrato | Placeholder honesto con acceso al módulo legacy. |
| Compras, Calidad, Despacho, RRHH, Tareo y Configuración | Preparadas | Sin métricas, gráficos, datos ni acciones ficticias. |

## Lenguaje visual

El sistema usa superficies blancas sobre un workspace gris azulado muy claro, bordes finos, radios moderados, sombras mínimas, controles compactos y azul/celeste para foco y selección. Los datos operativos conservan prioridad sobre la decoración. En escritorio las tablas permanecen densas; en móvil las órdenes se transforman en bloques legibles y la matriz de producción mantiene desplazamiento horizontal local.

## Reglas para continuar

1. Reutilizar tokens y primitivas existentes antes de añadir estilos por página.
2. No crear paneles React ficticios para dominios sin contrato estable.
3. Mantener la OT como enlace principal y evitar iconos de acción ambiguos.
4. Mantener scroll global horizontal en cero; las matrices pueden desplazarse dentro de su propio contenedor.
5. Migrar Warehouse solo después de estabilizar V5.7/V5.8 y Reportes solo después del Reporting Contract.
