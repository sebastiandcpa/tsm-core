# OT como espacio de trabajo operativo digital

> Status: INFORMATION ARCHITECTURE · 2026-09-04
> Análisis y crítica: [`../product/OT_DIGITAL_WORKSPACE.md`](../product/OT_DIGITAL_WORKSPACE.md)
> **No es diseño visual.** No se rediseña CSS.

## 1. Los tres anillos

```mermaid
flowchart TB
    subgraph A1["ANILLO 1 — Núcleo operativo · TSM Core es dueño"]
        direction LR
        S1["Resumen"]
        S2["Alcance de fabricación"]
        S3["Producción"]
        S4["Abastecimiento"]
        S5["Planeamiento"]
        S6["Calidad"]
        S7["Despacho"]
        S8["Trazabilidad"]
    end

    subgraph A2["ANILLO 2 — Referencia · Drive es dueño"]
        direction LR
        R1["Documentos<br/>enlaces + completitud"]
        R2["Reportes"]
    end

    subgraph A3["ANILLO 3 — Excluido"]
        direction LR
        X1["Tesorería / Facturación"]
        X2["Contrato, OC, cotización"]
        X3["Montaje, memoria de cálculo, BOM"]
    end

    A1 --> A2
    A2 -.->|"nunca"| A3
```

## 2. Estado de cada sección

```mermaid
flowchart LR
    subgraph NOW["CURRENT"]
        N1["Resumen · parcial"]
        N2["Alcance de fabricación"]
        N3["Producción · sólo lectura"]
        N4["Abastecimiento"]
        N5["Reportes · parcial"]
    end

    subgraph P1["FASE 1-2"]
        F1["Producción · ejecución"]
        F2["Trazabilidad"]
    end

    subgraph P3["FASE 3"]
        G1["Calidad"]
        G2["Despacho"]
        G3["Planeamiento · plan vs. real"]
    end

    subgraph P5["FASE 5"]
        H1["Documentos · completitud"]
    end

    NOW --> P1 --> P3 --> P5
```

## 3. Qué responde cada sección

| Sección | Pregunta | Dato dueño | Estado |
|---|---|---|---|
| **Resumen** | ¿En qué estado está y qué la bloquea? | TSM | CURRENT parcial |
| **Alcance de fabricación** | ¿Qué hay que fabricar? | TSM | CURRENT |
| **Producción** | ¿Qué se fabricó, quién y cuándo? | TSM | lectura ✅ · ejecución ❌ |
| **Abastecimiento** | ¿Está el material? | TSM | CURRENT |
| **Planeamiento** | ¿Vamos en fecha? | TSM | ❌ Fase 3 |
| **Calidad** | ¿Está conforme y liberado? | TSM | ❌ Fase 3 |
| **Despacho** | ¿Está listo para salir? | TSM | ❌ Fase 3 |
| **Trazabilidad** | ¿Qué pasó exactamente? | TSM | ❌ Fase 2 |
| **Documentos** | ¿Puedo cerrar la OT? | **Drive** | ❌ Fase 5 |
| **Reportes** | ¿Qué le muestro al cliente? | TSM genera | CURRENT parcial |

## 4. Las cuatro correcciones a la propuesta original

```mermaid
flowchart LR
    subgraph PROP["Propuesta original — 12 secciones"]
        P1["Overview"]
        P2["Engineering references"]
        P3["Packing List"]
        P4["Components"]
        P5["Planning"]
        P6["Supply"]
        P7["Production"]
        P8["Quality"]
        P9["Dispatch"]
        P10["Reports"]
        P11["Documents"]
        P12["Audit / Traceability"]
    end

    subgraph FINAL["Adoptado — 10 secciones"]
        F1["Resumen"]
        F2["Alcance de fabricación"]
        F3["Producción"]
        F4["Abastecimiento"]
        F5["Planeamiento<br/>+ plan vs. real"]
        F6["Calidad"]
        F7["Despacho"]
        F8["Trazabilidad"]
        F9["Documentos"]
        F10["Reportes"]
    end

    P3 -->|"fusionar"| F2
    P4 -->|"fusionar"| F2
    P2 -->|"degradar a tarjeta<br/>de revisión vigente"| F2
    P5 -->|"ampliar"| F5
```

