# Casos de uso CURRENT (V3)

> Status: CURRENT · Verificado contra código 2026-09-04
> Detalle: [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md)
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
>
> **Sin cambios de estado respecto de la segunda pasada.** Este diagrama
> reetiqueta los mismos casos con la lectura de valor MES que aporta la
> evidencia nueva.

## 1. Lo que un usuario puede hacer hoy

```mermaid
flowchart LR
    U(("Usuario<br/>TSM Core"))
    PO(("Producción<br/>Oficina"))
    PP(("Producción<br/>Planta"))
    AL(("Almacén"))
    CN(("Consulta<br/>PCP · Calidad · Logística<br/>Comercial · Gerencia"))
    AD(("Administrador<br/>del Sistema"))

    subgraph TSM["TSM CORE — CURRENT"]
        direction TB
        A1("Iniciar sesión")
        A2("Cerrar sesión")
        A3("Gestionar perfil propio")
        D1("Consultar el dashboard operacional")
        O1("Consultar el catálogo de OT")
        O2("Consultar el detalle de una OT")
        P1("Consultar la cola de ejecución")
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
    PP --- P1
    PP --- P2
    PP --- P3
    AL --- D1
    AL --- O1
    AL --- W1
    AL --- W2
    CN --- D1
    CN --- O1
    CN --- O2
    CN --- P3
    CN --- R1
    AD --- S1

    PO -.-> U
    PP -.-> U
    AL -.-> U
    CN -.-> U
    AD -.-> U
```

**Sin `<<include>>` ni `<<extend>>`.** No se encontró ninguna relación que los
justifique.

## 2. Reclasificación por valor MES

Lo que cambia con la evidencia de Drive: **algunos casos valen más de lo que
parecía.**

| Caso | Clasificación previa | Lectura V3 |
|---|---|---|
| **Generar reporte fotográfico** | «una función útil» | **Produce un documento OBLIGATORIO del dossier** (fila 21). Es un entregable contractual, no un extra |
| **Cambiar estado de suministro** | «la única mutación» | Cubre **tres responsabilidades organizacionales** —Compras, Almacén, Despacho— bajo un solo permiso |
| **Consultar seguimiento** | «pantalla de supervisión» | Es el embrión de «plan vs. real», que el negocio pide en Drive `01` fila 8 |
| **Consultar workspace de OT** | «pantalla de detalle» | Es el 40 % del **OT Digital Workspace** — no hay que crear una página nueva |
| Consultar catálogo / detalle de OT | igual | igual |
| Gestionar usuarios | igual | igual |

## 3. Cobertura del ciclo operativo

```mermaid
flowchart LR
    E1["Activar<br/>OT"]
    E2["Definir<br/>alcance"]
    E3["Programar"]
    E4["Abastecer"]
    E5["Asignar"]
    E6["Ejecutar"]
    E7["Avanzar"]
    E8["Inspeccionar"]
    E9["Despachar"]
    E10["Cerrar"]

    E1 --> E2 --> E3 --> E4 --> E5 --> E6 --> E7 --> E8 --> E9 --> E10

    E1 -.-> X1["❌"]
    E2 -.-> X2["⚠️ sólo lectura"]
    E3 -.-> X3["❌"]
    E4 -.-> X4["✅"]
    E5 -.-> X5["❌"]
    E6 -.-> X6["❌"]
    E7 -.-> X7["⚠️ sólo consulta"]
    E8 -.-> X8["❌"]
    E9 -.-> X9["❌"]
    E10 -.-> X10["❌"]
```

**De diez etapas del ciclo operativo, TSM Core cubre una completa (abastecer) y
dos parcialmente en lectura.** Ésa es la medida honesta del producto actual.

## 4. Lo que existe y nadie puede alcanzar

15 superficies **LEGACY-ONLY**: endpoints registrados, con permiso, que
responden hoy y que **ninguna pantalla React llama**.

```mermaid
flowchart LR
    PO(("Producción Oficina<br/>— sólo vía cliente HTTP —"))

    subgraph LEG["Superficie legacy sin UI"]
        direction TB
        L1("Crear, editar y archivar una OT")
        L2("Actualizar una celda de avance")
        L3("Importar un Packing List")
        L4("Configurar procesos de la OT")
        L5("Capturar ejecución retrospectiva")
        L6("Registrar mensajes en la OT")
        L7("Subir documentos y fotos de seguimiento")
        L8("Gestionar contenedores de Packing List")
    end

    PO --- L1
    PO --- L2
    PO --- L3
    PO --- L4
    PO --- L5
    PO --- L6
    PO --- L7
    PO --- L8
```

**Dos consecuencias que la evidencia nueva subraya:**

1. **Crear una OT no es alcanzable desde React.** Y el negocio confirma que la
   OT nace fuera, en una hoja maestra. TSM Core no participa en el nacimiento de
   su propio agregado raíz.
2. **`actualizar_celda` es una mutación real de avance productivo** sin sesión,
   sin evento y sin autor verificable. Es exactamente lo que la Fase 1 viene a
   sustituir.

## 5. Riesgo activo sobre un caso CURRENT

```mermaid
flowchart LR
    RPT["Generar reporte fotográfico<br/>CURRENT · dossier obligatorio"]
    RES["get_ot_drive_folder<br/>resuelve por NOMBRE"]
    N1["TSM espera:<br/>OT_2026-096"]
    N2["El negocio propone:<br/>OT-2026-109 - Cliente - Desc"]
    BREAK["🔴 carpeta no encontrada<br/>galería vacía"]
    FIX["✅ almacenar drive_folder_id"]

    RPT --> RES
    RES --> N1
    N2 -->|"incompatible"| BREAK
    N1 -.-> BREAK
    BREAK -.->|"mitigación"| FIX
```

Es el único caso CURRENT con **riesgo de rotura por un evento externo**. Ver
[`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md) §8.

## 6. Incoherencia nueva detectada por el diseño del workspace

**INC-10 — La pestaña de Trazabilidad sería inalcanzable para su único
titular.**

`audit.view` pertenece **sólo** a `administrador_sistema`, que **no tiene
`ot.view`** y por tanto no puede abrir ninguna OT. Si la trazabilidad se
protege con `audit.view`, nadie podrá verla.

Se suma a **INC-01**: la navegación sólo condiciona por `users.manage`, así que
el administrador ve cinco secciones que le devolverán 403.
