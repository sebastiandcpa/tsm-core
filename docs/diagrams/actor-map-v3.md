# Mapa de actores V3

> Status: ACTOR MODEL · 2026-09-04 · Tercera pasada
> Evidencia: flujo macro + organigrama + matriz de permisos de Drive + código.
> Matriz detallada: [`../product/ACTOR_USE_CASE_MATRIX.md`](../product/ACTOR_USE_CASE_MATRIX.md)
>
> **Puesto ≠ actor del sistema.** Un cargo se convierte en actor sólo si
> interactúa directamente con TSM Core para lograr un objetivo, o si hay
> evidencia clara de que debe hacerlo en el alcance futuro.

## 1. Clasificación de los 25 puestos investigados

```mermaid
flowchart TB
    subgraph CUR["ACTOR CURRENT — usa TSM Core hoy"]
        direction TB
        C1["Producción Oficina<br/><i>única con mutación</i>"]
        C2["Producción Planta"]
        C3["Almacén"]
        C4["Planeamiento / PCP"]
        C5["Calidad<br/><i>sólo consulta producción</i>"]
        C6["Logística"]
        C7["Comercial"]
        C8["Gerencia / Administración"]
        C9["Administrador del Sistema<br/><i>sólo usuarios y perfil</i>"]
    end

    subgraph TGT["ACTOR OBJETIVO — el MES no funciona sin ellos"]
        direction TB
        T1["Personal Operativo ⭐"]
        T2["Coordinador de Taller"]
        T3["Inspector de Calidad"]
        T4["Responsable de Calidad"]
    end

    subgraph FUT["POSIBLE ACTOR FUTURO — requiere decisión"]
        direction TB
        F1["Ingeniería / Modelador"]
        F2["Analista de Servicios"]
        F3["Coordinadora Comercial"]
        F4["PM / Jefe de Proyecto ⚠️"]
        F5["Despacho · Transportista"]
    end

    subgraph BIZ["SÓLO NEGOCIO — no son actores del sistema"]
        direction TB
        B1["Contabilidad · Tesorería · RRHH"]
        B2["Analista de Compras"]
        B3["Costos · Presupuestos"]
        B4["Residente de Obra"]
        B5["Asistentes de área"]
        B6["Cliente"]
    end
```

## 2. Generalización de actores — sólo dos, y ambas se pagan solas

```mermaid
flowchart BT
    PO["Producción Oficina"] --> U["Usuario TSM Core"]
    PP["Producción Planta"] --> U
    AL["Almacén"] --> U
    PL["Planeamiento"] --> U
    CA["Calidad"] --> U
    LO["Logística"] --> U
    CO["Comercial"] --> U
    GE["Gerencia / Administración"] --> U
    AD["Administrador"] --> U

    OP["Operario"] --> PE["Personal Operativo"]
    SO["Soldador"] --> PE
    AY["Ayudante"] --> PE
```

| Generalización | Justificación |
|---|---|
| **Usuario TSM Core** | Colapsa nueve asociaciones repetidas: todos inician sesión, cierran sesión y gestionan su perfil |
| **Personal Operativo** | **Decidido por evidencia**, no por gusto — ver §3 |

**No se crean más generalizaciones.** Cualquier otra añadiría nodos sin
información.

## 3. Personal Operativo — por qué un solo actor

```mermaid
flowchart LR
    subgraph ORG["Organigrama — cajas de grupo, sin nombres"]
        O1["Soldadores"]
        O2["Operarios"]
        O3["Ayudantes"]
    end

    subgraph SYS["personal_produccion"]
        S1["id · nombre · nombre_clave<br/>activo · fechas"]
        S2["❌ sin campo de cargo<br/>❌ sin especialidad"]
    end

    subgraph UC["Casos de uso"]
        U1["Consultar trabajo asignado"]
        U2["Ejecutar trabajo asignado"]
        U3["Registrar avance"]
        U4["Reportar incidencia"]
    end

    ORG --> SYS
    SYS --> UC
```

**Tres evidencias convergentes:**

1. **El esquema no puede distinguirlos.** `personal_produccion` tiene `id`,
   `nombre`, `nombre_clave`, `activo` y dos marcas de tiempo. **Ningún campo de
   cargo.** Representarlos exigiría una migración que nadie ha pedido.
2. **La empresa tampoco los distingue.** El organigrama los dibuja como cajas de
   grupo **sin nombres**, repetidas idénticas bajo Producción y bajo Línea
   Grating.
3. **Los cuatro casos de uso son idénticos** para los tres.

**El único vínculo real entre especialidad y sistema no pasa por el actor:**
`sol` = Soldadura es un **proceso de la ruta** con peso 28 —el más alto de los
nueve—. La especialidad se refleja como proceso de fabricación, no como
categoría de persona. **Ésa es la forma correcta, y ya la usa el sistema.**

## 4. Actores CURRENT y su alcance real

