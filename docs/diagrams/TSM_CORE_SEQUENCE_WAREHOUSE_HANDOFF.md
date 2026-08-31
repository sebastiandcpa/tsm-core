# TSM Core — Secuencia: handoff Warehouse → Producción

> **STATUS: PLANNED V5.7**

## Propósito

Mostrar la atención interna de materiales desde una línea de revisión hasta una entrega confirmada.

## Alcance

OPTIONAL planificado. No incluye stock, Kardex, valorización, contabilidad ni compras ERP.

```mermaid
sequenceDiagram
    participant ITEM as PackingListRevisionItem
    participant WS as Warehouse Service
    participant DB as PostgreSQL
    actor WH as Responsable Warehouse
    actor PROD as Producción

    WS->>ITEM: Seleccionar PERNERIA/SUMINISTRO gestionable
    WS->>DB: Crear WarehouseRequirement
    WS->>DB: Crear RequirementItems
    WH->>WS: Registrar gestión y preparación
    WS->>DB: Actualizar estado de ítem
    WH->>WS: Crear Delivery BORRADOR
    WS->>DB: Guardar DeliveryItems
    WH->>WS: Confirmar entrega
    WS->>DB: BEGIN
    WS->>DB: Marcar Delivery CONFIRMADA
    WS->>DB: Incrementar cantidad entregada de ítems
    WS->>DB: Recalcular estado de cada RequirementItem
    WS->>DB: Recalcular cabecera WarehouseRequirement
    WS->>DB: Anexar evento Warehouse
    WS->>DB: COMMIT
    WS-->>PROD: Handoff interno confirmado
    PROD-->>WH: Recepción visible para la OT
```

## Atomicidad y no inferencia

Confirmar la entrega y recalcular los agregados debe ser atómico. V5.7 no debe fabricar estados desde columnas o movimientos legacy ambiguos.
