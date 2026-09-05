# Flujo de información operativa

> Status: TARGET · 2026-09-04
> Límites de módulo: [`../architecture/MES_DOMAIN_BOUNDARIES.md`](../architecture/MES_DOMAIN_BOUNDARIES.md)
> Estados de suministro y despacho: ver §4 y §5

## 1. De dónde viene y adónde va la información de una OT

```mermaid
flowchart LR
    subgraph IN["ENTRA al MES"]
        direction TB
        I1["Identidad de la OT<br/><i>hoja maestra</i>"]
        I2["Despiece / Packing List<br/><i>Ingeniería</i>"]
        I3["Revisión de plano vigente<br/><i>Ingeniería</i>"]
        I4["Disponibilidad de material<br/><i>Compras / Almacén</i>"]
        I5["Fecha objetivo y prioridad<br/><i>PCP</i>"]
    end

    subgraph CORE["TSM CORE genera"]
        direction TB
        C1["Asignaciones"]
        C2["Sesiones de trabajo"]
        C3["Eventos de producción"]
        C4["Avance físico"]
        C5["Estado de calidad"]
        C6["Preparación de despacho"]
        C7["Trazabilidad"]
    end

    subgraph OUT["SALE del MES"]
        direction TB
        O1["Reporte fotográfico<br/><i>dossier obligatorio</i>"]
        O2["Reporte de avance"]
        O3["Plan vs. real"]
        O4["Completitud del dossier"]
        O5["Estado para Comercial"]
    end

    IN --> CORE --> OUT
```

## 2. Ciclo del evento de producción

```mermaid
sequenceDiagram
    autonumber
    participant PE as Personal Operativo
    participant EX as Production Execution
    participant EV as eventos_produccion
    participant TR as Production Tracking
    participant QA as Quality
    participant DI as Dispatch

    PE->>EX: iniciar trabajo
    EX->>EV: PROCESS_STARTED
    PE->>EX: registrar avance
    EX->>EV: PRODUCTION_PROGRESS_RECORDED
    PE->>EX: finalizar proceso
    EX->>EV: PROCESS_COMPLETED

    EV-->>TR: proyecta avance agregado
    EV-->>QA: alimenta cola de inspección
    QA-->>DI: liberación
    DI-->>DI: calcula readiness
```

**`eventos_produccion` ya es una tabla de eventos real**, con
`UNIQUE(idempotency_key)` e índices por `(ot_id, fecha_hora)` y
`(avance_id, fecha_hora)`. **Los eventos no hay que inventarlos: hay que leerlos
y publicarlos.**

## 3. Quién produce y quién consume

```mermaid
flowchart LR
    O["Orders"]
    MS["Manufacturing<br/>Structure"]
    PX["Production<br/>Execution"]
    PT["Production<br/>Tracking"]
    S["Supply"]
    Q["Quality"]
    D["Dispatch"]
    PL["Planning"]
    R["Reports"]
    DOC["Documents"]

    O -->|"OTActivated"| MS
    O -->|"OTActivated"| PL
    O -->|"OTActivated"| DOC
    MS -->|"PackingListRevisionPublished"| PX
    MS -->|"RouteVersionPublished"| PX
    MS -->|"PackingListRevisionPublished"| S
    PX -->|"ProgressRecorded"| PT
    PX -->|"ProgressRecorded"| PL
    PX -->|"ProcessCompleted"| Q
    PX -->|"ProcessCompleted"| D
    PX -->|"ProcessCompleted"| O
    S -->|"SupplyStateChanged"| PT
    S -->|"SupplyStateChanged"| D
    Q -->|"QualityReleased"| D
    Q -->|"QualityReleased"| O
    D -->|"DispatchConfirmed"| O
    PT --> R
```

**Regla:** las dependencias apuntan hacia el núcleo. **Production Execution no
sabe que existe Reports.**

## 4. Estado de suministro — un campo, tres responsabilidades