```mermaid
flowchart LR
    PO(("Producción<br/>Oficina"))
    PP(("Producción<br/>Planta"))
    AL(("Almacén"))
    CN(("Consulta<br/>PCP · Calidad · Logística<br/>Comercial · Gerencia"))
    AD(("Administrador"))

    subgraph TSM["TSM CORE — hoy"]
        direction TB
        R1("Consultar OT, producción y seguimiento")
        R2("Consultar abastecimiento")
        M1("Cambiar estado de suministro")
        M2("Gestionar usuarios")
        G1("Generar reporte fotográfico")
    end

    PO --- R1
    PO --- R2
    PO --- G1
    PP --- R1
    AL --- R1
    AL --- R2
    AL --- M1
    CN --- R1
    AD --- M2
```

> **Sólo dos casos mutan datos.** Todo lo demás que un usuario puede hacer hoy
> en TSM Core es consultar.
>
> **El Administrador del Sistema toca un solo caso operativo:** no tiene
> `ot.view`, así que recibe 403 en Dashboard, Órdenes, Producción, Almacén y
> Reportes.

## 5. Actores objetivo — los que faltan para que sea un MES

```mermaid
flowchart LR
    PE(("Personal<br/>Operativo ⭐"))
    CT(("Coordinador<br/>de Taller"))
    IC(("Inspector<br/>de Calidad"))
    RC(("Responsable<br/>de Calidad"))

    subgraph TGT["TSM CORE — objetivo"]
        direction TB
        A1("Asignar trabajo")
        A2("Consultar trabajo asignado")
        A3("Ejecutar trabajo asignado")
        A4("Registrar avance físico")
        A5("Reportar incidencia")
        A6("Registrar inspección")
        A7("Registrar no conformidad")
        A8("Liberar fabricación")
    end

    CT --- A1
    PE --- A2
    PE --- A3
    PE --- A4
    PE --- A5
    IC --- A6
    IC --- A7
    RC --- A8

    A7 -.->|"«extend»"| A6
```

**`Personal Operativo` es el actor más importante que hoy no existe.** Sin él,
el MES no puede saber qué se fabricó realmente.

**Obstáculo estructural verificado:** `produccion_planta` —su rol natural— es
**íntegramente de lectura**. `production.edit` sólo lo tiene
`produccion_oficina`. Aunque los endpoints existieran mañana, **el operario no
podría llamarlos**. → TBD-14 / TBD-V3-06.

## 6. Nombres: tres fuentes, tres vocabularios

| Flujo macro (Word) | Organigrama | Matriz de Drive | Actor adoptado |
|---|---|---|---|
| Jefe de Planeamiento | **PCP** *(dentro de Producción)* | Planeamiento | **PCP** |
| Supervisor de Planta | **Coordinador de Taller** | Producción | **Coordinador de Taller** |
| Coordinador de Producción | *(no existe)* | Producción | ⚠️ posible duplicado → TBD-17 |
| Jefe de Almacén | **Encargado de Almacén** | Almacén / Despacho | **Almacén** |
| Asistente de Almacén | **Almacenero** | Almacén / Despacho | **Almacén** *(mismo rol)* |
| Analista de Presupuestos | *(no existe)* | — | **ninguno** |
| Asistente de Ingeniería | **Modelador · Costos** | Ingeniería | **Ingeniería** *(futuro)* |
| — | *(no existe)* | **PM / Jefe de Proyecto** ⚠️ | **TBD-V3-01** |
| — | *(no existe)* | Administrador de Drive / TI ⚠️ | **TBD-21** |

## 7. Dos roles de gobierno sin dueño organizacional

```mermaid
flowchart LR
    subgraph DOC["Lo que la documentación asume"]
        D1["PM / Jefe de Proyecto<br/>Editor en las 9 carpetas<br/>dueño del cierre y del dossier"]
        D2["Administrador de TSM Core<br/>crea usuarios, asigna roles"]
        D3["Administrador de Drive / TI<br/>gestiona el script y los Grupos"]
    end

    subgraph ORG["Lo que el organigrama tiene"]
        O1["❌ no existe"]
        O2["❌ no existe área de Sistemas/TI"]
        O3["❌ no existe"]
    end

    D1 --> O1
    D2 --> O2
    D3 --> O2
```

**Tres roles de gobierno que la documentación da por sentados y la organización
no ha asignado.** Es el hallazgo más accionable de esta pasada, y no se
resuelve con software.

→ TBD-V3-01 y TBD-21.

## 8. Contradicciones actor ↔ evidencia

| # | Contradicción | Registro |
|---|---|---|
| 1 | **Ingeniería es dueña del Packing List** en la matriz de Drive, y **no existe rol de Ingeniería** en TSM Core | TBD-V3-03 |
| 2 | **Almacén está dentro de Logística** en el organigrama; son roles hermanos en el código | TBD-19 |
| 3 | **Compras cuelga de Costos y Presupuestos**, pero 3 de los 7 estados de suministro son de compra, bajo el permiso de Almacén | TBD-19 |
| 4 | **Despacho no puede marcar `Despachado`**: el rol `logistica` carece de `warehouse.movements.create` | TBD-19 |
| 5 | **Planeamiento no es un área**; PCP está dentro de Producción | TBD-16 |
| 6 | **Comercial ve el resumen de producción** en TSM Core y es `X` (sin acceso) en la carpeta `04` de Drive | TBD-V3-10 |
| 7 | **`administracion` ≠ `administrador_sistema`** — comparten cero permisos | TBD-15 |
