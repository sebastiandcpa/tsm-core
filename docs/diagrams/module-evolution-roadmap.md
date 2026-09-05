# Evolución de módulos — roadmap

> Status: ROADMAP · 2026-09-04 · **Sin fechas. Ordenado por dependencia.**
> Detalle: [`../product/TSM_CORE_PRODUCT_ROADMAP.md`](../product/TSM_CORE_PRODUCT_ROADMAP.md)

## 1. Las seis fases

```mermaid
flowchart LR
    F0["FASE 0<br/>Actual<br/><i>consulta fiable</i>"]
    F1["FASE 1<br/>Núcleo de producción<br/><b>qué se fabricó de verdad</b>"]
    F2["FASE 2<br/>Control de producción<br/><i>qué pasó y gobierno de la OT</i>"]
    F3["FASE 3<br/>Calidad + Almacén + Planeamiento<br/><i>el ciclo cierra</i>"]
    F4["FASE 4<br/>Ingeniería / Logística<br/><i>nada operativo fuera</i>"]
    F5["FASE 5<br/>Workspace documental<br/><i>¿puedo cerrar la OT?</i>"]

    F0 --> F1 --> F2 --> F3 --> F4 --> F5
```

> **Ninguna fase construye un módulo cuyos datos aún no existan.**
> **No hay fase de contabilidad, RRHH ni ERP. No la habrá.**

## 2. Qué módulo crece en cada fase

```mermaid
flowchart TB
    subgraph P0["FASE 0 — hoy"]
        A1["Orders ✅ consulta"]
        A2["Production Tracking ✅"]
        A3["Supply ✅"]
        A4["Reports ⚠️ parcial"]
        A5["Identity ✅"]
    end

    subgraph P1["FASE 1"]
        B1["Production Execution ⭐<br/>asignar · ejecutar · avanzar"]
    end

    subgraph P2["FASE 2"]
        C1["Orders · lifecycle"]
        C2["Manufacturing Structure<br/>rutas y revisiones de PL"]
        C3["Production Execution<br/>trazabilidad e incidencias"]
    end

    subgraph P3["FASE 3"]
        D1["Quality · nuevo"]
        D2["Dispatch · nuevo"]
        D3["Planning · nuevo"]
        D4["Supply · disponibilidad"]
    end

    subgraph P4["FASE 4"]
        E1["Engineering · nuevo"]
        E2["Logistics · servicios externos"]
    end

    subgraph P5["FASE 5"]
        G1["Documents · completitud"]
        G2["Integrations · Drive por ID"]
    end

    P0 --> P1 --> P2 --> P3 --> P4 --> P5
```

## 3. Coste, riesgo y migración por fase

| Fase | Migración BD | Riesgo técnico | Riesgo de alcance | Bloqueada por |
|---|---|---|---|---|
| **1** | **No** | **Bajo** — la lógica existe | Bajo | **TBD-14 / TBD-V3-06** |
| **2** | Sólo catálogo de permisos | Medio | Bajo | TBD-01, TBD-02, TBD-V3-02, TBD-V3-09 |
| **3** | **Sí** | Medio-alto | Medio | **TBD-11**, TBD-19 |
| **4** | **Sí** | Medio | **Alto** ⚠️ | TBD-V3-03 |
| **5** | **Sí** | Medio | **Alto** ⚠️ | TBD-V3-01, V3-04, V3-08 |

**Las fases 4 y 5 son donde el MES se convierte en ERP o en gestor documental si
nadie vigila.** Las fases 1 y 2 son de bajo riesgo de alcance porque están
íntegramente dentro del dominio de fabricación.

## 4. Por qué la Fase 1 va primero

```mermaid
flowchart LR
    subgraph WHY["Tres razones"]
        direction TB
        W1["1 · Es la única fase que<br/>cambia lo que TSM Core ES"]
        W2["2 · Es la de menor riesgo técnico:<br/>9 comandos ya escritos y probados<br/>cero migración"]
        W3["3 · Desbloquea todo lo demás:<br/>Calidad, Tareo, plan vs. real<br/>y readiness necesitan datos reales"]
    end
```

