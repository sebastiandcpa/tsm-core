# TSM Core — State Machine de proceso de Producción

## Propósito

Mostrar los estados válidos del agregado `ProcessProgress` y su relación con comandos y eventos operativos.

## Alcance y leyenda

CORE implementado en V5.5. Los eventos son append-only; el progreso conserva el estado actual.

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE
    PENDIENTE --> LISTO: precedencias satisfechas
    LISTO --> EN_EJECUCION: START / PROCESS_STARTED
    EN_EJECUCION --> PAUSADO: PAUSE / PROCESS_PAUSED
    PAUSADO --> EN_EJECUCION: RESUME / PROCESS_RESUMED
    EN_EJECUCION --> EN_EJECUCION: PROGRESS / PRODUCTION_PROGRESS_RECORDED
    EN_EJECUCION --> COMPLETADO: COMPLETE / PROCESS_COMPLETED
    PENDIENTE --> OMITIDO: omitir autorizado
    LISTO --> OMITIDO: omitir autorizado

    PENDIENTE --> BLOQUEADO: bloqueo explícito
    LISTO --> BLOQUEADO: bloqueo explícito
    EN_EJECUCION --> BLOQUEADO: bloqueo explícito
    PAUSADO --> BLOQUEADO: bloqueo explícito
    BLOQUEADO --> PENDIENTE: restaurar estado previo
    BLOQUEADO --> LISTO: restaurar estado previo
    BLOQUEADO --> EN_EJECUCION: restaurar estado previo
    BLOQUEADO --> PAUSADO: restaurar estado previo

    COMPLETADO --> [*]
    OMITIDO --> [*]
```

## Notas de reconciliación

El Design Freeze define la restauración al estado activo anterior, pero el esquema actual no persiste una columna dedicada a ese estado previo. Además, el servicio V5.5 implementa START/PAUSE/RESUME/PROGRESS/COMPLETE, pero no expone todavía un comando centralizado de bloqueo/omisión. Esas rutas permanecen definidas por dominio y pendientes de integración funcional.
