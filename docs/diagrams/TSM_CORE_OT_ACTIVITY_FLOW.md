# TSM Core — Actividad: ciclo integral de una OT

## Propósito

Explicar a negocio cómo una OT atraviesa preparación, Producción, Warehouse opcional, finalización y trazabilidad.

## Alcance y leyenda

Azul: CORE. Naranja discontinuo: OPTIONAL **PLANNED V5.7**. Calidad solo aparece como punto OPTIONAL, sin imponerlo al flujo V5.

```mermaid
flowchart TD
    CREATE[Crear OT] --> IMPORT[Importar Packing List]
    IMPORT --> VALIDATE[Validar candidato]
    VALIDATE --> CLASSIFY[Clasificar líneas]
    CLASSIFY --> PUBLISH[Publicar revisión inmutable]
    PUBLISH --> FAB{Categoría de línea}

    FAB -->|FABRICACION| PREP[Preparar Producción]
    PREP --> ROUTE[Asignar versión de ruta publicada]
    ROUTE --> EXEC[Ejecutar procesos]
    EXEC --> PROD_DONE[Producción completada]

    FAB -.->|PERNERIA o SUMINISTRO gestionable| WREQ[Crear requerimiento Warehouse]
    WREQ -.-> WMAN[Gestionar y preparar]
    WMAN -.-> WDEL[Confirmar entrega interna]
    WDEL -.-> HANDOFF[Material recibido por Producción]
    HANDOFF -.-> EXEC

    FAB -->|OTRO| REVIEW[Revisión manual]
    REVIEW --> CLASSIFY

    PROD_DONE --> QUALITY{Control de Calidad OPTIONAL}
    QUALITY -->|no habilitado| FINAL[Finalización OT]
    QUALITY -.->|habilitado| QCHECK[Validación de calidad]
    QCHECK -.-> FINAL
    FINAL --> CLOSE[Cierre]
    CLOSE --> TRACE[Trazabilidad completa]

    classDef core fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    classDef optional fill:#fff7ed,stroke:#f97316,stroke-dasharray:5 4,color:#7c2d12;
    class CREATE,IMPORT,VALIDATE,CLASSIFY,PUBLISH,FAB,PREP,ROUTE,EXEC,PROD_DONE,REVIEW,FINAL,CLOSE,TRACE core;
    class WREQ,WMAN,WDEL,HANDOFF,QUALITY,QCHECK optional;
```

## Nota de sincronización

El “join” es conceptual: Warehouse no es requisito para una instalación Core ni para líneas exclusivamente de fabricación. Cuando una línea gestionable existe, la política de preparación define si su entrega condiciona un paso productivo; esa regla fina es **TBD V5.7**.
