# Ejecución de producción — actual vs. objetivo

> **Actualización 2026-09-05:** el flujo CURRENT ahora tiene API + React dentro
> de Producción para los permisos existentes de Oficina: asignación → inicio →
> pausa/reanudación → cantidad → cierre/finalización, más ajustes e incidencias.
> Los diagramas del 04-09 siguientes describen el baseline y el objetivo, no la
> exposición actual. Asignar no cancela automáticamente al responsable anterior:
> primero cerrar sesión y finalizar asignación. Cerrar sesión se audita en
> BitacoraOT, no crea PROCESS_COMPLETED. Reintentos/relaciones fueron corregidos
> y probados; no estaban garantizados por UNIQUE. Operario autoservicio sigue
> TBD-14/V3-06. Contratos actuales: [DOMAIN_MODEL](../architecture/DOMAIN_MODEL.md).

> Status: CURRENT + TARGET · 2026-09-04
> Casos: [`../product/USE_CASE_TARGET_MES.md`](../product/USE_CASE_TARGET_MES.md) §3
> Brechas: [`../architecture/CURRENT_TO_TARGET_GAPS.md`](../architecture/CURRENT_TO_TARGET_GAPS.md)

## 1. CURRENT — cómo se registra el avance hoy

```mermaid
flowchart LR
    U["Producción Oficina"] -->|"cliente HTTP<br/>sin UI"| E1["POST /api/produccion/actualizar_celda"]
    E1 --> P["avance_elemento_proceso<br/>cantidad_completada"]

    U -->|"cliente HTTP<br/>sin UI"| E2["PUT .../ejecucion-retrospectiva"]
    E2 --> S["ProductionExecutionService<br/>capture_retrospective_execution"]
    S --> P
    S --> EV["eventos_produccion<br/>PRODUCTION_ADJUSTED"]

    P -.-> RM["read models<br/>tracking · dashboard"]
```

**Características del modelo actual:**

| | |
|---|---|
| Autor del avance | el usuario que edita, no quien fabricó |
| Momento real de la fabricación | **desconocido** |
| Tiempo trabajado | **desconocido** |
| Quién ejecutó cada proceso | **desconocido** salvo por la vía retrospectiva |
| Superficie React | **ninguna** — ambas rutas son legacy sin UI |

> El sistema sabe **qué se declaró**, no **qué se hizo**.

## 2. TARGET — el flujo objetivo

```mermaid
sequenceDiagram
    autonumber
    participant CT as Coordinador de Taller
    participant PE as Personal Operativo
    participant API as /api/v1/production
    participant SVC as ProductionExecutionService
    participant DB as PostgreSQL

    CT->>API: asignar personal a componente/proceso
    API->>SVC: assign(progress_id, personnel_id, rol)
    SVC->>DB: AsignacionPersonalProceso
    Note over SVC,DB: si había RESPONSABLE previo,<br/>se cierra como CANCELADA

    PE->>API: consultar mi trabajo asignado
    API-->>PE: lista de asignaciones activas

    PE->>API: iniciar trabajo (idempotency_key)
    API->>SVC: open_session(...)
    SVC->>DB: SesionPersonalProceso + evento PROCESS_STARTED
    Note over SVC,DB: una sola transacción

    PE->>API: registrar avance (delta)
    API->>SVC: record_progress(delta)
    SVC->>DB: avance + evento PRODUCTION_PROGRESS_RECORDED

    PE->>API: finalizar trabajo
    API->>SVC: close_session(...)
    SVC->>DB: cierre de sesión + evento
```

## 3. Máquina de estados de la WorkSession

```mermaid
stateDiagram-v2
    [*] --> ABIERTA: open_session
    ABIERTA --> PAUSADA: pause_session
    PAUSADA --> ABIERTA: resume_session
    ABIERTA --> CERRADA: close_session
    ABIERTA --> ANULADA: annul_session
    PAUSADA --> CERRADA: close_session
    PAUSADA --> ANULADA: annul_session
    CERRADA --> [*]
    ANULADA --> [*]

    note right of ABIERTA
        Índice de sesión no terminal
        por asignación: impide dos
        sesiones abiertas a la vez
    end note

    note right of ANULADA
        Para sesiones abiertas
        por error. NO borra:
        deja rastro
    end note
```

**Estado: implementada al completo en el servicio, con cero exposición HTTP.**

## 4. Qué gana el sistema con este cambio

```mermaid
flowchart LR
    subgraph HOY["Hoy — celda editada"]
        H1["cantidad_completada = 12"]
    end

    subgraph TGT["Objetivo — hecho verificable"]
        T1["cantidad_completada = 12"]
        T2["por: persona identificada"]
        T3["cuándo: 14:03 – 16:47"]
        T4["sesión: id verificable"]
        T5["evento: append-only"]
        T6["idempotente ante reintentos"]
    end

    HOY -->|"Fase 1"| TGT
```

