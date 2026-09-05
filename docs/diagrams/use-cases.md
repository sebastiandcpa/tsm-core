# Use Cases — CURRENT vs. INTENDED

> **Superseded (2026-09-04) — kept for history.** The use-case authority is
> now the six UML diagrams starting at
> [`use-cases-current.md`](use-cases-current.md), which model an explicit
> system boundary, use association lines without arrowheads, and cover the
> **LEGACY-ONLY** surface this file omits entirely. Two known inaccuracies
> below: it shows `Administrador` reaching more than `Gestionar usuarios`
> (that role has no `ot.view` and gets 403 elsewhere), and it treats the
> Warehouse/Production actors more coarsely than the roles actually allow.
>
> Status: MIXED, two diagrams, not merged · Verified: 2026-09-04. Full
> per-case detail: [`../product/USE_CASE_CATALOG.md`](../product/USE_CASE_CATALOG.md)
> (the use-case authority). Mermaid has no native UML use-case notation —
> these are flowchart approximations grouped by actor.

## CURRENT SYSTEM USE CASES (real UI + real API today)

```mermaid
flowchart LR
    ADMIN((Administrador))
    SUP((Supervisor Producción))
    WH((Almacén))
    VIEW((Consulta / Gerencia))
    ANY((Cualquier usuario))

    subgraph AUTHM[Auth]
      UCA1[Login/Logout]
      UCA2[Consultar sesión]
    end
    subgraph ORDM[Orders]
      UC1[Consultar catálogo OT]
      UC2[Ver detalle OT]
    end
    subgraph PRODM[Production - solo lectura]
      UC3[Consultar cola de ejecución]
      UC4[Consultar workspace de OT]
      UC5[Consultar seguimiento]
    end
    subgraph WHM[Warehouse]
      UC6[Consultar suministros]
      UC7[Cambiar estado de suministro]
    end
    subgraph RPTM[Reports]
      UC8[Generar reporte fotográfico]
    end
    subgraph USRM[Users/Profile]
      UC9[Gestionar usuarios]
      UC10[Editar perfil propio]
    end

    ANY --> UCA1
    ANY --> UCA2
    ANY --> UC1
    ANY --> UC2
    SUP --> UC3
    SUP --> UC4
    SUP --> UC5
    WH --> UC6
    WH --> UC7
    ANY --> UC8
    ADMIN --> UC9
    ANY --> UC10
    VIEW --> UC1
    VIEW --> UC5
```

## INTENDED PRODUCTION USE CASES (designed, not reachable today)

```mermaid
flowchart LR
    SUP((Supervisor Producción))
    OP((Operador))

    subgraph BLOCKED[Production execution - BLOCKED]
      UC11[Asignar personal]
      UC12[Iniciar/pausar/reanudar sesión]
      UC13[Registrar avance]
      UC14[Finalizar proceso]
      UC15[Ajustar avance con motivo]
      UC16[Reportar/resolver incidencia]
    end
    subgraph BLOCKED2[Configuration - BLOCKED]
      UC17[Definir/versionar/publicar ruta]
      UC18[Importar y publicar revisión PL]
    end
    subgraph FUTURE1[OT lifecycle - INTENDED]
      UC19[Transicionar estado de OT]
    end
    subgraph FUTURE2[Warehouse V5.7 - FUTURE]
      UC20[Crear requerimiento formal]
      UC21[Registrar entrega parcial]
    end

    SUP --> UC11
    SUP --> UC17
    SUP --> UC18
    SUP --> UC19
    OP --> UC12
    OP --> UC13
    OP --> UC14
    SUP --> UC15
    OP --> UC16
    SUP --> UC16
```

The gap between these two diagrams — not their union — is the accurate
picture of the product today. Do not present the second diagram's
capabilities as available in any onboarding or demo material.