```mermaid
stateDiagram-v2
    [*] --> Pendiente
    Pendiente --> NoRequerido: no aplica
    Pendiente --> NoComprado
    NoComprado --> EnCompra
    EnCompra --> Comprado
    Comprado --> EnAlmacen
    EnAlmacen --> Despachado
    NoRequerido --> [*]
    Despachado --> [*]

    note right of EnCompra
        COMPRAS
        (Costos y Presupuestos)
    end note

    note right of EnAlmacen
        ALMACÉN
        (Logística)
    end note

    note right of Despachado
        DESPACHO
        (Logística)
    end note
```

**Los siete estados están gobernados por un único permiso,
`warehouse.movements.create`, que sólo tiene el rol `almacen`.**

**Consecuencia verificable:** el rol `logistica` **no** lo tiene, así que quien
organizacionalmente es dueño de Despacho **no puede marcar un componente como
`Despachado`**. Y quien hace Compras tampoco puede mover los tres primeros
estados. → TBD-19.

## 5. Preparación de despacho — derivada, no declarada

```mermaid
flowchart LR
    A["Avance productivo<br/>100% de procesos<br/>excepto des"]
    B["Liberación de calidad"]
    C["Estado de suministro"]
    R["Preparación de despacho"]

    A --> R
    B --> R
    C -.->|"TBD-V3-07<br/>¿es requisito?"| R
```

**`des` (Despacho) es proceso de ruta con peso 0**, deliberadamente excluido del
cálculo de avance. **El diseño ya distingue fabricar de despachar.**

**Complicación conocida:** el negocio despacha **por embarque** («packing list
final por guía/embarque»), así que el readiness puede no ser por OT sino por
embarque. → TBD-V3-03 y TBD-V3-07.

## 6. Información que entra al MES sin ser dueño

```mermaid
flowchart TB
    subgraph REF["Referencias — el MES guarda estado, no el artefacto"]
        direction TB
        R1["Revisión de plano vigente<br/>→ número + drive_file_id"]
        R2["Certificado de material<br/>→ presente / ausente"]
        R3["Certificado de servicio externo<br/>→ presente / ausente"]
        R4["Guía de despacho<br/>→ referencia"]
        R5["Foto de avance<br/>→ drive_file_id"]
    end

    subgraph NEVER["Nunca entra"]
        direction TB
        N1["El archivo"]
        N2["Precio, proveedor, OC"]
        N3["Factura, cobro, pago"]
    end
```

## 7. Qué información se pierde hoy

```mermaid
flowchart LR
    subgraph LOST["Se pierde — no queda registro"]
        direction TB
        L1["Quién fabricó cada proceso"]
        L2["Cuándo empezó y terminó realmente"]
        L3["Cuánto tiempo tomó"]
        L4["Por qué se pausó"]
        L5["Qué incidencias hubo"]
        L6["Qué revisión de plano se usó"]
        L7["Quién liberó y cuándo"]
    end

    F1["FASE 1"] -->|"recupera"| L1
    F1 -->|"recupera"| L2
    F1 -->|"recupera"| L3
    F1 -->|"recupera"| L4
    F2["FASE 2"] -->|"recupera"| L5
    F3["FASE 3"] -->|"recupera"| L7
    F4["FASE 4"] -->|"recupera"| L6
```

**Siete piezas de información operativa que hoy sólo existen en la memoria de
las personas.** La Fase 1 recupera cuatro de las siete.

## 8. Consultas que el modelo debe responder barato

| Consulta | Soporte hoy | Necesita |
|---|---|---|
| «OT atrasadas» | ✅ | — |
| «Avance de la OT X» | ✅ | — |
| «Componentes pendientes de galvanizado» | ✅ | — |
| «Buscar por marca de componente» | ✅ | — |
| «Historial completo de la OT X» | ✅ índices listos | leer los eventos |
| «Qué hizo el operario Y esta semana» | ⚠️ | índice por persona y fecha |
| «OT listas para despachar» | ❌ | readiness derivado |
| «Documentos faltantes de la OT X» | ❌ | catálogo de definiciones |

Las carencias marcadas son **índices y lecturas que se añaden cuando la consulta
exista**, no ahora. Añadir un índice es barato; cambiar una clave primaria no.
