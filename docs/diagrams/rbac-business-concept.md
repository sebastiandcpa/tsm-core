# RBAC — concepto de negocio y modelo escalable

> Status: CONCEPTUAL · 2026-09-04 · **No se implementan permisos en esta misión**
> Catálogo actual verificado: `backend/utils/rbac_catalog.py`
> Actores: [`actor-map-v3.md`](actor-map-v3.md)

## 1. Dos sistemas de control, dos propósitos

```mermaid
flowchart LR
    subgraph D["GOOGLE DRIVE"]
        direction TB
        D1["Editor / Lector / Sin acceso"]
        D2["Granularidad: carpeta"]
        D3["Sujeto: Grupo de Google"]
        D4["Controla el ARCHIVO"]
    end

    subgraph T["TSM CORE"]
        direction TB
        T1["44 permisos granulares"]
        T2["Granularidad: acción"]
        T3["Sujeto: rol"]
        T4["Controla la CAPACIDAD OPERATIVA"]
    end

    D -.->|"🚫 NO se copia E/L/X"| T
    D ==>|"✅ se toman los PRINCIPIOS"| T
```

**No se copian E/L/X a roles de aplicación.** Que un área sea Editor de una
carpeta no dice nada sobre si puede iniciar una sesión de trabajo.

## 2. Los cinco principios que sí se toman prestados

```mermaid
flowchart TB
    P1["1 · PROPIEDAD DE ÁREA<br/>cada dominio tiene un dueño<br/>que puede mutarlo"]
    P2["2 · COLABORACIÓN DE LECTURA<br/>las áreas vecinas ven,<br/>no tocan"]
    P3["3 · CAPACIDAD DE ESCRITURA<br/>separada de la de lectura"]
    P4["4 · CAPACIDAD DE APROBACIÓN<br/>liberar y cerrar son actos<br/>distintos de editar"]
    P5["5 · CAPACIDAD ADMINISTRATIVA<br/>transversal, acotada,<br/>y con dueño identificable"]
```

**El principio 4 es el que el catálogo actual no expresa:** hoy `production.edit`
mezcla editar avance con configurar procesos, y no existe ninguna capacidad de
*aprobación* fuera de `quality.release`, que no gobierna nada.

## 3. Modelo conceptual escalable

```mermaid
flowchart LR
    subgraph R["Lectura"]
        R1["orders.read"]
        R2["production.read"]
        R3["warehouse.read"]
        R4["quality.read"]
        R5["documents.read"]
    end

    subgraph W["Escritura"]
        W1["production.execute ⭐ nuevo"]
        W2["production.supervise"]
        W3["warehouse.update"]
        W4["structure.edit"]
    end

    subgraph A["Aprobación"]
        A1["quality.inspect"]
        A2["quality.release"]
        A3["orders.transition ⭐ nuevo"]
        A4["dispatch.confirm"]
    end

    subgraph M["Administración"]
        M1["users.manage"]
        M2["roles.manage"]
        M3["audit.view"]
    end

    R --> W --> A
```

**La distinción clave del modelo objetivo:**

| Nivel | Significado | Ejemplo |
|---|---|---|
| **read** | Ver | Consultar el avance |
| **execute** | Registrar un hecho propio | El operario abre su sesión |
| **supervise** | Corregir el hecho de otro | El supervisor ajusta con motivo |
| **approve** | Autorizar un cambio de estado | Calidad libera; Despacho confirma |
| **manage** | Administrar el sistema | Crear usuarios |

**`execute` ≠ `supervise` es la separación que hoy no existe** y que hace falta
para la Fase 1.

## 4. El catálogo actual y su problema

```mermaid
flowchart TB
    subgraph OK["Funciona"]
        A1["44 permisos granulares"]
        A2["10 roles"]
        A3["Usuario puede tener varios roles"]
        A4["Enforcement real en backend"]
    end

    subgraph BAD["Problemas verificados"]
        B1["19 de 44 permisos (43%)<br/>no gobiernan nada alcanzable"]
        B2["3 permisos huérfanos<br/>client_portal.* sin rol"]
        B3["produccion_oficina agrupa<br/>6 responsabilidades distintas"]
        B4["produccion_planta es<br/>100% lectura → el operario<br/>no puede ejecutar"]
        B5["administrador_sistema<br/>sin ot.view → 403 en todo"]
        B6["6 permisos de lifecycle<br/>no existen"]
        B7["No existe rol de Ingeniería"]
    end
```

## 5. Alineación Drive ↔ TSM Core

