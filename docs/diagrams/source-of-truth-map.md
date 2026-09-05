# Mapa de fuente de verdad

> Status: TARGET MODEL · 2026-09-04
> Detalle completo: [`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md)

## 1. Los tres dueños

```mermaid
flowchart TB
    subgraph T["TSM CORE — verdad operativa"]
        direction TB
        T1["Estado y ciclo de vida de la OT"]
        T2["Packing List y componentes"]
        T3["Rutas y versiones"]
        T4["Asignaciones · sesiones · eventos"]
        T5["Avance físico"]
        T6["Estado de calidad"]
        T7["Estado de suministro"]
        T8["Preparación de despacho"]
        T9["Referencias de documento"]
        T10["Auditoría operativa"]
    end

    subgraph D["GOOGLE DRIVE — verdad documental"]
        direction TB
        D1["Planos y sus revisiones"]
        D2["Certificados de material y servicio"]
        D3["Guías y actas firmadas"]
        D4["Fotos"]
        D5["Dossier y as-built"]
        D6["Contrato y OC del cliente"]
    end

    subgraph E["EXTERNO — fuera del MES"]
        direction TB
        E1["Número de OT · origen"]
        E2["Facturas y cobros"]
        E3["Órdenes de compra y precios"]
        E4["Nómina"]
    end

    T9 -.->|"drive_file_id"| D
    E1 -.->|"hoy"| T1
```

## 2. Conceptos clave y su dueño

```mermaid
flowchart LR
    subgraph TSM["TSM CORE"]
        direction TB
        A1["Ciclo de vida de la OT"]
        A2["Packing List / componentes"]
        A3["Ruta de fabricación"]
        A4["ProductionEvent"]
        A5["Horas trabajadas · derivadas"]
        A6["Estado de suministro"]
        A7["Estado de calidad"]
    end

    subgraph DRIVE["GOOGLE DRIVE"]
        direction TB
        B1["Planos"]
        B2["Revisiones de plano"]
        B3["Certificados de material"]
        B4["Evidencia fotográfica"]
        B5["Certificados de calidad"]
        B6["Guía de despacho"]
    end

    subgraph EXT["EXTERNO"]
        direction TB
        C1["Número de OT · TBD"]
        C2["Nombre del cliente · TBD"]
        C3["Factura 🚫"]
        C4["Pago 🚫"]
    end
```

| Concepto | Dueño | Nota |
|---|---|---|
| Número de OT | **EXT → TSM** *(TBD-V3-02)* | Hoy nace en una hoja maestra |
| Nombre del cliente | EXT → TSM | Copia en `catalogo_ot.cliente` |
| **Ciclo de vida de producción** | **TSM** | Sin discusión posible |
| Packing List | **TSM** | ⚠️ conflicto de propiedad con Ingeniería |
| Ruta de fabricación | **TSM** | |
| ProductionEvent | **TSM** | Sólo el MES puede saberlo |
| **Horas trabajadas** | **TSM (derivadas)** | De `sesiones_personal_proceso`. **Nunca a nómina** |
| Planos | **DRIVE** | TSM guarda referencia |
| **Revisiones de plano** | **DRIVE** | TSM guarda **cuál rige para fabricar** |
| Certificados de material | **DRIVE** | Dueño **Logística/Compras**, 4 obligatorios |
| Evidencia fotográfica | **DRIVE** *(TSM ref)* | **Obligatorio para el dossier** |
| Certificados de calidad | **DRIVE** | TSM calcula completitud |
| Guía de despacho | **DRIVE** *(TSM ref)* | **Operativa, no financiera** |
| **Factura** | **EXT** | 🚫 frontera dura |
| **Pago** | **EXT** | 🚫 frontera dura |

## 3. La distinción que hay que saber hacer

```mermaid
flowchart TB
    Q["¿El documento describe<br/>la FABRICACIÓN o el DINERO?"]
    F["Fabricación"]
    M["Dinero"]

    Q --> F
    Q --> M

    F --> F1["Guía de remisión ✅"]
    F --> F2["Acta de conformidad ✅"]
    F --> F3["Certificado de galvanizado ✅"]
    F --> F4["Registro fotográfico ✅"]

    M --> M1["Factura por esa guía 🚫"]
    M --> M2["Comprobante de cobro 🚫"]
    M --> M3["Valorización 🚫"]
    M --> M4["Adicional de obra 🚫"]
```

> **No es «documento del cliente sí / no».** Guía de remisión y factura por esa
> misma remisión están en anillos opuestos.

## 4. Dónde vive cada cosa hoy vs. objetivo

```mermaid
flowchart LR
    subgraph HOY["HOY"]
        direction TB
        H1["OT nace en hoja maestra"]
        H2["Estado = texto libre"]
        H3["Avance = celda editada"]
        H4["2 documentos por OT"]
        H5["Carpeta resuelta POR NOMBRE"]
    end

    subgraph TGT["OBJETIVO"]
        direction TB
        G1["OT activada en TSM · TBD-V3-02"]
        G2["Máquina de 7 estados"]
        G3["Avance = evento con autor y sesión"]
        G4["~35 referencias + completitud"]
        G5["Carpeta resuelta POR ID"]
    end

    H1 --> G1
    H2 --> G2
    H3 --> G3
    H4 --> G4
    H5 --> G5
```

## 5. Reglas permanentes

```mermaid
flowchart TB
    R1["1 · El archivo vive en Drive. SIEMPRE"]
    R2["2 · El estado operativo vive en TSM Core. SIEMPRE"]
    R3["3 · Lo financiero no entra, ni como referencia"]
    R4["4 · Ante conflicto, gana el dueño"]
    R5["5 · Un dato copiado es deuda:<br/>necesita regla de sincronización o divergirá"]
    R6["6 · Referenciar por ID, nunca por nombre"]
```

## 6. Datos duplicados hoy — deuda a vigilar

| Dato | Copias | Riesgo |
|---|---|---|
| Número de OT | hoja maestra + `catalogo_ot` + nombre de carpeta en Drive | **Tres copias, ninguna regla de sincronización.** Es la causa del riesgo de convención de nombre |
| Nombre del cliente | hoja maestra + `catalogo_ot` + nombre de carpeta | Divergencia silenciosa |
| Packing List | Excel + `componentes_ot` + carpeta `02` de Drive | Excel ≠ revisión, ya establecido |
| Fotos | Drive + `fotos_seguimiento` | ✅ bien resuelto: la referencia es `drive_file_id` con `UNIQUE(ot_id, drive_file_id)` |

**La cuarta fila es el modelo a imitar**: una copia que es sólo referencia, con
unicidad garantizada. Las tres primeras deberían converger hacia ese patrón.
