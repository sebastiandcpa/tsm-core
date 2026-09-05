# Diagrama de casos de uso — TSM Core CURRENT

> Status: CURRENT · Verificado contra código: 2026-09-04
> Detalle por caso: [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md)
> Matriz completa: [`../product/ACTOR_USE_CASE_MATRIX.md`](../product/ACTOR_USE_CASE_MATRIX.md)
> Criterios y descartes: [`../product/USE_CASE_ANALYSIS.md`](../product/USE_CASE_ANALYSIS.md)
>
> Diagramas históricos que **no** se borran y que este sustituye como
> autoridad: [`use-cases.md`](use-cases.md),
> [`TSM_CORE_USE_CASES.md`](TSM_CORE_USE_CASES.md).

## Convención de notación

Mermaid no tiene notación UML de casos de uso. Se aproxima así, de forma
consistente en los seis diagramas:

| Elemento UML | Representación aquí |
|---|---|
| Frontera del sistema | `subgraph TSM CORE` |
| Actor | nodo circular `((Actor))`, **siempre fuera** de la frontera |
| Caso de uso | nodo redondeado `(Verbo + objeto)` **dentro** de la frontera |
| Asociación actor↔caso | **línea abierta `---`, sin punta de flecha** |
| `<<include>>` / `<<extend>>` | flecha punteada etiquetada — **sólo** donde está justificado |
| Generalización de actores | flecha hueca desde el hijo al padre |

**Ninguna línea de asociación representa secuencia temporal.**

---

## 1. Vista general CURRENT

Sólo funcionalidad alcanzable hoy por un usuario desde la SPA React.

```mermaid
flowchart LR
    U(("Usuario TSM Core"))
    PO(("Producción Oficina"))
    PP(("Producción Planta"))
    WH(("Almacén"))
    CO(("Consulta<br/>Planeamiento · Logística<br/>Calidad · Comercial<br/>Gerencia · Administración"))
    AD(("Administrador<br/>del Sistema"))

    subgraph TSM["TSM CORE"]
        direction TB
        A1("Iniciar sesión")
        A2("Cerrar sesión")
        A3("Gestionar perfil propio")
        D1("Consultar el dashboard operacional")
        O1("Consultar el catálogo de OT")
        O2("Consultar el detalle de una OT")
        P1("Consultar la cola de ejecución de producción")
        P2("Consultar el workspace de producción de una OT")
        P3("Consultar el seguimiento de producción")
        W1("Consultar el abastecimiento de una OT")
        W2("Cambiar el estado de suministro de un componente")
        R1("Consultar el catálogo de reportes")
        R2("Generar el reporte fotográfico de una OT")
        S1("Gestionar usuarios")
    end

    U --- A1
    U --- A2
    U --- A3

    PO --- D1
    PO --- O1
    PO --- O2
    PO --- P1
    PO --- P2
    PO --- P3
    PO --- W1
    PO --- R1
    PO --- R2

    PP --- D1
    PP --- O1
    PP --- O2
    PP --- P1
    PP --- P2
    PP --- P3
    PP --- R1

    WH --- D1
    WH --- O1
    WH --- O2
    WH --- P3
    WH --- W1
    WH --- W2
    WH --- R1

    CO --- D1
    CO --- O1
    CO --- O2
    CO --- P3
    CO --- R1

    AD --- S1

    PO -.-> U
    PP -.-> U
    WH -.-> U
    CO -.-> U
    AD -.-> U
```

### Lectura del diagrama

- Las cinco flechas punteadas hacia `Usuario TSM Core` son la **única
  generalización de actores** del modelo. Evitan repetir Iniciar sesión,
  Cerrar sesión y Gestionar perfil propio cinco veces.
- **`Administrador del Sistema` toca un solo caso operativo.** No es un
  descuido: `administrador_sistema` no tiene `ot.view`, así que recibe 403 en
  Dashboard, Órdenes, Producción, Almacén y Reportes. Verificado en
  `backend/utils/rbac_catalog.py` y en los decoradores de
  `backend/controllers/api_v1_controller.py`.
- **`Cambiar el estado de suministro de un componente` es la única mutación de
  datos operativos** de todo el diagrama. Junto con `Gestionar usuarios`, son
  los dos únicos casos que escriben algo.
- **No hay ningún `<<include>>` ni `<<extend>>`.** No es una omisión: no se
  encontró ninguna relación que los justifique. Ver los descartes explícitos en
  el análisis §7.

---

## 2. Lo que el diagrama deliberadamente **no** muestra

| Omitido | Por qué |
|---|---|
| `Consultar la sesión actual` (`GET /api/v1/auth/me`) | Su actor primario es la propia SPA, no una persona. Registrado en el catálogo, fuera del diagrama para no ensuciarlo. |
| Los 15 casos **LEGACY-ONLY** | Existen en el backend y **ningún usuario puede alcanzarlos** por la interfaz. Presentarlos aquí daría una imagen falsa del producto. Están en [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md) §B. |
| Los 4 tipos de reporte «Próximamente» | Son placeholders honestos en la UI, no capacidades. |
| Todo lo FUTURE/BLOCKED | Ver [`use-cases-production-future.md`](use-cases-production-future.md) y [`use-cases-quality-future.md`](use-cases-quality-future.md). |

## 3. Advertencia de uso

Este diagrama es la imagen **completa y honesta** de lo que TSM Core ofrece
hoy a un usuario. La unión de este diagrama con los de futuro **no** describe
el producto actual: la diferencia entre ambos es exactamente el trabajo
pendiente antes de un despliegue de producción.
