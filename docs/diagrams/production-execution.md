# Production Execution Sequences — CURRENT vs. INTENDED

> Status: MIXED · Verified: 2026-09-04 against
> `backend/services/production_execution_service.py`. Full command catalog:
> [`../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).

## CURRENT — the only live path: retrospective capture

```mermaid
sequenceDiagram
    participant SUP as Supervisor (browser)
    participant LEG as Flask legacy route\nPUT /api/produccion/avances/<id>/ejecucion-retrospectiva
    participant SVC as ProductionExecutionService\n.capture_retrospective_execution
    participant DB as PostgreSQL

    SUP->>LEG: submit real dates, quantity, personnel
    LEG->>LEG: permission_required('production.edit')
    LEG->>SVC: capture_retrospective_execution(...)
    SVC->>DB: update AvanceElementoProceso
    SVC->>DB: reconcile AsignacionPersonalProceso rows
    SVC->>DB: append EventoProduccion (PRODUCTION_ADJUSTED, entry_mode=RETROSPECTIVE_MANUAL)
    DB-->>SVC: committed (one transaction)
    SVC-->>LEG: result
    LEG-->>SUP: 200 JSON
    Note over SVC,DB: No WorkSession is created.\nNo PROCESS_STARTED event is backdated.
```

**No React UI calls this today** — reachable only by a direct HTTP client
holding a valid session, not from any current screen.

## INTENDED — live execution (not implemented, zero HTTP exposure)

```mermaid
sequenceDiagram
    participant OP as Operator (browser, not built)
    participant API as /api/v1/production/progress/<id>/*\n(does not exist)
    participant SVC as ProductionExecutionService
    participant DB as PostgreSQL

    OP->>API: POST .../start {idempotency_key}
    API->>SVC: open_session(...)
    SVC->>DB: check no non-terminal session exists (DB-enforced)
    SVC->>DB: insert SesionPersonalProceso(ABIERTA)
    SVC->>DB: append EventoProduccion(PROCESS_STARTED)
    API-->>OP: 200

    OP->>API: POST .../record {delta, idempotency_key}
    API->>SVC: record_progress(...)
    SVC->>DB: cantidad_completada += delta (clamped to required qty)
    SVC->>DB: append EventoProduccion(PRODUCTION_PROGRESS_RECORDED)
    API-->>OP: 200

    OP->>API: POST .../complete {idempotency_key}
    API->>SVC: complete_process(...)
    SVC->>DB: AvanceElementoProceso.estado = COMPLETADO
    SVC->>DB: append EventoProduccion(PROCESS_COMPLETED)
    API-->>OP: 200
```

Every method this diagram calls already exists and is idempotent
(`idempotency_key` checked against `eventos_produccion` before any mutation)
— only the `/api/v1` layer and the operator screen are missing. See the
recommended-exposure-order table in
[`PRODUCTION_EXECUTION_ARCHITECTURE.md`](../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md).