```mermaid
flowchart TB
    F1["FASE 1 · ejecución real"]
    Q["Calidad"]
    T["Tareo"]
    P["Plan vs. real"]
    D["Preparación de despacho"]
    TR["Trazabilidad"]

    F1 --> Q
    F1 --> T
    F1 --> P
    F1 --> D
    F1 --> TR

    NO["❌ Sin Fase 1, todos<br/>serían módulos alimentados<br/>con datos inventados"]
    Q -.-> NO
    T -.-> NO
    P -.-> NO
    D -.-> NO
```

## 5. La excepción que no espera a su fase

```mermaid
flowchart LR
    E["Guardar drive_folder_id<br/>en catalogo_ot"]
    F5["Formalmente: FASE 5"]
    NOW["Pero se adelanta"]
    R["Porque el riesgo tiene<br/>plazo externo:<br/>si el nuevo Drive se despliega<br/>antes, se rompen 2 funciones<br/>CURRENT"]

    E --> F5
    E --> NOW --> R
```

Una columna, un backfill, un cambio de resolución. **Coste mínimo, riesgo
evitado alto.**

## 6. Vista por capacidad

```mermaid
flowchart LR
    subgraph NOW["CURRENT"]
        N1["Consulta de OT y producción"]
        N2["Estado de suministro"]
        N3["Reporte fotográfico"]
        N4["Gestión de usuarios"]
    end

    subgraph NEXT["NEXT — Fases 1-2"]
        X1["Asignar · ejecutar · avanzar"]
        X2["Trazabilidad"]
        X3["Ciclo de vida de la OT"]
        X4["Rutas y revisiones de PL"]
        X5["Incidencias"]
        X6["Crear OT desde React"]
    end

    subgraph LATER["LATER — Fases 3-5"]
        L1["Calidad"]
        L2["Preparación de despacho"]
        L3["Planeamiento y plan vs. real"]
        L4["Tareo derivado"]
        L5["Revisión de plano vigente"]
        L6["Servicios externos"]
        L7["Completitud documental"]
        L8["Cierre operativo"]
    end

    subgraph OUT["OUT OF SCOPE"]
        O1["Contabilidad · Tesorería"]
        O2["Facturación · Cobranza"]
        O3["Nómina · RRHH"]
        O4["CRM"]
        O5["Compras ERP"]
        O6["Gestor documental genérico"]
    end

    NOW --> NEXT --> LATER
    LATER -.->|"nunca"| OUT
```

## 7. Cómo mejora el control de la OT en cada fase

| Fase | Antes | Después |
|---|---|---|
| **1** | «alguien escribió 12» | «Fulano fabricó 12 entre las 14:03 y las 16:47, sesión verificable» |
| **2** | «la OT dice *En Proceso*» | «la OT está `EN_EJECUCION`, transicionada por X el día Y, con historial completo» |
| **3** | «creo que está lista» | «liberada por Calidad, suministro completo, lista para despachar» |
| **4** | «¿con qué plano fabricamos?» | «revisión C, vigente desde el día Y» |
| **5** | «faltan papeles, hay que revisar Drive» | «Ingeniería 4/5 · Calidad 3/4 — falta el certificado de galvanizado» |

## 8. Lo que nunca aparece en este roadmap

```mermaid
flowchart TB
    X["❌ NO HAY FASE PARA:"]
    X --> X1["Contabilidad"]
    X --> X2["Tesorería y facturación"]
    X --> X3["Nómina y RRHH"]
    X --> X4["CRM y oportunidades"]
    X --> X5["Compras ERP · proveedores · precios"]
    X --> X6["Impuestos"]
    X --> X7["Gestor documental genérico"]
    X --> X8["Gestión de proyectos y obra"]
```

**Y no la habrá.** Esta sección existe para que un lector futuro —persona o
agente— no interprete el silencio como una fase pendiente.
