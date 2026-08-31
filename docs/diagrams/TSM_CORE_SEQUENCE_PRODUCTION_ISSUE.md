# TSM Core — Secuencia: incidencia de Producción

## Propósito

Separar el reporte de una incidencia del bloqueo explícito de una OT.

## Alcance

CORE. `ProductionIssue` existe desde V5.5; `WorkOrderBlock` existe desde V5.1. No hay automatismo aprobado entre ambos.

```mermaid
sequenceDiagram
    actor OP as Operador
    actor SUP as Supervisor
    participant UI as UI
    participant IS as ProductionIncidentService
    participant WS as WorkOrder Service
    participant DB as PostgreSQL

    OP->>UI: Reportar incidencia
    UI->>IS: create(type, severity, description, context)
    IS->>DB: INSERT ProductionIssue ABIERTA
    IS-->>UI: Incidencia registrada
    Note over IS,DB: La OT NO se bloquea automáticamente

    SUP->>UI: Revisar incidencia
    UI->>IS: review(issueId)
    IS->>DB: UPDATE estado EN_REVISION

    alt riesgo exige detener trabajo
      SUP->>UI: Crear bloqueo explícito
      UI->>WS: block(workOrder, reason, severity)
      WS->>DB: INSERT WorkOrderBlock activo
      WS->>DB: INSERT evento de auditoría
    else resolver sin bloqueo
      SUP->>UI: Resolver incidencia
      UI->>IS: resolve(issueId, resolution)
      IS->>DB: UPDATE estado RESUELTA
    end
```

## Regla

La incidencia explica un problema operativo; el bloqueo modifica una condición ortogonal de la OT y requiere una decisión autorizada separada.
