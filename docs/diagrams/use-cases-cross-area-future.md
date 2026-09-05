# Casos de uso — colaboración inter-área futura (capa C)

> Status: FUTURE · 2026-09-04 · **Requiere decisión de alcance**
> Detalle: [`../product/USE_CASE_TARGET_MES.md`](../product/USE_CASE_TARGET_MES.md) §9–§14
> Frontera: [`mes-scope-boundary.md`](mes-scope-boundary.md)
>
> **Regla que gobierna toda esta capa:** cada caso guarda **estado y referencia
> operativa**, nunca el artefacto ni el detalle administrativo. Si un caso
> empieza a necesitar precios, proveedores o documentos completos, se salió del
> MES.

## 1. Colaboración objetivo

```mermaid
flowchart LR
    ING(("Ingeniería"))
    LOG(("Analista de<br/>Servicios"))
    ALM(("Almacén /<br/>Despacho"))
    QA(("Calidad"))
    COM(("Comercial"))

    subgraph C["TSM CORE — capa C"]
        direction TB

        subgraph CI["Ingeniería"]
            F1("Publicar la revisión de plano vigente")
            F2("Asociar documentos de Ingeniería a la OT")
            F3("Notificar cambio de revisión relevante")
        end

        subgraph CL["Logística y servicios"]
            F4("Registrar disponibilidad operativa de material")
            F5("Registrar estado de servicio externo")
            F6("Referenciar certificado de material o servicio")
        end

        subgraph CQ["Calidad ampliada"]
            F7("Consultar completitud del dossier de calidad")
            F8("Devolver fabricación a producción")
        end

        subgraph CW["Almacén y despacho"]
            F9("Crear requerimiento formal de materiales")
            F10("Registrar entrega parcial a producción")
            F11("Preparar embarque")
            F12("Confirmar despacho operativo")
        end

        subgraph CC["Comercial mínimo"]
            F13("Activar / registrar una OT aceptada")
            F14("Consultar estado de alto nivel de la OT")
        end
    end

    ING --- F1
    ING --- F2
    ING --- F3
    LOG --- F4
    LOG --- F5
    LOG --- F6
    QA --- F7
    QA --- F8
    ALM --- F9
    ALM --- F10
    ALM --- F11
    ALM --- F12
    COM --- F13
    COM --- F14
```

## 2. Qué guarda el MES en cada caso — y qué no

| Caso | El MES guarda | El MES **nunca** guarda |
|---|---|---|
| F1 revisión vigente | número de revisión + `drive_file_id` + fecha | el plano, sus capas, su historial completo |
| F2 documentos de Ingeniería | referencia + tipo | memorias de cálculo, planos de montaje, BOM |
| F4 disponibilidad de material | estado | **precio, proveedor, orden de compra** |
| F5 servicio externo | estado de envío / retorno | contrato, tarifa, proveedor |
| F6 certificado | `drive_file_id` + tipo | el PDF del certificado |
| F7 completitud | presente / ausente por documento requerido | el dossier compilado |
| F11 embarque | agrupación de componentes | guía de remisión como documento |
| F12 despacho confirmado | fecha, responsable, referencia de guía | **la factura de esa guía** |
| F13 activación de OT | número, cliente, alcance | cotización, contrato, condiciones comerciales |
| F14 estado de alto nivel | agregado de avance | histórico comercial, oportunidades, contactos |

## 3. Ingeniería — el colaborador con la contradicción abierta

```mermaid
flowchart LR
    subgraph EV["Evidencia de negocio"]
        E1["Matriz de Drive fila 13:<br/>Packing List<br/>área dueña = INGENIERÍA<br/>obligatorio para dossier"]
    end

    subgraph CODE["Evidencia de código"]
        C1["Todo el Packing List<br/>bajo production.edit"]
        C2["❌ NO EXISTE<br/>rol de Ingeniería"]
    end

    subgraph SECOND["Y hay un segundo PL"]
        S1["Fila 30: Packing List de Despacho<br/>área dueña = ALMACÉN/DESPACHO<br/>por guía/embarque · obligatorio"]
    end

    EV --> TBD["TBD-V3-03"]
    CODE --> TBD
    SECOND --> TBD
```

**Hoy Ingeniería tiene que pedirle a Producción que cargue su propio
despiece.** Y TSM Core modela **un** Packing List donde el negocio tiene **dos
documentos distintos**.

