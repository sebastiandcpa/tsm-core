# TSM Core — Matriz actor / responsabilidad

## Propósito

Definir responsabilidad operativa y autoridad esperada sin reemplazar RBAC.

## Alcance y leyenda

- `R`: responsable operativo.
- `A`: autoridad/aprobación.
- `C`: consulta o participación.
- `V`: solo visualización.
- `—`: sin responsabilidad por defecto.
- `P`: capacidad **PLANNED V5.7**.

| Actividad | Administrador | Supervisor Producción | Operador | Warehouse | Consulta / Gerencia |
|---|:---:|:---:|:---:|:---:|:---:|
| Crear OT | C | R/A | — | — | V |
| Importar Packing List | — | R/A | — | C | V |
| Clasificar líneas | — | R/A | — | C | V |
| Definir ruta | — | R/A | C | — | V |
| Publicar ruta | — | A | C | — | V |
| Asignar personal | — | R/A | C | — | V |
| Ejecutar proceso | — | A | R | — | V |
| Ajustar progreso | — | R/A | — | — | V |
| Reportar incidencia | — | A | R | C | V |
| Bloquear OT | C | R/A | C | C | V |
| Gestionar Warehouse | — | C | — | R/A · P | V |
| Confirmar entrega | — | C | C | R/A · P | V |
| Cerrar OT | C | R/A | C | C | V |
| Gestionar usuarios y roles | R/A | — | — | — | — |
| Consultar reportes | V | V | V según permiso | V | R |

## Decisiones pendientes

La autoridad final para crear/cerrar/cancelar OT puede variar por instalación y debe concretarse en permisos RBAC. Esta matriz propone ownership de negocio, no concede permisos técnicos.
