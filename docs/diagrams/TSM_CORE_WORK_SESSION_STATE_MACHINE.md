# TSM Core — State Machine de sesión de trabajo

## Propósito

Explicar el ciclo real de tiempo trabajado y evitar confundir una asignación con una sesión.

## Alcance y leyenda

CORE implementado en V5.5. Una asignación ACTIVA habilita abrir una sesión; no crea una automáticamente.

```mermaid
stateDiagram-v2
    state "Assignment ACTIVA" as ASSIGN
    [*] --> ASSIGN: persona asignada
    ASSIGN --> ABIERTA: start / crear Work Session
    ABIERTA --> PAUSADA: pause
    PAUSADA --> ABIERTA: resume
    ABIERTA --> CERRADA: close o complete
    PAUSADA --> CERRADA: close o complete
    ABIERTA --> ANULADA: annul con motivo
    PAUSADA --> ANULADA: annul con motivo
    CERRADA --> [*]
    ANULADA --> [*]
```

## Invariantes

- Solo puede existir una sesión no terminal (`ABIERTA` o `PAUSADA`) por asignación.
- `CERRADA` y `ANULADA` exigen fecha de fin.
- Pausar/reanudar registra eventos de producción; cerrar/anular sesión no implica por sí mismo que el proceso esté completado.