```mermaid
flowchart LR
    subgraph DRIVE["Matriz de Drive"]
        direction TB
        E1["Producción es E en 04"]
        E2["Producción es X en 00 y 07"]
        E3["Calidad es E en 05 y 08"]
        E4["Comercial es X en 03, 04, 05, 07"]
    end

    subgraph TSM["TSM Core hoy"]
        direction TB
        F1["produccion_oficina tiene<br/>production.edit ✅ coherente"]
        F2["no hay enlaces a 00 ni 07<br/>✅ coherente"]
        F3["calidad tiene quality.*<br/>⚠️ no gobierna nada"]
        F4["comercial ve el resumen<br/>de producción ⚠️ tensión"]
    end

    E1 --> F1
    E2 --> F2
    E3 --> F3
    E4 --> F4
```

**Regla de alineación mínima:** si un área es `X` (sin acceso) en Drive,
TSM Core **no debería ofrecerle enlaces** a esa carpeta.

**Tensión real detectada:** Comercial es `X` en la carpeta `04. PRODUCCION` y en
TSM Core tiene `production.summary.view`. No es contradictorio —resumen operativo
≠ documentos internos— pero conviene **decidirlo, no heredarlo**. → TBD-V3-10.

## 6. Permisos que faltan para el MES objetivo

```mermaid
flowchart TB
    subgraph LIFE["Ciclo de vida — ninguno existe"]
        L1["orders.prepare"]
        L2["orders.complete"]
        L3["orders.close"]
        L4["orders.cancel"]
        L5["orders.block"]
        L6["production.release"]
    end

    subgraph EXEC["Ejecución — bloquea la Fase 1"]
        E1["production.execute ⭐"]
    end

    subgraph DISP["Despacho"]
        D1["dispatch.confirm"]
    end

    subgraph ROLE["Rol"]
        R1["ingenieria"]
    end
```

**`production.execute` es el más urgente:** sin él, exponer los endpoints de la
Fase 1 no serviría de nada al operario, porque `produccion_planta` es
íntegramente de lectura.

## 7. Roles objetivo

```mermaid
flowchart LR
    subgraph CUR["Hoy — 10 roles"]
        direction TB
        C1["administrador_sistema"]
        C2["produccion_oficina"]
        C3["produccion_planta"]
        C4["planeamiento"]
        C5["almacen"]
        C6["logistica"]
        C7["calidad"]
        C8["comercial"]
        C9["gerencia"]
        C10["administracion"]
    end

    subgraph TGT["Ajustes propuestos"]
        direction TB
        T1["+ personal_operativo<br/>con production.execute"]
        T2["+ ingenieria"]
        T3["? fusionar gerencia<br/>y administracion"]
        T4["? separar compras/despacho<br/>de almacen · TBD-19"]
        T5["? dar ot.view al<br/>administrador · INC-01"]
    end

    CUR --> TGT
```

**Los tres con `?` son decisiones de producto, no propuestas cerradas.**

## 8. Dos incoherencias de RBAC que hay que resolver

```mermaid
flowchart TB
    subgraph I1["INC-01"]
        A1["La navegación sólo filtra por users.manage"]
        A2["administrador_sistema ve 5 secciones"]
        A3["y recibe 403 en las 5"]
        A1 --> A2 --> A3
    end

    subgraph I10["INC-10"]
        B1["audit.view lo tiene sólo administrador_sistema"]
        B2["que no tiene ot.view"]
        B3["→ no puede abrir ninguna OT"]
        B4["→ la pestaña Trazabilidad sería<br/>inalcanzable para su único titular"]
        B1 --> B2 --> B3 --> B4
    end
```

## 9. Reglas para que el RBAC escale

```mermaid
flowchart TB
    R1["1 · Un permiso = una capacidad atómica<br/>no un módulo entero"]
    R2["2 · Separar leer · ejecutar · supervisar · aprobar"]
    R3["3 · No crear permisos para módulos<br/>que no existen<br/><i>hoy hay 19 inertes</i>"]
    R4["4 · Todo permiso debe tener<br/>al menos un endpoint que lo exija"]
    R5["5 · La navegación debe reflejar<br/>lo que el backend concede"]
    R6["6 · Ningún permiso financiero.<br/>Nunca"]
```

**La regla 3 es la lección del catálogo actual:** sembrar `quality.*`,
`logistics.*` y `planning.*` antes de que existan sus módulos creó 19 permisos
que conceden expectativas que el producto no puede cumplir.

**La regla 4 es la prueba objetiva:** un permiso que ningún endpoint exige es
documentación disfrazada de seguridad.
