# TSM Core — Mapa de módulos

## Propósito

Mostrar qué capacidades forman el producto mínimo, cuáles son instalables y cuáles quedan fuera de V5.

## Alcance y leyenda

CORE no depende funcionalmente de Warehouse. OPTIONAL se activa por instalación y permisos. FUTURE no tiene entidades V5 aprobadas.

```mermaid
flowchart LR
    subgraph CORE[CORE]
      SYS[RBAC / System]
      ORD[Orders]
      PL[Packing List]
      PROD[Production]
      TRACE[Traceability]
      ORD --> PL
      PL --> PROD
      SYS --> ORD
      SYS --> PROD
      ORD --> TRACE
      PL --> TRACE
      PROD --> TRACE
    end

    subgraph OPT[OPTIONAL V5]
      WH[Warehouse - PLANNED V5.7]
      DOC[Documents]
      MSG[Messages]
      NOTIF[Notifications]
    end

    subgraph FUT[FUTURE]
      QUAL[Quality]
      PLAN[Planning]
      LOG[External Logistics]
      COM[Commercial]
      ERP[ERP integration]
      PORTAL[External Portal]
      IOT[IoT]
      MT[Multi-tenancy]
    end

    PL -. líneas gestionables .-> WH
    ORD -. contexto OT .-> WH
    WH -. handoff .-> PROD
    ORD -. adjuntos .-> DOC
    ORD -. conversación .-> MSG
    TRACE -. señales .-> NOTIF
    CORE -. extensión posterior .-> FUT
```

## Reconciliación de clasificación

El mapa refleja el Design Freeze. La semilla V5.1 actual marca Warehouse, Documents y Messages como `CORE`; esa discrepancia de implementación se registra en el documento de reconciliación y no redefine aquí el contrato funcional aprobado.