## 4. Servicios externos — el caso mejor respaldado por la evidencia

```mermaid
flowchart LR
    subgraph ROUTE["Ya son procesos de ruta"]
        R1["gal · Galvanizado<br/>peso 6"]
        R2["are · Arenado<br/>peso 6"]
        R3["pin · Pintado<br/>peso 6"]
    end

    subgraph DRIVE["Ya son certificados obligatorios — carpeta 03"]
        D1["Certificados de Servicios<br/>Arenado / Granallado ✔"]
        D2["Certificados de Galvanizado<br/>y Pintura ✔"]
    end

    subgraph ORG["Ya hay un puesto dedicado"]
        O1["Analista de Servicios<br/>bajo Logística"]
    end

    subgraph GAP["Y en TSM Core"]
        G1["❌ cero huella"]
    end

    ROUTE --> GAP
    DRIVE --> GAP
    ORG --> GAP
```

**Tres evidencias independientes convergen** en un caso que el sistema no
modela: los procesos existen en la ruta, los certificados son obligatorios y hay
un puesto dedicado. Y **dos de los tres certificados se generan en fase de
Fabricación**, no de Compras — son operativos.

**Advertencia de diseño:** un proceso tercerizado implica **salida y retorno
físico de material**, lo que lo acerca más a Almacén que a Producción. Decidir
el modelo antes de escribir nada.

## 5. Comercial — el límite explícito

```mermaid
flowchart LR
    COM(("Comercial"))

    subgraph OK["PERMITIDO"]
        A1("Activar / registrar una OT aceptada")
        A2("Consultar estado de alto nivel")
        A3("Registrar mensaje en la OT<br/><i>requiere un permiso, no un módulo</i>")
    end

    subgraph NO["PROHIBIDO — no se construye CRM"]
        B1("Oportunidades y pipeline")
        B2("Cotizaciones")
        B3("Contactos y cuentas")
        B4("Histórico comercial")
        B5("Precios y márgenes")
    end

    COM --- A1
    COM --- A2
    COM --- A3
```

**Sobre A3:** el hilo de mensajes por OT **ya existe en backend**
(`messages.view` / `messages.write`), sin ninguna pantalla React. El rol
`comercial` tiene `messages.view` pero **no** `messages.write`. Habilitar a la
Coordinadora Comercial cuesta **un permiso**, no un módulo. → TBD-10.

## 6. Dónde está el riesgo de convertirse en ERP

```mermaid
flowchart TB
    SAFE["Zona segura<br/>estado y referencia operativa"]
    WARN["Zona de vigilancia<br/>disponibilidad, servicios, documentos"]
    DANGER["Zona prohibida<br/>precio, proveedor, factura, cobro"]

    SAFE -->|"F1 F5 F11 F12 F14"| WARN
    WARN -->|"⚠️ deriva silenciosa"| DANGER

    DANGER -.->|"señal de alarma"| S1["¿necesitamos el precio?"]
    DANGER -.->|"señal de alarma"| S2["¿necesitamos al proveedor?"]
    DANGER -.->|"señal de alarma"| S3["¿necesitamos el estado de pago?"]
```

**La Fase 4 es donde el MES se convierte en ERP si nadie vigila.** Empieza con
«necesitamos saber si el material llegó» y termina con órdenes de compra,
proveedores y precios.

**Prueba de una línea:** si un caso necesita saber **cuánto costó** o **a quién
se le compró**, ya no es un caso del MES.

## 7. Casos deliberadamente no propuestos

| No propuesto | Razón |
|---|---|
| Gestionar órdenes de compra | Fuera del MES |
| Registrar factura, cobro o pago | Frontera dura |
| Gestionar el ITP | Documento acordado con el cliente; vive en Drive |
| Compilar el dossier de calidad | El MES calcula completitud; no compila archivos |
| Subir archivos al MES | Drive es el sistema documental |
| Gantt de proyecto | Herramienta de proyecto, no de ejecución |
| Gestionar cargos o especialidades del personal | `personal_produccion` no tiene campo de cargo, y no debe tenerlo |
| Tareo conectado a nómina | «Control de horas hombre» es control operativo interno |
| Portal de cliente | 3 permisos huérfanos `client_portal.*` sin rol. Evaluar, no asumir |
