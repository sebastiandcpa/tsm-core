# TSM Core — ERD operacional simplificado

## Propósito

Explicar en menos de 30 segundos cómo una OT se convierte en ejecución trazable y cómo se bifurca hacia Warehouse.

## Alcance y leyenda

Vista conceptual, sin columnas. Línea sólida: CORE actual/objetivo implementado hasta V5.6. Línea discontinua: OPTIONAL **PLANNED V5.7**.

```mermaid
flowchart LR
    OT[OT] --> PL[Packing List]
    PL --> REV[Revisión inmutable]
    REV --> ITEM[Líneas de revisión]
    ITEM -->|FABRICACION| COMP[Componentes]
    COMP --> RV[Versión de ruta publicada]
    RV --> STEP[Pasos de ruta]
    STEP --> PROG[Avance por componente y paso]
    PROG --> ASSIGN[Asignación]
    ASSIGN --> SESSION[Sesión de trabajo]
    SESSION --> EVENT[Evento operativo]

    ITEM -.->|PERNERIA o SUMINISTRO gestionable| WR[Requerimiento Warehouse]
    WR -.-> WRI[Ítems requeridos]
    WRI -.-> DEL[Entrega interna]
    DEL -.-> HANDOFF[Producción recibe material]

    classDef core fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    classDef planned fill:#fff7ed,stroke:#f97316,stroke-dasharray:5 4,color:#7c2d12;
    class OT,PL,REV,ITEM,COMP,RV,STEP,PROG,ASSIGN,SESSION,EVENT core;
    class WR,WRI,DEL,HANDOFF planned;
```

## Nota de estado

La rama Warehouse es OPTIONAL y **PLANNED V5.7**. No implica inventario global, Kardex ni compras ERP.
