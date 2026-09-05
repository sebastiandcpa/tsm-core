# Backend Components — TSM Core

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/BACKEND_ARCHITECTURE.md`](../architecture/BACKEND_ARCHITECTURE.md).

```mermaid
flowchart LR
    subgraph CTRL[controllers/]
      APIV1[api_v1_controller\n20 routes, canonical]
      GOT[gestion_ot_controller]
      PROD[produccion_controller\n2,647+ lines]
      MES[mes_controller]
      DOCS[documentos_seguimiento_controller]
      RPT[reporte_fotografico_controller]
    end

    subgraph SVC[services/]
      PES[production_execution_service\n11 commands, 1 wired]
      PRS[production_route_service\nunwired]
      PP[production_progress\nTHE progress formula]
      WP[warehouse_progress\nTHE supply formula]
      PRB[photo_report_builder]
    end

    subgraph RM[read_models/]
      ORM[order_read_model]
      PRM[production_read_model]
      PORM[production_order_read_model]
    end

    subgraph MOD[models/]
      DB[(SQLAlchemy models\ncatalogo_ot, produccion,\nusuario, documento_seguimiento)]
    end

    RBAC[utils/rbac_catalog\n44 permissions, 10 roles]

    APIV1 --> ORM --> DB
    APIV1 --> PRM --> DB
    APIV1 --> PORM --> DB
    APIV1 -. dashboard/warehouse aggregation .-> MES
    APIV1 --> PRB --> DB
    MES --> WP --> DB
    PROD -. 1 of 11 commands .-> PES --> DB
    PRM --> PP
    PORM --> PP
    PP --> DB
    GOT --> DB
    DOCS --> DB
    RPT --> DB
    APIV1 -. permission check .-> RBAC
    GOT -. permission check .-> RBAC
    PROD -. permission check .-> RBAC
    MES -. permission check .-> RBAC
    DOCS -. permission check .-> RBAC
    RPT -. permission check .-> RBAC

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    classDef blocked fill:#fef2f2,stroke:#dc2626,stroke-dasharray:4 3,color:#7f1d1d;
    class APIV1,GOT,PROD,MES,DOCS,RPT,PP,WP,PRB,ORM,PRM,PORM,DB,RBAC current;
    class PES,PRS blocked;
```

Dashed red = schema-complete, business-logic-complete, but with **no or
almost-no HTTP exposure** — see
[`../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md`](../architecture/PRODUCTION_EXECUTION_ARCHITECTURE.md)
for the full command-by-command accounting.

`api_v1_controller` reaching into `mes_controller`'s internal functions for
Dashboard/Warehouse aggregation (dotted edge) is the one place a canonical
route depends on a legacy controller module rather than a dedicated read
model — noted, not fixed, in
[`BACKEND_ARCHITECTURE.md`](../architecture/BACKEND_ARCHITECTURE.md).
