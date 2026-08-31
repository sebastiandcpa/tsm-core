# TSM Core — Secuencia: crear OT

## Propósito

Mostrar la creación de una orden como transacción independiente de la importación de Packing List.

## Alcance

CORE. La solicitud crea la OT y deja su ciclo en preparación; el Operating Model congela `BORRADOR` como estado inicial canónico y la transición a `PREPARACION` debe ser explícita por servicio.

```mermaid
sequenceDiagram
    actor U as Usuario autorizado
    participant UI as UI
    participant C as Controller / API
    participant S as WorkOrder Service
    participant DB as PostgreSQL

    U->>UI: Completa datos de OT
    UI->>C: Crear OT
    C->>S: create(command, actor)
    S->>S: Validar identidad, fechas y permiso
    S->>DB: INSERT catalogo_ot
    S->>DB: INSERT evento de auditoría
    DB-->>S: OT creada
    S-->>C: WorkOrder en BORRADOR
    C-->>UI: Confirmación y acción Preparar
    opt transición explícita autorizada
      U->>UI: Iniciar preparación
      UI->>C: transition(PREPARACION)
      C->>S: Cambiar estado
      S->>DB: UPDATE OT + auditoría
      DB-->>UI: OT en PREPARACION
    end
    Note over U,DB: Packing List NO forma parte obligatoria de esta transacción
```

## TBD

La redacción solicitada “resultado: OT en preparación” puede significar la fase de negocio o el enum `PREPARACION`. El estado inicial congelado es `BORRADOR`; por ello el diagrama no fusiona ambas operaciones sin una decisión explícita.
