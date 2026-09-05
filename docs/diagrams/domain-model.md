# Domain Model — TSM Core

> Status: CURRENT (schema) / INTENDED noted inline · Verified: 2026-09-04.
> Narrative + per-entity detail:
> [`../architecture/DOMAIN_MODEL.md`](../architecture/DOMAIN_MODEL.md).
> Business meaning: [`../product/BUSINESS_GLOSSARY.md`](../product/BUSINESS_GLOSSARY.md).

Business-meaning graph — not every column, not every table (RBAC/documents
omitted here for readability; see the narrative doc).

```mermaid
flowchart TB
    OT[OT / Work Order]
    PL[Packing List]
    IMP[Import candidate]
    REV["PL Revision (immutable)\nINTENDED path, unused"]
    COMP[Component]
    ROUTE[Route]
    RVER["Route Version (immutable)\nschema-complete, unwired"]
    PROC[Process catalog]
    PROG[Progress row\n1 per component+process]
    ASSIGN[Assignment]
    SESS["Work Session\nschema exists, never created"]
    EVENT[Production Event\nappend-only]
    INC[Incident]
    WHSTATE["Warehouse state\nfield on Component"]
    MOV[Warehouse movement\naudit trail]
    TAREO["Tareo\nNOT IMPLEMENTED"]

    OT -->|1..N| PL
    PL -->|1..N| IMP
    IMP -.->|confirms into, unwired| REV
    PL -->|1..N, legacy path| COMP
    REV -.->|intended source of| COMP
    COMP -->|N..1| ROUTE
    COMP -.->|intended| RVER
    ROUTE -->|1..N| PROC
    RVER -.-> PROC
    COMP -->|1..N| PROG
    PROG -->|N..1| PROC
    PROG -->|0..N| ASSIGN
    ASSIGN -.->|0..N, never created| SESS
    SESS -.-> EVENT
    PROG -.->|1 live path: retrospective| EVENT
    COMP -.-> INC
    COMP --> WHSTATE
    WHSTATE --> MOV
    EVENT -.->|derive, not capture| TAREO

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    classDef blocked fill:#fef2f2,stroke:#dc2626,stroke-dasharray:4 3,color:#7f1d1d;
    classDef future fill:#f8fafc,stroke:#94a3b8,stroke-dasharray:2 2,color:#64748b;
    class OT,PL,IMP,COMP,ROUTE,PROC,PROG,ASSIGN,WHSTATE,MOV current;
    class REV,RVER,SESS,EVENT,INC blocked;
    class TAREO future;
```

Solid arrows = populated, real relationships exercised by current code.
Dashed = schema exists (often DB-constrained) but the path is not driven by
any current application code. Dotted future = no table at all.
