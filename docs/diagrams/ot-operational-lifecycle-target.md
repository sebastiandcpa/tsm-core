# Ciclo de vida operativo de la OT — actual vs. objetivo

> Status: CURRENT + TARGET, claramente separados · 2026-09-04
> **No se inventa ninguna transición.** Donde falta decisión, se marca TBD.
> Decisiones: [`../product/PRODUCT_OWNER_DECISIONS_V3.md`](../product/PRODUCT_OWNER_DECISIONS_V3.md)

## 1. CURRENT — lo que existe hoy

```mermaid
stateDiagram-v2
    [*] --> EnProceso
    EnProceso --> Terminado
    EnProceso --> Anulado
    Terminado --> [*]
    Anulado --> [*]

    note right of EnProceso
        catalogo_ot.estado
        texto libre
        3 valores permitidos
        por el controlador
        sin servicio de transición
        sin eventos
    end note
```

**No hay máquina de estados.** Hay una columna de texto que el controlador
valida contra tres valores. Cualquiera con `ot.edit` puede escribir cualquiera
de ellos, en cualquier orden, sin registro.

## 2. El esquema ya tiene la máquina objetivo

Hallazgo verificado en `backend/models/catalogo_ot.py`, no supuesto:

```sql
CHECK (estado_operacional IS NULL OR estado_operacional IN
  ('BORRADOR','PREPARACION','EN_EJECUCION','EN_FINALIZACION',
   'COMPLETADA','CERRADA','CANCELADA'))

CHECK ((estado_operacional = 'CANCELADA'
        AND motivo_cancelacion IS NOT NULL
        AND cancelada_por_nombre IS NOT NULL
        AND fecha_cancelacion IS NOT NULL)
    OR (estado_operacional IS DISTINCT FROM 'CANCELADA'
        AND motivo_cancelacion IS NULL AND cancelada_por_id IS NULL
        AND cancelada_por_nombre IS NULL AND fecha_cancelacion IS NULL))
```

> **Los siete estados y la integridad de la cancelación ya están garantizados
> por la base de datos.** Falta el servicio de transiciones, los endpoints, la
> UI y **seis claves de permiso**. Es una brecha de superficie, no de esquema.
>
> Los registros V4 se dejan en `NULL` deliberadamente, para no inventar una
> equivalencia con el `estado` de texto libre.

## 3. TARGET — la máquina objetivo

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: activar OT

    BORRADOR --> PREPARACION: preparar
    BORRADOR --> CANCELADA: cancelar

    PREPARACION --> EN_EJECUCION: liberar a producción
    PREPARACION --> CANCELADA: cancelar

    EN_EJECUCION --> EN_FINALIZACION: fabricación terminada
    EN_EJECUCION --> CANCELADA: cancelar

    EN_FINALIZACION --> COMPLETADA: despacho confirmado
    EN_FINALIZACION --> CANCELADA: cancelar

    COMPLETADA --> CERRADA: cierre operativo
    COMPLETADA --> CANCELADA: TBD-01

    CERRADA --> [*]
    CANCELADA --> [*]

    note right of BORRADOR
        ¿Quién activa?  TBD-V3-02
        ¿Nace aquí o en
        la hoja maestra?
    end note

    note right of EN_EJECUCION
        Requiere Packing List
        y ruta publicadas
    end note

    note right of COMPLETADA
        COMPLETADA ≠ CERRADA
        el esquema ya los
        distingue
        ¿quién cierra? TBD-V3-09
    end note
