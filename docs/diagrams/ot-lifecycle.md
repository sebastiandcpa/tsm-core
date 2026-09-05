# OT Lifecycle — CURRENT vs. INTENDED

> Status: MIXED, two diagrams, not merged · Verified: 2026-09-04. Full
> narrative and gap table: [`../product/OT_LIFECYCLE.md`](../product/OT_LIFECYCLE.md)
> (the lifecycle authority — this file is the diagram companion only).
> Frozen design contract: [`TSM_CORE_OT_STATE_MACHINE.md`](TSM_CORE_OT_STATE_MACHINE.md).

## CURRENT — what actually runs

```mermaid
stateDiagram-v2
    [*] --> No_Empezado: OT created
    No_Empezado --> En_Proceso: manual edit (ot.edit)
    En_Proceso --> Terminado: manual edit (ot.edit)
    Terminado --> En_Proceso: manual edit (ot.edit)
    No_Empezado --> Terminado: manual edit (ot.edit)
    En_Proceso --> No_Empezado: manual edit (ot.edit)
```

No preconditions, no derived transitions, no events. `archivado` is a
separate boolean, not shown here — orthogonal per
[`../product/OT_LIFECYCLE.md`](../product/OT_LIFECYCLE.md).

## INTENDED — approved design, not implemented

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: orders.create
    BORRADOR --> PREPARACION: orders.prepare
    PREPARACION --> EN_EJECUCION: production.release
    EN_EJECUCION --> EN_FINALIZACION: production.complete
    EN_FINALIZACION --> COMPLETADA: orders.complete
    COMPLETADA --> CERRADA: orders.close
    BORRADOR --> CANCELADA: orders.cancel
    PREPARACION --> CANCELADA: orders.cancel
    EN_EJECUCION --> CANCELADA: orders.cancel
    EN_FINALIZACION --> CANCELADA: orders.cancel
    CERRADA --> [*]
    CANCELADA --> [*]
```

None of the six capability keys on these edges exist in the RBAC catalog
yet (verified — see [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md)).
The DB column (`estado_operacional`) and its check constraint already
restrict values to exactly these 7 states plus NULL — the schema is ahead
of the application code here, not the other way around.
