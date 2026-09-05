# Cadena de valor operativa de una OT (V3)

> Status: BUSINESS MODEL · 2026-09-04
> Evidencia: flujo macro, organigrama, matriz de carpetas y permisos, código.
> Alcance: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md)
>
> **Separa proceso de negocio de responsabilidad de TSM Core.** Que una etapa
> exista en la empresa no implica que el MES deba soportarla.

## 1. La cadena completa, con propiedad

```mermaid
flowchart LR
    subgraph OUT1["Antes del MES"]
        direction TB
        A1["Venta cerrada"]
        A2["Presupuesto aprobado"]
        A3["OT registrada<br/>en hoja maestra"]
    end

    subgraph CORE["TSM CORE — control operativo"]
        direction TB
        B1["Activar OT"]
        B2["Definir alcance<br/>Packing List + componentes"]
        B3["Definir ruta<br/>y versión"]
        B4["Programar<br/>fecha y prioridad"]
        B5["Abastecer<br/>estado por componente"]
        B6["Asignar trabajo"]
        B7["Ejecutar<br/>sesiones y eventos"]
        B8["Registrar avance<br/>físico"]
        B9["Inspeccionar<br/>y liberar"]
        B10["Preparar<br/>despacho"]
        B11["Cerrar OT<br/>operativamente"]
    end

    subgraph OUT2["Fuera del MES"]
        direction TB
        C1["Planos e ingeniería"]
        C2["Compras y proveedores"]
        C3["Dossier documental"]
        C4["Facturación y cobro"]
    end

    A1 --> A2 --> A3 --> B1
    B1 --> B2 --> B3 --> B4 --> B5 --> B6 --> B7 --> B8 --> B9 --> B10 --> B11
    C1 -.->|"insumo"| B2
    C2 -.->|"insumo"| B5
    B11 -.->|"cierre"| C3
    B11 -.->|"hito"| C4
```

Las flechas punteadas son **intercambios de información**, no control. TSM Core
no ejecuta lo que hay en `OUT1` ni en `OUT2`.

---

## 2. Las diez preguntas, respondidas

### 1 · ¿Cómo entra una OT al control operativo?

| | |
|---|---|
| **Negocio** | Comercial cierra la venta y registra la OT en la hoja maestra; un script crea el workspace de Drive |
| **TSM Core hoy** | **No participa.** Los endpoints de alta existen y ninguna pantalla los llama |
| **TSM Core objetivo** | UCT-OT-01 Activar OT · UCT-OT-02 lifecycle |
| **Decisión** | TBD-V3-02 |

### 2 · ¿Qué información se necesita antes de producir?

| Requisito | Dueño | ¿Lo tiene el MES? |
|---|---|---|
| Número de OT, cliente, alcance | EXT → TSM | ⚠️ copia |
| Planos de fabricación | Drive `02` | ❌ sólo referencia genérica |
| **Packing List / despiece** | Ingeniería *(negocio)* / Producción *(código)* | ✅ **con conflicto de propiedad** |
| Ruta de fabricación | TSM | ✅ sembrada, sin versionado expuesto |
| Fecha objetivo y prioridad | TSM | ⚠️ fecha sí, prioridad no |
| Materiales disponibles | TSM *(estado)* | ✅ por componente |

### 3 · ¿Qué aporta Ingeniería?

**Negocio:** planos de fabricación y montaje, memoria de cálculo, RM/BOM,
**Packing List**, control de revisiones. 4 de 6 obligatorios para el dossier.

**TSM Core:** sólo necesita **dos cosas** — el despiece a fabricar y **qué
revisión de plano rige**. Lo demás vive en Drive.

**Estado:** no existe rol de Ingeniería. → TBD-V3-03.

### 4 · ¿Qué aporta Planeamiento / PCP?

**Negocio:** cronograma de fabricación *(obligatorio)*, Gantt, **seguimiento de
avance vs. plan**.

**TSM Core:** fecha objetivo, prioridad y **plan vs. real** — esta última es la
única que **sólo el MES puede responder**, porque es el único con avance real.
El Gantt es herramienta de proyecto y queda fuera.

**Estado:** rol y permisos sembrados, cero superficie. PCP está dentro de
Producción en el organigrama → TBD-16.

### 5 · ¿Qué aporta Logística?

**Negocio:** compras, materiales, **servicios externos** y 4 certificados
obligatorios (materiales, arenado/granallado, galvanizado/pintura, pernería).

**TSM Core:** *si el material está* y *en qué estado está el servicio externo*.
**Nunca** OC, proveedor ni precio.

**Dato revelador:** tres de los cuatro certificados se generan en fase de
**Fabricación**, no de Compras. Son operativos.

### 6 · ¿Qué aporta Almacén?

**Negocio:** recibe, custodia, entrega a producción y prepara el despacho.

**TSM Core:** ✅ **es lo mejor cubierto hoy** — estado de suministro por
componente con bloqueo optimista y auditoría. La única mutación operativa
alcanzable desde React.

**Tensión:** los 7 estados cubren Compras, Almacén y Despacho bajo **un solo
permiso** que sólo tiene el rol `almacen`. → TBD-19.