```

## 4. Qué significa cada estado

| Estado | Significado operativo | Quién transiciona | Permiso *(no existe)* |
|---|---|---|---|
| `BORRADOR` | La OT existe; el alcance aún no está fijado | TBD-V3-02 | `orders.create` |
| `PREPARACION` | Packing List y ruta en definición; abastecimiento en curso | Producción Oficina | `orders.prepare` ❌ |
| `EN_EJECUCION` | Hay fabricación en curso | Producción Oficina | `production.release` ❌ |
| `EN_FINALIZACION` | Fabricación terminada; liberación y preparación de despacho | Calidad / Producción | `orders.complete` ❌ |
| `COMPLETADA` | Despacho confirmado; la fabricación terminó | Despacho | `orders.complete` ❌ |
| `CERRADA` | Cierre operativo; la OT sale de control | TBD-V3-09 | `orders.close` ❌ |
| `CANCELADA` | Terminal, con motivo y responsable **obligatorios** | TBD-06 | `orders.cancel` ❌ |

**Ninguno de los seis permisos existe entre los 44 sembrados.** Es la brecha
RBAC que acompaña a G-03.

## 5. Correspondencia con las fases del negocio

```mermaid
flowchart LR
    subgraph BIZ["Fases de la matriz de Drive"]
        direction TB
        B1["Apertura"]
        B2["Planificación"]
        B3["Ingeniería"]
        B4["Compras"]
        B5["Fabricación"]
        B6["Despacho"]
        B7["Facturación"]
        B8["Cierre"]
    end

    subgraph OT["Estado de la OT"]
        direction TB
        O1["BORRADOR"]
        O2["PREPARACION"]
        O3["EN_EJECUCION"]
        O4["EN_FINALIZACION"]
        O5["COMPLETADA"]
        O6["CERRADA"]
    end

    B1 --> O1
    B2 --> O2
    B3 --> O2
    B4 --> O2
    B5 --> O3
    B6 --> O4
    B6 --> O5
    B8 --> O6
    B7 -.->|"🚫 fuera del MES"| X["sin estado"]
```

**Los siete estados cubren las fases operativas y ninguno corresponde a
Facturación.** El esquema ya trazó la frontera financiera.

## 6. Transiciones deliberadamente NO modeladas

| Transición | Por qué no |
|---|---|
| `CERRADA → EN_EJECUCION` (reapertura) | Sin decisión de negocio. Reabrir una OT cerrada afecta al dossier ya entregado |
| `COMPLETADA → CANCELADA` | **TBD-01** — el diagrama congelado del Operating Model y su prosa se contradicen |
| Un estado `BLOQUEADA` | El permiso `orders.block` se nombra en la documentación y **no está** en el catálogo. Y una incidencia **no** bloquea la OT automáticamente |
| `EN_EJECUCION → PREPARACION` (retroceso) | Con avance registrado, retroceder plantea qué pasa con ese avance. Misma familia de problema que el retrabajo de Calidad |
| Estados de facturación o cobro | Frontera dura |

**Se marcan como no modeladas en vez de inventarlas.** Un diagrama que muestre
una transición que nadie decidió es peor que un hueco visible.

## 7. Qué dispara cada transición

```mermaid
flowchart TB
    E1["Packing List publicado"] --> T1["BORRADOR → PREPARACION"]
    E2["Ruta publicada +<br/>abastecimiento suficiente"] --> T2["PREPARACION → EN_EJECUCION"]
    E3["Todos los procesos<br/>completados"] --> T3["EN_EJECUCION → EN_FINALIZACION"]
    E4["Liberación de calidad +<br/>despacho confirmado"] --> T4["EN_FINALIZACION → COMPLETADA"]
    E5["Dossier completo +<br/>acta firmada"] --> T5["COMPLETADA → CERRADA"]
```

**Pregunta abierta transversal:** ¿las transiciones son **automáticas** al
cumplirse la condición, o **explícitas** por acción de una persona?

- Automáticas: menos fricción, más difícil de auditar y de explicar.
- Explícitas: trazabilidad clara, riesgo de OT olvidadas en un estado.

**Recomendación técnica:** derivadas **sugeridas** pero **confirmadas** por una
persona con permiso. El evento queda con autor, que es lo que un MES necesita.
→ extiende TBD-02.

## 8. Bloqueos para implementar esto

| Bloqueo | Tipo |
|---|---|
| 6 claves de permiso inexistentes | Técnico — migración de catálogo |
| `WorkOrderLifecycleService` | Técnico — servicio nuevo |
| TBD-V3-02 ¿dónde nace la OT? | **Producto** |
| TBD-V3-09 ¿quién cierra? | **Producto** |
| TBD-01 ¿se puede cancelar una `COMPLETADA`? | **Producto** |
| TBD-02 ¿auto-encadenar `BORRADOR → PREPARACION`? | **Producto** |
| Fase 1 completada | **Secuencia** — sin ejecución real, `EN_EJECUCION` no significa nada verificable |

**El esquema no es un bloqueo.** Ya está listo.
