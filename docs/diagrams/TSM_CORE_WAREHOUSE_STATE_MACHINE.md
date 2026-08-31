# TSM Core — State Machines de Warehouse

> **STATUS: PLANNED V5.7**

## Propósito

Congelar visualmente los tres ciclos aprobados para requerimientos, ítems y entregas internas.

## Alcance y leyenda

OPTIONAL V5 planificado. No se infieren equivalencias automáticas desde `componentes_ot.estado_suministro` ni desde `movimientos_almacen` V4.

### Cabecera de requerimiento

```mermaid
stateDiagram-v2
    [*] --> BORRADOR
    BORRADOR --> SOLICITADO: solicitar
    SOLICITADO --> EN_GESTION: iniciar gestión
    EN_GESTION --> PARCIALMENTE_ATENDIDO: entrega parcial confirmada
    EN_GESTION --> ATENDIDO: atención completa
    PARCIALMENTE_ATENDIDO --> PARCIALMENTE_ATENDIDO: nueva entrega parcial
    PARCIALMENTE_ATENDIDO --> ATENDIDO: completar atención
    BORRADOR --> CANCELADO: cancelar
    SOLICITADO --> CANCELADO: cancelar autorizado
    EN_GESTION --> CANCELADO: cancelar autorizado
    PARCIALMENTE_ATENDIDO --> CANCELADO: cancelar saldo autorizado
    ATENDIDO --> [*]
    CANCELADO --> [*]
```

### Ítem de requerimiento

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE
    PENDIENTE --> EN_COMPRA: iniciar gestión externa
    EN_COMPRA --> COMPRADO: registrar compra
    PENDIENTE --> DISPONIBLE: disponibilidad confirmada
    COMPRADO --> DISPONIBLE: material listo
    DISPONIBLE --> PARCIALMENTE_ENTREGADO: entrega parcial
    PARCIALMENTE_ENTREGADO --> PARCIALMENTE_ENTREGADO: entrega parcial adicional
    PARCIALMENTE_ENTREGADO --> ENTREGADO: completar cantidad
    DISPONIBLE --> ENTREGADO: entrega total
    PENDIENTE --> NO_COMPRADO: resultado de gestión
    EN_COMPRA --> NO_COMPRADO: compra no concretada
    PENDIENTE --> CANCELADO: cancelar
    EN_COMPRA --> CANCELADO: cancelar
    COMPRADO --> CANCELADO: TBD, solo si política lo permite
    NO_COMPRADO --> [*]
    ENTREGADO --> [*]
    CANCELADO --> [*]
```

### Entrega interna

```mermaid
stateDiagram-v2
    [*] --> BORRADOR
    BORRADOR --> CONFIRMADA: confirmar handoff
    BORRADOR --> ANULADA: anular con motivo
    CONFIRMADA --> ANULADA: anulación controlada y compensación TBD
    CONFIRMADA --> [*]
    ANULADA --> [*]
```

## Decisiones pendientes

La reversión de una entrega ya confirmada y la cancelación de un ítem comprado requieren política transaccional V5.7; se muestran como controladas/TBD, no como equivalencias legacy.
