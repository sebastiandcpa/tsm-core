# Integración con Google Drive — concepto

> Status: CONCEPTUAL · 2026-09-04 · **No se implementa nada**
> Arquitectura: [`../architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md`](../architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md)
> Fuente de verdad: [`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md)

## 1. La separación

```mermaid
flowchart LR
    subgraph T["TSM CORE — verdad OPERATIVA"]
        direction TB
        T1["Identidad y ciclo de vida de la OT"]
        T2["Packing List y componentes"]
        T3["Asignaciones · sesiones · eventos"]
        T4["Avance físico"]
        T5["Estado de calidad y suministro"]
        T6["Referencias de documento"]
        T7["Auditoría operativa"]
    end

    subgraph D["GOOGLE DRIVE — verdad DOCUMENTAL"]
        direction TB
        D1["Planos y revisiones"]
        D2["Certificados"]
        D3["Documentos firmados"]
        D4["Fotos"]
        D5["Dossier y as-built"]
        D6["Permisos por Grupos de Google"]
    end

    T6 -.->|"drive_file_id<br/>drive_folder_id"| D
```

**TSM Core nunca almacena bytes.** Drive nunca sabe si un proceso está completo.

## 2. Lo que ya existe — y su fragilidad

```mermaid
flowchart TB
    subgraph OK["Ya implementado"]
        A1["Cuenta de servicio de Drive ✅"]
        A2["documentos_seguimiento.drive_file_id ✅"]
        A3["documentos_seguimiento.drive_folder_id ✅"]
        A4["fotos_seguimiento.drive_file_id ✅"]
        A5["Listado de subcarpetas por nombre ✅"]
    end

    subgraph WEAK["Fragilidad"]
        B1["⚠️ La carpeta de la OT se resuelve POR NOMBRE"]
        B2["⚠️ Sólo 2 categorías: planos, otros"]
        B3["❌ No se almacena el folderId de la OT"]
    end
```

> **El patrón de integración ya está probado.** Lo que falta no es la técnica:
> es el **anclaje estable** y la **generalización**.

## 3. Riesgo inmediato — colisión de convenciones

```mermaid
flowchart LR
    subgraph NOW["TSM Core busca"]
        N1["OT_2026-096"]
    end

    subgraph BIZ["El negocio propone"]
        N2["OT-2026-109 - Metales del Sur SAC -<br/>Estructura Nave Industrial"]
    end

    subgraph RESULT["Si se despliega el nuevo Drive primero"]
        R1["🔴 Reporte fotográfico:<br/>galería vacía"]
        R2["🔴 Documentos de seguimiento:<br/>carpeta no encontrada"]
    end

    NOW -->|"incompatible"| RESULT
    BIZ -->|"incompatible"| RESULT
```

**Agravante:** el reporte fotográfico produce «Registro Fotográfico de Avance»,
**documento obligatorio del dossier**. El fallo no sería cosmético.

**Mitigación:** almacenar `drive_folder_id` en `catalogo_ot` y resolver por ID.
Una columna, un backfill, un cambio de resolución. **Es el cambio de mejor
relación valor/coste de todo el modelo.**

## 4. Ciclo de vida propuesto

```mermaid
sequenceDiagram
    autonumber
    participant C as Comercial
    participant HM as Hoja maestra / ERP
    participant GAS as Apps Script
    participant D as Google Drive
    participant T as TSM Core

    C->>HM: registra la OT
    HM->>GAS: trigger onEdit
    GAS->>D: crea raíz + 9 áreas + subcarpetas
    GAS->>D: aplica permisos a Grupos de Google
    Note over GAS,D: 07 se crea restringida
    GAS-->>T: notifica OT activada + folderId
    T->>T: guarda drive_folder_id
    Note over T: TSM Core NO guarda el ID de 07
```

**Nota sobre el orden real:** hoy el paso 1 ocurre en una hoja maestra externa,
**no** en TSM Core → TBD-V3-02.

## 5. Tres opciones de propiedad

```mermaid
flowchart TB
    subgraph O1["Opción 1 — Apps Script es dueño"]
        A1["✅ ya diseñado por el negocio"]
        A2["✅ Grupos de Google nativos"]
        A3["❌ lógica fuera del repositorio"]
        A4["❌ TSM se entera tarde o nunca"]
    end

    subgraph O2["Opción 2 — TSM llama a la API de Drive"]
        B1["✅ una sola fuente de verdad"]
        B2["✅ versionado y pruebas"]
        B3["❌ gestionar Grupos desde backend"]
        B4["❌ si Drive falla, ¿no se crea la OT?"]
    end

    subgraph O3["Opción 3 — Híbrida ⭐"]
        C1["Apps Script crea y permisiona"]
        C2["TSM Core recibe y guarda el folderId"]
        C3["✅ elimina el riesgo sin tocar el proceso"]
    end
```

| Horizonte | Opción | Razón |
|---|---|---|
| **AHORA** | **3**, y aun así lo primero es **sólo guardar el `folderId`** | Elimina el riesgo de §3 sin tocar el proceso que el negocio ya diseñó |
| **MÁS ADELANTE** | **3, invirtiendo el disparador** | Cuando la OT nazca en TSM Core, que sea TSM quien avise al script |
| **Nunca por defecto** | **2** | Gestionar Grupos de Google desde el backend es un dominio entero sin valor de fabricación |

**Punto clave:** incluso la opción mínima —guardar el `folderId` que ya existe—
captura la mayor parte del beneficio. **No hace falta decidir la integración
completa para eliminar el riesgo.**

## 6. La frontera financiera, aplicada

```mermaid
flowchart LR
    subgraph M["Mapa que TSM Core puede conocer"]
        direction TB
        F1["01. PLANEAMIENTO"]
        F2["02. INGENIERIA"]
        F3["03. LOGISTICA Y COMPRAS"]
        F4["04. PRODUCCION"]
        F5["05. CALIDAD"]
        F6["06. ALMACEN Y DESPACHO"]
        F8["08. CIERRE DE PROYECTO"]
        F0["00. COMERCIAL · parcial"]
    end

    F7["07. TESORERIA Y FACTURACION"]
    B["🚫 fuera del mapa<br/>sin ID · sin URL · sin nombre<br/>la cuenta de servicio<br/>NO debe tener acceso"]

    F7 --> B
```

**Coste de excluirla: cero.** Ninguno de sus 4 documentos es obligatorio para el
dossier según la propia matriz del negocio.

**Sí entra `06`** (guías de remisión, actas de conformidad) y **`08`** (dossier,
acta, as-built). Son operativos y contractuales, no financieros.

## 7. Permisos — dos sistemas, dos propósitos

```mermaid
flowchart LR
    subgraph DR["Drive"]
        D1["Editor / Lector / Sin acceso"]
        D2["Por carpeta"]
        D3["Sujeto: Grupo de Google"]
        D4["Controla el ARCHIVO"]
    end

    subgraph TS["TSM Core"]
        T1["44 permisos granulares"]
        T2["Por acción"]
        T3["Sujeto: rol"]
        T4["Controla la CAPACIDAD"]
    end

    DR -.->|"NO se copia E/L/X"| TS
    DR -->|"se toman los PRINCIPIOS"| TS
```

**Alineación mínima recomendada:** si un área es `X` (sin acceso) en Drive,
TSM Core no debería ofrecerle enlaces a esa carpeta.

**Ejemplo verificado:** Producción es `X` en `00. COMERCIAL` y en `07`; el
workspace de la OT no debe mostrar esos enlaces a Producción.

## 8. Modos de fallo

```mermaid
flowchart TB
    F1["Drive no configurado"] --> R1["503 · el diálogo lo muestra ✅ ya implementado"]
    F2["Carpeta renombrada o movida"] --> R2["irrelevante si se resuelve por ID"]
    F3["Archivo borrado en Drive"] --> R3["referencia huérfana → estado AUSENTE, no error"]
    F4["Drive caído"] --> R4["⭐ la fabricación continúa"]
    F5["Sin permiso sobre la carpeta"] --> R5["ocultar el enlace, no mostrar error"]
```

**Regla:** Drive es una dependencia **periférica**. Si su caída detiene la
ejecución de producción, el límite se trazó mal.

## 9. Orden recomendado

```mermaid
flowchart LR
    P1["1 · Guardar drive_folder_id<br/>en catalogo_ot"]
    P2["2 · Resolver por ID<br/>en vez de por nombre"]
    P3["3 · Enlazar el workspace<br/>desde la OT"]
    P4["4 · Generalizar referencias<br/>más allá de 2 categorías"]
    P5["5 · Catálogo de documentos<br/>requeridos + completitud"]

    P1 --> P2 --> P3 --> P4 --> P5
```

**Los pasos 1 y 2 valen por sí solos** y no dependen de ninguna decisión de
producto pendiente. Los pasos 3–5 son Fase 5 y sí dependen de TBD-V3-04 y
TBD-V3-08.
