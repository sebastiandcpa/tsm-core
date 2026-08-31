# TSM Core — Actores de negocio

## Propósito

Delimitar objetivos, responsabilidades y nivel de modificación/consulta por actor sin convertir al administrador en dueño de toda operación.

## Alcance

Los permisos concretos dependen de RBAC. Calidad, Planificación, Logística y Comercial son actores/dominos opcionales o futuros, no módulos operativos V5 implementados.

```mermaid
flowchart LR
    SYS((Administrador del sistema)) -->|configura identidad, RBAC y módulos| CORE[TSM Core]
    SUP((Supervisor de Producción)) -->|prepara y gobierna ejecución| CORE
    OP((Operador de Producción)) -->|ejecuta trabajo asignado| CORE
    WH((Responsable de Almacén)) -.->|gestiona requerimientos y entregas| CORE
    VIEW((Consulta / Gerencia)) -->|observa KPIs y trazabilidad| CORE

    Q((Calidad)) -.->|OPTIONAL / FUTURE| CORE
    PLAN((Planificación)) -.->|OPTIONAL / FUTURE| CORE
    LOG((Logística)) -.->|OPTIONAL / FUTURE| CORE
    COM((Comercial)) -.->|FUTURE| CORE
```

| Actor | Objetivo | Responsabilidades | Puede modificar | Solo consulta |
|---|---|---|---|---|
| Administrador del sistema | Mantener acceso y configuración segura | usuarios, roles, permisos, módulos | identidad, RBAC y parámetros autorizados | operación y auditoría cuando tenga permiso |
| Supervisor de Producción | Preparar, controlar y cerrar ejecución | PL, clasificación, rutas, asignaciones, ajustes e incidencias | datos operativos bajo su autoridad | WIP, trazabilidad y KPIs |
| Operador de Producción | Ejecutar pasos asignados | iniciar, pausar, reanudar, registrar avance, finalizar y reportar incidencias | su sesión y ejecución permitida | OT, componente e instrucciones asignadas |
| Responsable de Almacén | Atender necesidades internas de fabricación | requerimientos, gestión, preparación y entregas | flujo Warehouse **PLANNED V5.7** | OT, revisión y contexto productivo mínimo |
| Consulta / Gerencia | Tomar decisiones con evidencia | seguimiento y revisión | nada por defecto | dashboard, estado OT, reportes y trazabilidad |
| Calidad / Planificación / Logística / Comercial | Participar en capacidades posteriores | TBD según módulo aprobado | no definido en V5 | visibilidad según RBAC futuro |

## Nota CORE / OPTIONAL / FUTURE

Administrador, Supervisor, Operador y Consulta participan del CORE. Warehouse es OPTIONAL **PLANNED V5.7**. Los otros actores no deben presentarse como capacidades implementadas.