**Y lo que se desbloquea aguas abajo:** Tareo derivado, plan vs. real,
productividad por proceso, cola de inspección de calidad y readiness de
despacho. **Ninguno es posible sin datos de ejecución reales.**

## 5. El estado del dominio

```mermaid
flowchart TB
    subgraph S["Servicios de dominio — 19 comandos"]
        direction LR
        S1["ProductionExecutionService<br/>11 comandos"]
        S2["ProductionIncidentService<br/>3 comandos"]
        S3["ProductionRouteService<br/>5 comandos"]
    end

    subgraph H["Superficie HTTP"]
        H1["1 comando<br/>capture_retrospective_execution"]
    end

    subgraph R["Pantallas React"]
        R1["0 comandos"]
    end

    S --> H --> R
```

> **18 de 19 comandos de dominio sin superficie HTTP.** Ésa es, en una cifra, la
> brecha entre el producto actual y el MES objetivo.

## 6. Garantías ya implementadas — verificadas, no supuestas

| Garantía | Mecanismo | Dónde |
|---|---|---|
| Sesión y evento en una transacción | `open_session` crea ambos atómicamente | servicio |
| Reintentos seguros | `idempotency_key` con `UNIQUE` de BD | esquema |
| Una combinación componente/proceso = **una** fila de avance | `UNIQUE(componente_id, proceso_id)` | esquema |
| No dos sesiones abiertas por asignación | índice de sesión no terminal | esquema |
| No dos responsables activos | índice de asignación activa | esquema |
| Cambiar responsable **no** completa el proceso | asignación previa → `CANCELADA` | servicio |
| El avance no excede la cantidad requerida | validación | servicio |
| La retrospectiva **no** fabrica historia | no crea `WorkSession`, no retrofecha `PROCESS_STARTED` | servicio |
| Personal inactivo conserva historial, no recibe asignaciones | validación | servicio |

**La Fase 1 es trabajo de adaptador, no de dominio.** Es simultáneamente la de
mayor valor de producto y la de menor riesgo técnico.

## 7. Modelo de captura — la decisión bloqueante

```mermaid
flowchart TB
    Q["¿Quién opera la sesión?"]

    A["a) Autoservicio<br/>terminal de planta"]
    B["b) Mediado<br/>escritorio del supervisor"]
    C["c) Mixto ⭐<br/>operario inicia y pausa<br/>supervisor cierra y valida"]

    Q --> A
    Q --> B
    Q --> C

    A --> A1["permiso production.execute nuevo<br/>tiempos reales · fidelidad alta"]
    B --> B1["ningún permiso nuevo<br/>tiempos declarados · fidelidad media"]
    C --> C1["permiso acotado<br/>fidelidad alta + control"]
```

`produccion_planta` es **íntegramente de lectura**; `production.edit` sólo lo
tiene `produccion_oficina`. **Exponer los endpoints sin resolver esto dejaría al
operario sin poder llamarlos.**

→ TBD-14 / TBD-V3-06. **Es la única decisión que bloquea la Fase 1.**

## 8. Riesgo que aparece justo después de la Fase 1

```mermaid
flowchart LR
    F1["Fase 1<br/>existe ejecución real"]
    RISK["⚠️ POST /api/produccion/importar<br/>sobrescribe componentes_ot"]
    LOSS["Una reimportación<br/>destruye avance,<br/>sesiones y eventos<br/>ya registrados"]
    FIX["Publicar revisiones<br/>preservando identidad<br/>de componente"]

    F1 --> RISK --> LOSS
    RISK -.->|"mitigación · Fase 2"| FIX
```

**Hoy la reimportación destructiva no duele porque no hay ejecución.** En cuanto
la haya, pasa de deuda teórica a riesgo de pérdida de datos operativos.

**Regla que hay que hacer cumplir en código, no sólo documentar:** una revisión
nueva puede superseder a otra, pero **las referencias históricas de producción y
almacén deben permanecer intactas**.

## 9. Lo que no cambia

- **Assignment ≠ WorkSession ≠ ProductionEvent ≠ Tareo.** Cuatro conceptos,
  cuatro tablas.
- **Varias personas participan mediante asignaciones**; nunca se duplican
  componentes ni filas de avance por trabajador.
- **La producción retrospectiva sigue existiendo** para lo trabajado antes de que
  el sistema pudiera seguirlo, y sigue sin fabricar marcas de tiempo históricas.
- **Una incidencia no bloquea la OT** automáticamente.