| # | Crítica | Corrección |
|---|---|---|
| 1 | La lista **calca las carpetas de Drive** — el workspace se volvería un visor de Drive | Las secciones siguen el **estado operativo**, no la estructura documental |
| 2 | Packing List y Components son **la misma pregunta** | Fusionadas en *Alcance de fabricación* |
| 3 | *Engineering references* no merece sección: la fabricación sólo necesita **qué revisión rige** | Degradada a una tarjeta |
| 4 | Falta **plan vs. real**, que el negocio pide explícitamente (Drive `01` fila 8) | Añadido dentro de Planeamiento |

## 5. Visibilidad por RBAC

```mermaid
flowchart LR
    subgraph ROLES["Rol"]
        direction TB
        R1["Producción Oficina"]
        R2["Producción Planta"]
        R3["Almacén"]
        R4["Calidad"]
        R5["PCP"]
        R6["Comercial"]
        R7["Administrador"]
    end

    subgraph SEC["Secciones visibles"]
        direction TB
        V1["Resumen · Alcance · Producción<br/>Abastecimiento · Reportes"]
        V2["Resumen · Alcance · Producción"]
        V3["Resumen · Abastecimiento · Despacho"]
        V4["Resumen · Producción · Calidad"]
        V5["Resumen · Producción · Planeamiento"]
        V6["Resumen"]
        V7["⚠️ ninguna — sin ot.view"]
    end

    R1 --> V1
    R2 --> V2
    R3 --> V3
    R4 --> V4
    R5 --> V5
    R6 --> V6
    R7 --> V7
```

**Regla:** una sección vacía por falta de permiso es peor que una sección
ausente.

### Dos incoherencias que este diseño destapa

| ID | Problema |
|---|---|
| **INC-01** | La navegación sólo condiciona por `users.manage`; el resto se muestra a todos, y el administrador recibe 403 en cinco secciones |
| **INC-10** | `audit.view` lo tiene **sólo** `administrador_sistema`, que **no tiene `ot.view`** y por tanto no puede abrir ninguna OT. La pestaña de Trazabilidad sería **inalcanzable para su único titular** |

## 6. Completitud documental — el anillo 2

```mermaid
flowchart LR
    subgraph DEF["Catálogo estático · ~35 definiciones"]
        D1["área · carpeta · nombre<br/>fase · obligatorio"]
    end

    subgraph REF["Por OT · ~35 referencias"]
        R1["drive_file_id<br/>estado: AUSENTE / PRESENTE"]
    end

    subgraph UI["Vista"]
        U1["Ingeniería 4/5<br/>Producción 1/1<br/>Calidad 3/4<br/>Despacho 2/3"]
    end

    DEF --> REF --> UI

    X["07. TESORERIA<br/>🚫 excluida del catálogo"]
```

**21 obligatorios de 39.** Excluyendo `07`, el catálogo del MES tendría **35
definiciones, 21 obligatorias** — y excluirla **no distorsiona el cálculo**,
porque ninguno de sus 4 documentos es obligatorio.

**No inventar el estado `APROBADO`.** Un archivo presente no significa documento
válido, y quién aprueba cada documento es una decisión de negocio sin evidencia.
→ TBD-V3-08.

## 7. Camino de migración

```mermaid
flowchart LR
    A["/production/orders/:id<br/><i>ya existe · 40% del workspace</i>"]
    B["+ ejecución<br/>Fase 1"]
    C["+ trazabilidad<br/>Fase 2"]
    D["+ calidad, despacho<br/>y planeamiento<br/>Fase 3"]
    E["+ documentos<br/>Fase 5"]

    A --> B --> C --> D --> E
```

**No hace falta crear una página nueva.** El workspace de producción actual ya
muestra identidad, KPIs, ruta, selector de Packing List y matriz
componente/proceso.

**Los pasos 1–3 no requieren ninguna migración de base de datos.** El esquema V5
ya soporta todo lo que muestran.

## 8. Lo que el workspace no hace

- No sube archivos — los enlaces abren Drive
- No previsualiza documentos genéricos
- No gestiona permisos de Drive — los gestionan los Grupos de Google
- No muestra información financiera — **ni un enlace**
- No sustituye a la vista por módulo: `/production`, `/warehouse` y `/orders`
  responden «todas las OT»; el workspace responde «esta OT»
