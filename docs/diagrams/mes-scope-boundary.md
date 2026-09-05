# Frontera de alcance del MES

> Status: SCOPE MODEL · 2026-09-04
> Autoridad: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md)

## 1. Los cuatro anillos

```mermaid
flowchart TB
    subgraph R1["NÚCLEO MES — TSM Core es el sistema de registro"]
        direction LR
        P["Producción"]
        W["Almacén"]
        Q["Calidad"]
        PL["Planeamiento / PCP"]
        D["Despacho"]
    end

    subgraph R2["COLABORADORES MES — estado y referencia, no detalle"]
        direction LR
        E["Ingeniería"]
        L["Logística /<br/>Servicios externos"]
        CP["Compras<br/>(mínimo)"]
        C["Comercial<br/>(mínimo)"]
        G["Gerencia<br/>(lectura)"]
    end

    subgraph R3["ÁREAS EXTERNAS — sin interfaz operativa"]
        direction LR
        CB["Costos y<br/>Presupuestos"]
        AD["Administración"]
    end

    subgraph R4["FUERA DE ALCANCE — frontera dura"]
        direction LR
        CO["Contabilidad"]
        T["Tesorería /<br/>Facturación"]
        RH["RRHH / Nómina"]
        CRM["CRM"]
    end

    R2 -.->|"aporta y consume<br/>información operativa"| R1
    R3 -.->|"sin interfaz"| R1
    R4 -.->|"NUNCA"| R1
```

## 2. Criterio de clasificación

> **¿Esto cambia lo que sabemos sobre la fabricación física de una OT?**

| Respuesta | Clase |
|---|---|
| Sí, y el MES es la única fuente posible | **NÚCLEO** |
| Sí, pero la fuente está fuera; el MES guarda estado y referencia | **COLABORADOR** |
| No, aunque el área sea importante para la empresa | **EXTERNA** |
| No, y además construirlo sería un error de producto | **FUERA DE ALCANCE** |

**La clasificación no sigue la jerarquía organizacional.** Tesorería reporta al
mismo nivel que Producción y está en anillos opuestos.

## 3. Alcance por área con su evidencia

```mermaid
flowchart LR
    subgraph IN["DENTRO"]
        direction TB
        I1["Ejecución de fabricación"]
        I2["Estado y avance por componente"]
        I3["Asignaciones, sesiones, eventos"]
        I4["Abastecimiento operativo"]
        I5["Inspección y liberación"]
        I6["Preparación de despacho"]
        I7["Trazabilidad"]
        I8["Referencias documentales"]
        I9["Usuarios y RBAC"]
    end

    subgraph MAYBE["QUIZÁS — requiere decisión"]
        direction TB
        M1["Revisión de plano vigente"]
        M2["Estado de servicio externo"]
        M3["Activación comercial de la OT"]
        M4["Completitud del dossier"]
        M5["Tareo derivado de sesiones"]
    end

    subgraph OUT["FUERA — no construir"]
        direction TB
        O1["Contabilidad · Tesorería"]
        O2["Facturación · Cobranza"]
        O3["Nómina · RRHH"]
        O4["CRM · Oportunidades"]
        O5["Compras ERP · Proveedores · Precios"]
        O6["Gestor documental genérico"]
        O7["Gestión de proyectos / obra"]
        O8["Impuestos"]
    end
```

## 4. La frontera financiera

```mermaid
flowchart LR
    subgraph DRIVE["Google Drive — workspace de la OT"]
        direction TB
        F0["00. COMERCIAL"]
        F1["01. PLANEAMIENTO"]
        F2["02. INGENIERIA"]
        F3["03. LOGISTICA Y COMPRAS"]
        F4["04. PRODUCCION"]
        F5["05. CALIDAD"]
        F6["06. ALMACEN Y DESPACHO"]
        F7["07. TESORERIA Y FACTURACION"]
        F8["08. CIERRE DE PROYECTO"]
    end

    TSM["TSM Core"]

    F1 -.->|"ref"| TSM
    F2 -.->|"ref"| TSM
    F3 -.->|"ref"| TSM
    F4 -.->|"ref"| TSM
    F5 -.->|"ref"| TSM
    F6 -.->|"ref"| TSM
    F8 -.->|"ref"| TSM
    F0 -.->|"parcial"| TSM
    F7 -->|"SIN ACCESO"| BLOCK["🚫 TSM Core no almacena<br/>ID, URL ni nombre"]
```

### Por qué la opción C y no la B

| Opción | Veredicto |
|---|---|
| **A** — ignorar la carpeta | Insuficiente: «ignorar» es una política, y las políticas se erosionan |
| **B** — saber que existe sin poder leerla | **Rechazada.** Guardar el ID es el primer paso: primero un enlace, luego «mostrar si está facturado», luego estado de cobro |
| **C** — fuera de toda automatización y de todo mapa | **Adoptada** |

**Y se aplica en permisos de Drive, no en código.** La cuenta de servicio de
TSM Core no debe tener acceso a `07`. Una frontera que depende de que nadie
escriba el `if` equivocado no es una frontera.

**Coste de excluirla: cero.** Ninguno de sus 4 documentos es obligatorio para el
dossier según la propia matriz del negocio.

### La distinción que hay que saber hacer

> No es «documento del cliente sí / no». Es: **¿el documento describe la
> fabricación o describe el dinero?**
>
> Guía de remisión → fabricación → **entra**.
> Factura por esa misma remisión → dinero → **no entra**.

## 5. Guardarraíles contra la expansión

```mermaid
flowchart TB
    Q1{"¿Cambia lo que sabemos<br/>sobre la fabricación física?"}
    Q2{"¿Es TSM Core la única<br/>fuente posible del dato?"}
    Q3{"¿Necesita precios, proveedores,<br/>personas o dinero?"}
    Q4{"¿Requiere almacenar<br/>archivos?"}

    Q1 -->|No| NO1["FUERA DE ALCANCE"]
    Q1 -->|Sí| Q3
    Q3 -->|Sí| NO2["FUERA DE ALCANCE<br/>pertenece a ERP/RRHH"]
    Q3 -->|No| Q4
    Q4 -->|Sí| NO3["FUERA — es Drive"]
    Q4 -->|No| Q2
    Q2 -->|Sí| YES1["NÚCLEO MES"]
    Q2 -->|No| YES2["COLABORADOR<br/>guardar estado y referencia"]
```

## 6. Áreas cuya clasificación sorprende

| Área | Intuición | Clasificación real | Por qué |
|---|---|---|---|
| **Calidad** | «módulo aparte» | **NÚCLEO** | `lib` (Liberación) ya es el proceso 4 de 8 de la ruta. Liberar es un paso de fabricación |
| **Despacho** | «logística, fuera» | **NÚCLEO** | `des` ya es proceso de ruta. Cierra el ciclo físico de la OT |
| **Compras** | «necesitamos comprar» | **COLABORADOR mínimo** | El MES necesita *si llegó*, no *a cuánto*. Tres estados de suministro, nada más |
| **Ingeniería** | «genera los planos, es central» | **COLABORADOR** | Produce el insumo, no fabrica. El MES sólo necesita la revisión vigente |
| **Costos y Presupuestos** | «tiene que ver con la OT» | **EXTERNA** | Precede a la fabricación y no la controla |
| **Comercial** | «origina la OT» | **COLABORADOR mínimo** | Activar y consultar. Nada más. **No CRM** |
| **Administración** | «existe rol `administracion`» | **FUERA** | El rol es de consulta y **no** corresponde al área de RRHH/legal |
