# Flujo de Calidad — objetivo

> **2026-09-05 — sigue siendo objetivo:** el flujo conceptual incluye inspección
> aprobada/observada/rechazada, NC, retrabajo, reinspección y liberación. No se
> implementa una tabla de inspección ni se descuenta avance sin decidir sujeto,
> momento y tratamiento de retrabajo (TBD-11). `lib` es anclaje existente, no
> prueba de conformidad. La incidencia de producción ahora se registra/revisa/
> resuelve, pero NO equivale a NC ni libera calidad. No afirmar que QA deba
> esperar necesariamente sesiones en tiempo real: evidencia retrospectiva real
> también puede sustentar inspección, una vez acordado su contrato.

> Status: TARGET · 2026-09-04 · **Bloqueado por TBD-11**
> Casos: [`../product/USE_CASE_TARGET_MES.md`](../product/USE_CASE_TARGET_MES.md) §6
> **No implementar antes de decidir el momento de la inspección.**

## 1. El anclaje que ya existe

```mermaid
flowchart LR
    H["hab<br/>Habilitado<br/>peso 12"]
    A["arm<br/>Armado<br/>peso 24"]
    S["sol<br/>Soldadura<br/>peso 28"]
    L["lim<br/>Limpieza<br/>peso 12"]
    LIB["lib<br/>LIBERACIÓN<br/>peso 6"]
    G["gal<br/>Galvanizado<br/>peso 6"]
    P["pin<br/>Pintado<br/>peso 6"]
    D["des<br/>Despacho<br/>peso 0"]

    H --> A --> S --> L --> LIB --> G --> D
    LIB --> P --> D
```

**`lib` = Liberación es el proceso 4 de 8**, presente en **ambas** rutas
sembradas (`GALVANIZADO` y `PINTADO`), con peso 6 y avance propio.

**Implicación de diseño:** el módulo de Calidad **debe anclarse a `lib`**, no
inventar un anclaje nuevo. Duplicar el concepto crearía dos verdades sobre la
liberación del mismo elemento.

**Corroboración independiente:** `COMING_MODULES` describe el módulo de Calidad
como dependiente de «**Liberación por proceso**».

## 2. La pregunta que bloquea el módulo — TBD-11

```mermaid
flowchart TB
    Q["¿Cuándo inspecciona Calidad?"]

    A["a) DURANTE la fabricación"]
    B["b) AL FINAL"]
    C["c) AMBOS"]

    Q --> A
    Q --> B
    Q --> C

    A --> A1["Ancla: avance_elemento_proceso<br/>Cola por proceso<br/>Puede bloquear el paso siguiente"]
    B --> B1["Ancla: OT o revisión de PL<br/>Cola por OT<br/>Hito previo al despacho"]
    C --> C1["Dos entidades de inspección<br/>o una con tipo<br/>La opción más cara"]
```

**Evidencia disponible:** `lib` está en la **posición 4 de 8**, después de
Limpieza y **antes** de Galvanizado/Arenado. Es decir, **a mitad de ruta, no al
final**. Apunta a la opción (a), sin cerrarla: un paso de ruta con avance y peso
**no es un registro de inspección**.

**Evidencia adicional en contra de cerrarla sola:** la matriz de Drive tiene un
**Plan de Inspección y Ensayos (ITP)** acordado con el cliente, fase
«Ingeniería-Fabricación». Si el ITP define puntos de inspección por proyecto, el
momento puede **variar por OT** — lo que empujaría hacia (c).

## 3. Flujo objetivo

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE: proceso completado
    PENDIENTE --> EN_INSPECCION: inspector toma el elemento
    EN_INSPECCION --> CONFORME: resultado conforme
    EN_INSPECCION --> NO_CONFORME: resultado no conforme
    CONFORME --> LIBERADO: liberar
    NO_CONFORME --> EN_RETRABAJO: devolver a producción
    EN_RETRABAJO --> PENDIENTE: retrabajo terminado
    LIBERADO --> [*]

    note right of NO_CONFORME
        ⚠️ ¿Qué pasa con el
        avance ya registrado?
        SIN DECIDIR
    end note

    note right of LIBERADO
        Requiere UCT-OT-02
        para que "etapa siguiente"
        signifique algo
    end note
```

**Este diagrama es una propuesta, no un diseño aprobado.** Los estados y
transiciones dependen de TBD-11.

## 4. Casos de uso

```mermaid
flowchart LR
    IC(("Inspector<br/>de Calidad"))
    RC(("Responsable<br/>de Calidad"))

    subgraph QA["TSM CORE — Calidad, NO CONSTRUIDA"]
        direction TB
        Q1("Consultar fabricación pendiente de inspección")
        Q2("Registrar una inspección de calidad")
        Q3("Registrar una no conformidad")
        Q4("Liberar fabricación")
        Q5("Devolver fabricación a producción")
        Q6("Consultar completitud del dossier")
    end

    IC --- Q1
    IC --- Q2
    RC --- Q4
    RC --- Q5
    RC --- Q6

    Q3 -.->|"«extend»"| Q2