### 7 · ¿Qué ejecuta Producción?

**Negocio:** fabrica siguiendo la ruta; registra avance, fotos, horas hombre y
no conformidades de planta.

**TSM Core objetivo:** asignar → ejecutar → registrar avance → trazar.

**Estado:** ❌ **la mayor brecha del sistema.** 18 de 19 comandos de dominio sin
superficie HTTP.

**Dato:** «Registro Fotográfico de Avance» es **obligatorio para el dossier** —
el reporte fotográfico produce un entregable contractual, no un extra.

### 8 · ¿Qué valida Calidad?

**Negocio:** ITP acordado con el cliente, inspección, liberación, dossier final
*(obligatorio)*.

**TSM Core objetivo:** inspección, no conformidad y liberación, **ancladas al
proceso `lib`** que ya existe en la ruta (orden 4 de 8, peso 6).

**Matiz revelado por la evidencia:** las **no conformidades de planta** son de
la carpeta `04. PRODUCCION`, no de Calidad. Calidad gobierna el **plan** y la
**compilación final**; la NC del día a día es de Producción.

### 9 · ¿Qué requiere Despacho?

**Negocio:** guías de remisión, actas de conformidad, registro fotográfico de
carga y **Packing List de despacho por embarque** — 3 de 4 obligatorios.

**TSM Core objetivo:** un estado de **preparación derivado** de avance +
calidad + suministro, y la confirmación de salida.

**Dato:** `des` ya existe como proceso de ruta con **peso 0**, deliberadamente
excluido del avance. El diseño ya distingue fabricar de despachar.

### 10 · ¿Qué cierra la OT operativa?

**Negocio:** Calidad compila el dossier, PM firma el acta, se envía al cliente y
**la carpeta pasa a sólo lectura**.

**TSM Core:** cierra la **fabricación**, no el proyecto. `catalogo_ot` ya
distingue `COMPLETADA` de `CERRADA` en su `CHECK` — **el esquema ya anticipó que
son dos momentos distintos**.

**Decisión:** TBD-V3-09.

---

## 3. Proceso de negocio vs. responsabilidad del MES

```mermaid
flowchart TB
    subgraph B["PROCESO DE NEGOCIO — 9 áreas, 39 carpetas"]
        direction LR
        BA["Comercial"] --- BB["Planeamiento"] --- BC["Ingeniería"] --- BD["Logística"]
        BE["Producción"] --- BF["Calidad"] --- BG["Almacén"] --- BH["Tesorería"] --- BI["Cierre"]
    end

    subgraph M["RESPONSABILIDAD DE TSM CORE"]
        direction LR
        MA["Estado y avance<br/>de fabricación"]
        MB["Quién ejecutó<br/>qué y cuándo"]
        MC["Conformidad<br/>y liberación"]
        MD["Disponibilidad<br/>de material"]
        ME["Listo para<br/>despachar"]
    end

    BB --> MA
    BC --> MA
    BE --> MA
    BE --> MB
    BF --> MC
    BD --> MD
    BG --> MD
    BG --> ME
    BA -.->|"sólo activa y consulta"| MA
    BH -.->|"frontera dura"| X["NO ENTRA"]
    BI -.->|"referencia"| ME
```

> **9 áreas de negocio se reducen a 5 responsabilidades del MES.** Ésa es la
> medida de cuánto de la empresa **no** pertenece al sistema.

---

## 4. Fases del negocio vs. estado de la OT

La matriz de Drive define once fases. Correspondencia con el `CHECK` de
`estado_operacional` que ya existe en la base de datos:

| Fase del negocio | Estado de la OT | Estado en TSM |
|---|---|---|
| Apertura | `BORRADOR` → `PREPARACION` | esquema ✅, servicio ❌ |
| Planificación | `PREPARACION` | ❌ |
| Ingeniería | `PREPARACION` | ❌ |
| Compras | `PREPARACION` | ⚠️ estado de suministro |
| **Fabricación** | **`EN_EJECUCION`** | ⚠️ consulta ✅, ejecución ❌ |
| Ejecución *(seguimiento)* | `EN_EJECUCION` | ✅ |
| Ingeniería-Despacho | `EN_FINALIZACION` | ❌ |
| Despacho | `EN_FINALIZACION` → `COMPLETADA` | ❌ |
| **Facturación** | — | **fuera del MES** |
| Cierre | `CERRADA` | ❌ |

**Los siete estados del `CHECK` cubren las fases operativas y ninguno
corresponde a Facturación.** El esquema ya trazó la frontera financiera.

---

## 5. Tres observaciones incómodas

1. **La OT no nace en el MES.** Nace en una hoja maestra, y eso dispara Drive.
   Mientras siga así, TSM Core refleja decisiones tomadas fuera.
2. **La etapa mejor cubierta por el software (Almacén) no es la etapa central
   del negocio (Producción).** El MES cubre bien lo periférico y mal lo nuclear.
3. **21 documentos obligatorios y el MES conoce 2.** No es un fallo —Drive es el
   sistema documental— pero sí explica por qué «¿puedo cerrar esta OT?» hoy sólo
   se responde contando carpetas a mano.
