# TSM Core — Casos de uso de Warehouse

> **STATUS: PLANNED V5.7**

## Propósito

Delimitar el handoff interno de materiales necesarios para una OT sin convertir TSM Core en un sistema de inventario o ERP.

## Alcance y exclusiones

OPTIONAL V5 planificado. Excluye inventario global, Kardex, transferencias entre almacenes, contabilidad de stock y compras ERP.

```mermaid
flowchart LR
    WH((Responsable Warehouse))
    PROD((Producción))

    subgraph W[Warehouse - PLANNED V5.7]
      NEED[Consultar necesidades por OT]
      REQ[Gestionar requerimiento]
      MANAGE[Registrar gestión]
      PREP[Preparar cantidad para OT]
      DRAFT[Crear entrega borrador]
      CONF[Confirmar entrega]
      ANNUL[Anular entrega controladamente]
    end
    RECEIVE[Recibir material]

    WH --> NEED --> REQ --> MANAGE --> PREP --> DRAFT
    DRAFT --> CONF --> RECEIVE
    DRAFT --> ANNUL
    PROD --> RECEIVE
```

## Boundary

La entrega confirmada actualiza cantidades entregadas del requerimiento y representa el handoff Warehouse → Producción. No crea ni descuenta stock global.