```

| Caso | Permiso previsto | ¿Sembrado? |
|---|---|---|
| Q1 Consultar cola de inspección | `quality.view` | ✅ |
| Q2 Registrar inspección | `quality.inspect` | ✅ |
| Q3 Registrar no conformidad | `quality.inspect` | ✅ |
| Q4 Liberar fabricación | `quality.release` | ✅ |
| Q5 Devolver a producción | por definir | ❌ |
| Q6 Completitud del dossier | `quality.view` | ✅ |

**Cuatro permisos ya sembrados que hoy no desbloquean nada.**

## 5. El reparto de responsabilidad que la evidencia revela

```mermaid
flowchart LR
    subgraph PROD["04. PRODUCCIÓN — dueño Producción"]
        P1["No Conformidades de Producción<br/><i>NC detectadas en planta<br/>y su tratamiento</i>"]
    end

    subgraph QUAL["05. CALIDAD — dueño Calidad"]
        Q1["Plan de Inspección y Ensayos<br/>ITP GENERAL"]
        Q2["Dossier de Calidad Final<br/><b>obligatorio</b>"]
    end

    subgraph CLOSE["08. CIERRE — dueño Calidad / PM"]
        C1["Dossier completo al cliente"]
    end

    PROD -.->|"alimenta"| QUAL
    QUAL --> CLOSE
```

**Hallazgo:** las **no conformidades de planta pertenecen a Producción**, no a
Calidad. Calidad gobierna el **plan** (ITP) y la **compilación final** (dossier);
la NC del día a día la detecta y trata Producción.

**Consecuencia para el modelo:** `UCT-EXE-06 Gestionar incidencia` (Producción) y
`Q3 Registrar no conformidad` (Calidad) **no son el mismo caso** — y hoy sólo el
primero tiene servicio y tabla (`ProductionIncidentService`,
`incidencias_produccion`).

## 6. El área existe y está dotada

```mermaid
flowchart TB
    subgraph ORG["Organigrama"]
        O1["Jefe de Calidad"]
        O2["Inspector de Calidad"]
        O3["Asistente de Calidad"]
    end

    subgraph ACT["Actores del modelo"]
        A1["Responsable de Calidad"]
        A2["Inspector de Calidad"]
        A3["❌ sin caso propio"]
    end

    O1 --> A1
    O2 --> A2
    O3 --> A3
```

**Tres personas reales.** Eso **sube la prioridad del módulo, no su estado**:
sin endpoints, servicios, tablas ni pantallas, sigue siendo FUTURE. Un área
dotada no convierte en CURRENT lo que el software no implementa.

**El Asistente de Calidad no recibe actor propio:** no tiene caso de uso
diferenciado y sólo añadiría una burbuja.

## 7. Dependencias

```mermaid
flowchart TB
    F1["Fase 1<br/>ejecución real"]
    F2["UCT-OT-02<br/>lifecycle"]
    Q1["Consultar pendientes<br/>de inspección"]
    Q2["Registrar inspección"]
    Q4["Liberar fabricación"]
    Q6["Completitud del dossier"]
    D["Preparación de despacho"]

    F1 --> Q1 --> Q2 --> Q4 --> D
    F2 --> Q4
    Q4 --> Q6
```

**Calidad no puede existir antes que la Fase 1.** Sin ejecución real de
producción no hay fabricación que inspeccionar: la cola estaría vacía, o se
poblaría con datos inventados.

## 8. El retrabajo — por qué no se modela todavía

`Q5 Devolver fabricación a producción` toca **avance productivo ya
registrado**, y no hay regla de negocio decidida sobre qué ocurre con él:

- ¿se descuenta el avance registrado?
- ¿se conserva y se añade un proceso de retrabajo a la ruta?
- ¿se anulan las sesiones de trabajo asociadas?
- ¿el retrabajo consume tiempo que se imputa al mismo proceso o a uno nuevo?

**Implementar Q5 sin resolver esto corrompería datos de producción reales.**
Primero la regla, después el código.

## 9. Lo que este módulo no hará

- **No compila el dossier.** Calcula completitud; el archivo se arma en Drive.
- **No gestiona el ITP.** Es un documento acordado con el cliente y vive en
  Drive `05`.
- **No emite certificados.** Los certificados de material, galvanizado, pintura
  y pernería son de **Logística/Compras** (carpeta `03`) y viven en Drive.
- **No crea métricas ni gráficos de calidad.** Sin datos reales, serían
  ficticios.
