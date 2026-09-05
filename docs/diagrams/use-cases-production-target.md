# Casos de uso — MES de producción objetivo (capa B)

> Status: TARGET · 2026-09-04 · **Nada de esto existe hoy para un usuario**
> Detalle: [`../product/USE_CASE_TARGET_MES.md`](../product/USE_CASE_TARGET_MES.md)
> Brechas: [`../architecture/CURRENT_TO_TARGET_GAPS.md`](../architecture/CURRENT_TO_TARGET_GAPS.md)
>
> **La capa más importante del modelo.** Es lo que separa un sistema de consulta
> de un MES de producción.

## 1. El MES mínimo coherente

```mermaid
flowchart LR
    CT(("Coordinador<br/>de Taller"))
    PE(("Personal<br/>Operativo"))
    PO(("Producción<br/>Oficina"))

    subgraph MIN["TSM CORE — mínimo coherente"]
        direction TB
        U1("Asignar trabajo a personal")
        U2("Ejecutar el trabajo asignado")
        U3("Registrar avance físico")
        U4("Consultar la trazabilidad de una OT")
        U5("Transicionar el estado de la OT")
    end

    CT --- U1
    PE --- U2
    PE --- U3
    PO --- U4
    PO --- U5
    CT --- U4
```

**Con estos cinco casos, el sistema pasa de «sabemos lo que alguien tecleó» a
«sabemos lo que realmente se fabricó, quién y cuándo».**

Los cuatro primeros **ya tienen la lógica escrita**; el quinto **ya tiene el
esquema listo**.

## 2. Capa B completa

```mermaid
flowchart LR
    CT(("Coordinador<br/>de Taller"))
    PE(("Personal<br/>Operativo"))
    PO(("Producción<br/>Oficina"))
    PCP(("PCP"))
    AL(("Almacén"))
    QA(("Calidad"))

    subgraph B["TSM CORE — capa B objetivo"]
        direction TB

        subgraph BOT["Ciclo de vida"]
            T1("Activar una OT en el MES")
            T2("Transicionar el estado operativo")
            T3("Cerrar operativamente la OT")
        end

        subgraph BST["Estructura de fabricación"]
            T4("Publicar revisión inmutable de Packing List")
            T5("Consultar revisión vigente e historial")
            T6("Definir, versionar y publicar una ruta")
        end

        subgraph BEX["Ejecución"]
            T7("Asignar trabajo")
            T8("Consultar el trabajo asignado")
            T9("Ejecutar el trabajo asignado")
            T10("Registrar avance físico")
            T11("Ajustar avance con motivo")
            T12("Gestionar una incidencia")
        end

        subgraph BCT["Control"]
            T13("Consultar la trazabilidad de una OT")
            T14("Registrar evidencia fotográfica")
        end

        subgraph BQD["Cierre operativo"]
            T15("Registrar una inspección")
            T16("Registrar una no conformidad")
            T17("Liberar fabricación")
            T18("Consultar disponibilidad para fabricar")
            T19("Consultar preparación de despacho")
        end
    end

    PO --- T1
    PO --- T2
    PO --- T3
    PO --- T4
    PO --- T5
    PO --- T6
    PO --- T11
    PO --- T13
    CT --- T7
    CT --- T11
    PE --- T8
    PE --- T9
    PE --- T10
    PE --- T12
    PE --- T14
    PCP --- T5
    PCP --- T13
    AL --- T18
    AL --- T19
    QA --- T15
    QA --- T16
    QA --- T17

    T16 -.->|"«extend»"| T15
```

**Un solo `<<extend>>` en todo el modelo:** *Registrar una no conformidad*
extiende *Registrar una inspección*, porque sólo ocurre cuando el resultado es
no conforme.

## 3. El ciclo de ejecución — un caso, cuatro operaciones

```mermaid
stateDiagram-v2
    [*] --> Asignada: assign
    Asignada --> EnCurso: open_session
    EnCurso --> Pausada: pause_session
    Pausada --> EnCurso: resume_session
    EnCurso --> Cerrada: close_session
    EnCurso --> Anulada: annul_session
    Cerrada --> [*]
    Anulada --> [*]

    note right of EnCurso
        record_progress puede
        ocurrir varias veces
        mientras la sesión vive
    end note
```

**Iniciar, pausar, reanudar y finalizar son pasos de un flujo, no cuatro casos
de uso.** El diagrama de casos muestra uno; el catálogo conserva los
identificadores finos porque mapean 1:1 con métodos ya implementados.

## 4. Estado del dominio: escrito y sin exponer

