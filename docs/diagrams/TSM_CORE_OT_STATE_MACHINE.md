# TSM Core — State Machine de OT

## Propósito

Documentar el ciclo operacional congelado de una orden y separar las condiciones ortogonales de bloqueo y archivo.

## Alcance y leyenda

CORE. El estado canónico es `estado_operacional`; `BLOQUEADA` y `ARCHIVADA` no pertenecen a ese enum.

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: crear OT
    BORRADOR --> PREPARACION: iniciar preparación
    PREPARACION --> EN_EJECUCION: liberar ejecución
    EN_EJECUCION --> EN_FINALIZACION: concluir operación
    EN_FINALIZACION --> COMPLETADA: validar finalización
    COMPLETADA --> CERRADA: cerrar OT

    BORRADOR --> CANCELADA: cancelar con motivo
    PREPARACION --> CANCELADA: cancelar con motivo
    EN_EJECUCION --> CANCELADA: cancelar con motivo
    EN_FINALIZACION --> CANCELADA: cancelar con motivo

    CERRADA --> [*]
    CANCELADA --> [*]

    state "Condición ortogonal: bloqueo" as BLOCK {
      [*] --> DESBLOQUEADA
      DESBLOQUEADA --> BLOQUEADA: crear bloqueo explícito
      BLOQUEADA --> DESBLOQUEADA: resolver bloqueo
    }

    state "Condición ortogonal: archivo" as ARCHIVE {
      [*] --> VISIBLE
      VISIBLE --> ARCHIVADA: solo CERRADA o CANCELADA
    }
```

## Ambigüedad controlada

El Operating Model también usa la frase “cualquier estado no terminal” para cancelar, lo que podría incluir `COMPLETADA`; su diagrama explícito no contiene esa transición. Se conserva como **TBD** y no se autoriza aquí una transición adicional.
