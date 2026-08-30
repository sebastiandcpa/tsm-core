# TSM Core — Ciclo de vida de la OT

Documento de consulta rápida. La definición normativa completa está en
[TSM_CORE_OPERATING_MODEL.md](../TSM_CORE_OPERATING_MODEL.md).

## Decisión funcional

La OT usa un lifecycle controlado. Bloqueo y archivado son condiciones
ortogonales; no sustituyen el estado de negocio.

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: crear
    BORRADOR --> PREPARACION: validar datos
    PREPARACION --> EN_EJECUCION: liberar trabajo
    EN_EJECUCION --> EN_FINALIZACION: fabricación completa
    EN_FINALIZACION --> COMPLETADA: puertas aplicables cumplidas
    COMPLETADA --> CERRADA: cierre formal
    BORRADOR --> CANCELADA: cancelar
    PREPARACION --> CANCELADA: cancelar
    EN_EJECUCION --> CANCELADA: cancelar excepcionalmente
    EN_FINALIZACION --> CANCELADA: cancelar excepcionalmente
    CERRADA --> [*]
    CANCELADA --> [*]
```

## Estados

| Estado | Responde a |
|---|---|
| `BORRADOR` | ¿La identidad y datos iniciales siguen editándose? |
| `PREPARACION` | ¿Se están preparando PL, clasificación, rutas y requisitos? |
| `EN_EJECUCION` | ¿Existe trabajo liberado para planta? |
| `EN_FINALIZACION` | ¿Terminó fabricación pero queda una puerta habilitada? |
| `COMPLETADA` | ¿Todas las puertas aplicables están satisfechas? |
| `CERRADA` | ¿Se formalizó el cierre administrativo? |
| `CANCELADA` | ¿La orden dejó de continuar con motivo registrado? |

## Condiciones paralelas

```text
estado de lifecycle
+ bloqueo activo (opcional)
+ archivado (visibilidad/retención)
= condición observable de la OT
```

- `BLOQUEADA`: motivo, severidad, actor, fecha y resolución; la OT conserva su
  estado principal.
- `ARCHIVADA`: baja lógica posterior; no significa completada ni cancelada.

## Puertas de finalización

```mermaid
flowchart LR
    P[Producción completa: obligatoria] --> G{Puertas configuradas}
    W[Almacén atendido: si habilitado/aplicable] --> G
    Q[Calidad aprobada: si habilitado/aplicable] --> G
    L[Logística confirmada: si habilitado/aplicable] --> G
    G -->|todas cumplidas| C[COMPLETADA]
    G -->|alguna pendiente| F[EN_FINALIZACION]
```

Un módulo deshabilitado nunca bloquea una OT. Habilitarlo tampoco convierte
todas sus reglas en obligatorias: la puerta debe declararse aplicable a la OT.

## Transiciones y capacidades

| Actual | Acción | Siguiente | Capacidad |
|---|---|---|---|
| — | Crear | `BORRADOR` | `orders.create` |
| `BORRADOR` | Enviar a preparación | `PREPARACION` | `orders.prepare` |
| `PREPARACION` | Liberar | `EN_EJECUCION` | `production.release` |
| `EN_EJECUCION` | Completar fabricación | `EN_FINALIZACION` | `production.complete` |
| `EN_FINALIZACION` | Confirmar puertas | `COMPLETADA` | `orders.complete` |
| `COMPLETADA` | Cerrar | `CERRADA` | `orders.close` |
| No terminal | Bloquear/desbloquear | Sin cambio | `orders.block` |
| No terminal | Cancelar | `CANCELADA` | `orders.cancel` |
| Terminal | Archivar | Estado + archivada | `orders.archive` |

## Correspondencia con el sistema actual

| Actual | Lectura provisional | Observación |
|---|---|---|
| `No Empezado` | `BORRADOR` o `PREPARACION` | No se puede distinguir sin más datos |
| `En Proceso` | `EN_EJECUCION` o `EN_FINALIZACION` | Tampoco distingue puertas pendientes |
| `Terminado` | `COMPLETADA` | No prueba cierre formal |
| `archivado=true` | archivada | Se conserva como condición separada |

La migración no debe mapear automáticamente las filas ambiguas sin reglas de
reconciliación y revisión.
