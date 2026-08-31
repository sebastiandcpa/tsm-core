# TSM Core — Secuencia: preparar Producción

## Propósito

Mostrar cómo una revisión aprobada se materializa en componentes, pasos y avances antes de asignar personas.

## Alcance

CORE V5.4–V5.6. No crea sesiones de trabajo.

```mermaid
sequenceDiagram
    participant REV as PackingListRevision
    participant PREP as Production Preparation Service
    participant ROUTE as Published Route Version
    participant DB as PostgreSQL
    actor SUP as Supervisor

    PREP->>REV: Leer ítems inmutables
    REV-->>PREP: Ítems FABRICACION
    PREP->>DB: Crear/actualizar ProductionComponents
    SUP->>PREP: Seleccionar versión de ruta PUBLICADA
    PREP->>ROUTE: Verificar actual, pasos y pesos
    ROUTE-->>PREP: RouteSteps ordenados
    PREP->>DB: Asignar ruta_version_id a componentes
    loop por componente y paso aplicable
      PREP->>DB: Crear ProcessProgress
    end
    SUP->>PREP: Asignar personal
    PREP->>DB: Crear Assignment PENDIENTE o ACTIVA
    DB-->>SUP: Producción preparada
    Note over PREP,DB: No se crea WorkSession hasta que el operador inicia
```

## Regla de versión

Cada componente ejecuta una versión publicada concreta; cambios posteriores de la ruta generan otra versión y no reescriben la historia.
