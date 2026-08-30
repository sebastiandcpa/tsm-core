# TSM Core — Flujo de Almacén

Documento de consulta rápida. Ver definición completa en
[TSM_CORE_OPERATING_MODEL.md](../TSM_CORE_OPERATING_MODEL.md).

## Límite del dominio

Almacén recibe requerimientos vinculados a OT y revisión de Packing List,
gestiona su preparación/compra y registra la entrega. No modifica el avance
productivo. Mientras no exista un ledger cuantitativo, TSM Core no afirma que
dispone de inventario o Kardex.

## Flujo objetivo

```mermaid
flowchart TD
    A[Revisión PL confirmada] --> B[Líneas PERNERIA y SUMINISTRO gestionable]
    B --> C[Requerimiento BORRADOR]
    C -->|Supervisor libera| D[SOLICITADO]
    D -->|Almacén inicia| E[EN_GESTION]
    E --> F{Resultado por ítem}
    F -->|compra| G[COMPRADO]
    F -->|preparación interna| H[DISPONIBLE]
    F -->|no se consigue| X[NO_COMPRADO + motivo]
    G --> H
    H --> I[Entrega parcial/total]
    I --> J{Cantidad atendida}
    J -->|parcial| K[PARCIALMENTE_ATENDIDO]
    J -->|total| L[ATENDIDO]
    X --> M[Bloqueo/decisión Producción]
```

## Handoff con Producción

```mermaid
sequenceDiagram
    participant P as Producción
    participant M as TSM Core
    participant A as Almacén
    P->>M: Confirma clasificación y libera requerimiento
    M-->>A: WarehouseRequirementRequested
    A->>M: Inicia gestión
    A->>M: Registra disponibilidad o NO_COMPRADO
    M-->>P: Notifica hito/excepción
    A->>M: Registra entrega con cantidad
    M-->>P: MaterialDelivered
```

Mensajes pueden explicar contexto, pero no reemplazan la liberación, la
disponibilidad ni la entrega estructurada.

## Requerimiento e ítem

| Requerimiento | Ítem |
|---|---|
| OT y revisión PL origen | Línea/componente origen |
| solicitante, prioridad | cantidad requerida y unidad |
| estado derivado | preparado/recibido/entregado |
| historial de liberación/cancelación | historial de cambios y excepciones |

Una reimportación reconcilia diferencias; no borra cantidades ya entregadas.
La cancelación solo afecta saldo pendiente y exige motivo.

## Estados

### Cabecera

```text
BORRADOR → SOLICITADO → EN_GESTION
                      ↘ PARCIALMENTE_ATENDIDO → ATENDIDO
                       ↘ CANCELADO (saldo pendiente, con motivo)
```

### Ítem

```text
PENDIENTE → EN_COMPRA → COMPRADO → DISPONIBLE
                                     ↓
                       PARCIALMENTE_ENTREGADO → ENTREGADO

PENDIENTE/EN_COMPRA → NO_COMPRADO (excepción)
estado abierto → CANCELADO (saldo pendiente)
```

## Avance de flujo actual

| Estado | Factor | No significa |
|---|---:|---|
| Pendiente | 0% | inexistencia de stock |
| No comprado | 0% | requerimiento resuelto |
| En compra | 25% | reserva confirmada |
| Comprado | 50% | material recibido |
| En almacén | 75% | entrega a Producción |
| Despachado | 100% | despacho al cliente |
| No requerido | excluido | avance cero |

Es una métrica temporal ponderada por cantidad. En el objetivo, cumplimiento
se deriva de cantidades entregadas/canceladas mediante reglas, y el inventario
solo podrá derivarse de movimientos cuantitativos confirmados.

## Realidad y brechas

- el componente `PERNERIA` funciona hoy como requerimiento implícito;
- `SUMINISTRO` se clasifica pero el panel actual no lo consume;
- `estado_suministro` guarda todo el flujo en una columna;
- `movimientos_almacen` audita cambios de estado, no stock;
- no existen cabeceras, entregas parciales, ubicaciones ni saldos;
- `Despachado` significa entrega interna en esta etapa y es ambiguo respecto a
  Logística.

Por eso Almacén es **OPTIONAL** y “inventario/Kardex completo” permanece
**FUTURE**.
