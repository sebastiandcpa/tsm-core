# TSM Core — Secuencia: ejecución del operador

## Propósito

Documentar comandos atómicos que actualizan el agregado de avance y anexan evidencia operacional.

## Alcance y leyenda

CORE implementado por `ProductionExecutionService` en V5.5. Cada comando usa clave de idempotencia cuando produce evento.

```mermaid
sequenceDiagram
    actor OP as Operador
    participant UI as UI operador
    participant API as Controller / API
    participant S as ProductionExecutionService
    participant DB as PostgreSQL

    OP->>UI: Ver trabajo asignado
    UI->>API: GET asignaciones activas
    API-->>UI: Assignment + ProcessProgress

    OP->>UI: Start
    UI->>API: open_session(idempotencyKey)
    API->>S: open_session
    S->>DB: BEGIN
    S->>DB: INSERT WorkSession ABIERTA
    S->>DB: UPDATE ProcessProgress EN_EJECUCION
    S->>DB: INSERT PROCESS_STARTED
    S->>DB: COMMIT
    DB-->>UI: sesión abierta

    OP->>UI: Registrar cantidad
    UI->>API: record_progress(delta, idempotencyKey)
    API->>S: record_progress
    S->>DB: BEGIN
    S->>DB: UPDATE cantidad_completada
    S->>DB: INSERT PRODUCTION_PROGRESS_RECORDED
    S->>DB: COMMIT
    DB-->>UI: avance actualizado

    alt pausar y reanudar
      OP->>UI: Pause
      UI->>S: pause_session
      S->>DB: UPDATE sesión PAUSADA + progreso PAUSADO
      S->>DB: INSERT PROCESS_PAUSED
      OP->>UI: Resume
      UI->>S: resume_session
      S->>DB: UPDATE sesión ABIERTA + progreso EN_EJECUCION
      S->>DB: INSERT PROCESS_RESUMED
    else completar
      OP->>UI: Complete
      UI->>S: complete_process
      S->>DB: BEGIN
      S->>DB: Validar cantidad requerida
      S->>DB: UPDATE progreso COMPLETADO + sesión CERRADA
      S->>DB: INSERT PROCESS_COMPLETED
      S->>DB: COMMIT
    end
```

## Garantía

La mutación del agregado y el evento explicativo se realizan en la misma sesión/transacción SQLAlchemy; el caller conserva la responsabilidad de commit/rollback.