```mermaid
flowchart LR
    subgraph SVC["ProductionExecutionService — 11 comandos"]
        direction TB
        S1["assign ✅"]
        S2["finish_assignment ✅"]
        S3["open_session ✅"]
        S4["pause_session ✅"]
        S5["resume_session ✅"]
        S6["close_session ✅"]
        S7["annul_session ✅"]
        S8["record_progress ✅"]
        S9["complete_process ✅"]
        S10["adjust_progress ✅"]
        S11["capture_retrospective ✅"]
    end

    subgraph HTTP["Superficie HTTP"]
        H1["1 de 11"]
    end

    subgraph UI["Pantallas React"]
        R1["0 de 11"]
    end

    SVC -->|"sólo capture_retrospective"| HTTP
    HTTP -->|"ninguna"| UI
```

Sumando `ProductionIncidentService` (3) y `ProductionRouteService` (5):
**18 de 19 comandos de dominio no tienen ninguna superficie HTTP.**

> **La Fase 1 es trabajo de adaptador, no de dominio.** Nueve comandos escritos,
> con transacciones, idempotencia y restricciones de BD, esperando un endpoint.

## 5. Garantías que el esquema ya impone

```mermaid
flowchart TB
    subgraph DB["Restricciones ya en la base de datos"]
        direction TB
        C1["UNIQUE(componente_id, proceso_id)<br/>una combinación = una fila de avance"]
        C2["UNIQUE(idempotency_key)<br/>reintentos seguros"]
        C3["Índice de sesión no terminal<br/>impide dos sesiones abiertas"]
        C4["Índice de asignación activa<br/>impide dos responsables"]
        C5["CHECK de 7 estados operativos<br/>+ CHECK de cancelación completa"]
        C6["version para bloqueo optimista"]
    end
```

**Las reglas de dominio más importantes ya son imposibles de violar**, aunque el
código lo intentara. Es la razón por la que exponer la ejecución es de riesgo
técnico bajo.

## 6. Dependencias entre casos

```mermaid
flowchart TB
    T4("Publicar revisión de PL")
    T6("Definir y publicar ruta")
    T7("Asignar trabajo")
    T9("Ejecutar trabajo")
    T10("Registrar avance")
    T13("Trazabilidad")
    T15("Inspeccionar")
    T17("Liberar")
    T19("Preparación de despacho")
    T2("Transicionar estado de OT")
    T3("Cerrar OT")
    TAR("Tareo — diferido")

    T4 --> T7
    T6 --> T7
    T7 --> T9 --> T10
    T10 --> T13
    T10 --> T15 --> T17
    T10 --> TAR
    T17 --> T19
    T2 --> T17
    T2 --> T19
    T19 --> T3
```

**Regla que se deduce del grafo:** construir Calidad, Tareo, plan vs. real o
readiness de despacho **antes** de `T9`/`T10` produce módulos sin datos reales
que los alimenten — es decir, módulos que sólo pueden demostrarse con datos
inventados.

## 7. Reglas de dominio que la implementación debe respetar

| Regla | Estado |
|---|---|
| Assignment ≠ WorkSession ≠ ProductionEvent ≠ Tareo | 4 tablas distintas ✅ |
| Una combinación componente/proceso = **una** fila de avance | `UNIQUE` en BD ✅ |
| Cambiar de responsable **no** implica proceso completado — la asignación previa se cierra como `CANCELADA` | implementado ✅ |
| El avance no puede exceder la cantidad requerida | implementado ✅ |
| Una incidencia **no** bloquea la OT automáticamente | implementado ✅ |
| La producción retrospectiva **no** crea `WorkSession` ni retrofecha `PROCESS_STARTED` | implementado ✅ |
| Personal inactivo conserva historial pero **no** recibe asignaciones nuevas | implementado ✅ |
| Contenedor de PL ≠ revisión · Excel ≠ revisión | esquema ✅, uso ❌ |
| Una revisión nueva **no** rompe las referencias históricas | **⚠️ documentada, no forzada en código** |

La última es la que hay que hacer cumplir al exponer las revisiones de Packing
List: hoy la importación **sobrescribe** `componentes_ot`, lo que con historial
productivo real destruiría trazabilidad.

## 8. La decisión que bloquea todo esto

```mermaid
flowchart LR
    Q["TBD-14 / TBD-V3-06<br/>¿Puede el operario<br/>iniciar su propio trabajo?"]
    A["a) Autoservicio<br/>permiso production.execute<br/>tiempos reales"]
    B["b) Mediado por supervisor<br/>ningún permiso nuevo<br/>tiempos declarados"]
    C["c) Mixto ⭐<br/>operario inicia y pausa<br/>supervisor cierra y valida"]

    Q --> A
    Q --> B
    Q --> C
```

`produccion_planta` es **íntegramente de lectura**. Exponer los endpoints sin
resolver esto dejaría al operario sin poder llamarlos.

**Es la única decisión que bloquea la siguiente misión de implementación.**
