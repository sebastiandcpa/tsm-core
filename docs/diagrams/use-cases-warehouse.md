# Diagrama de casos de uso — Almacén CURRENT

> Status: CURRENT · Verificado contra código: 2026-09-04
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
> Detalle: [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md)
> Diagrama histórico conservado:
> [`TSM_CORE_USE_CASES_WAREHOUSE.md`](TSM_CORE_USE_CASES_WAREHOUSE.md)

## 1. Almacén — lo alcanzable hoy

```mermaid
flowchart LR
    WH(("Almacén<br/>Jefe y Asistente<br/>— mismo rol —"))
    LG(("Logística"))
    PO(("Producción Oficina"))
    GE(("Gerencia /<br/>Administración"))

    subgraph TSM["TSM CORE — Almacén"]
        direction TB
        W1("Consultar el catálogo de OT con abastecimiento")
        W2("Consultar el abastecimiento de una OT")
        W3("Cambiar el estado de suministro de un componente")
    end

    WH --- W1
    WH --- W2
    WH --- W3

    LG --- W1
    LG --- W2

    PO --- W1
    PO --- W2

    GE --- W1
    GE --- W2
```

| Caso | Superficie | Permiso |
|---|---|---|
| W1 | `/warehouse` · `GET /api/v1/warehouse/orders` | `ot.view` |
| W2 | `/warehouse` · `GET /api/v1/warehouse/orders/<id>/supplies` | `ot.view` |
| W3 | `<select>` por fila · `PUT /api/mes/almacen/componentes/<id>/estado` | `warehouse.movements.create` |

## 2. Decisiones de modelado

### Jefe y Asistente de Almacén son **un solo actor de sistema**

Existe **un** rol `almacen`. Ambos cargos obtienen el mismo conjunto de
permisos, incluido `warehouse.movements.create`. El sistema no distingue entre
ellos, así que dibujarlos como dos actores sugeriría una separación de
privilegios inexistente. La distinción es real en la empresa y vive en la
matriz actor↔rol, no aquí.

### `Cambiar el estado de suministro` **no** es `<<include>>` de `Consultar el abastecimiento`

Consultar es precondición **de pantalla**, no ejecución obligatoria de otro
caso de uso. El endpoint de mutación es independiente y puede invocarse sin
haber ejecutado el de consulta.

### El nombre es deliberadamente estrecho

El borrador lo llamaba «Actualizar estado de abastecimiento», que suena a
operación sobre la OT. Lo verificado opera sobre **un componente**.

> **Regla de dominio:** *abastecimiento de la OT ≠ estado de un componente*,
> igual que *Warehouse Progress ≠ Production Progress*. Tres conceptos que
> nunca deben presentarse como el mismo número.

## 3. Detalle de W3 — la única mutación operativa alcanzable desde React

- **Flujo principal:** React envía el nuevo estado junto con el `pl_version`
  conocido como `expected_version` → el backend bloquea la fila de
  `packing_lists` y compara versiones → si coinciden, actualiza
  `estado_suministro`, escribe una fila `MovimientoAlmacen` (estado previo,
  estado nuevo, actor, marca de tiempo) y una entrada de bitácora, todo en una
  transacción.
- **Flujo alterno — edición concurrente:** las versiones no coinciden → 409 →
  React muestra «otra persona actualizó esta OT».
- **Flujo alterno — estado no permitido:** el valor no está en `SUPPLY_STATES`
  → 400.
- **Flujo alterno — Packing List archivado:** → 409.
- **RBAC en la interfaz:** el control se **oculta** por completo (no se
  deshabilita) para quien no tenga `warehouse.movements.create`.
- **Postcondición:** estado del componente cambiado, rastro de auditoría
  escrito, read models de Dashboard y Almacén lo reflejan en la siguiente
  carga.

## 4. Lo que Almacén **no** tiene hoy

```mermaid
flowchart LR
    WH(("Almacén"))
    LG(("Logística"))

    subgraph FUT["TSM CORE — FUTURE, nada construido"]
        direction TB
        F1("Crear un requerimiento formal de materiales")
        F2("Registrar una entrega parcial a producción")
        F3("Registrar el despacho de una OT")
        F4("Consultar el Kardex")
        F5("Ajustar existencias")
    end

    WH --- F1
    WH --- F2
    WH --- F4
    WH --- F5
    LG --- F3
```

| Caso | Estado | Permiso | Evidencia |
|---|---|---|---|
| F1 | FUTURE (V5.7) | por definir | sin tabla, sin servicio, sin endpoint |
| F2 | FUTURE (V5.7/5.8) | por definir | ídem |
| F3 | FUTURE | `logistics.dispatch.create/edit` — **ya sembrado** | sin tabla, sin servicio, sin endpoint |
| F4 | FUTURE | `warehouse.kardex.view` — **ya sembrado** | no existe tabla de Kardex |
| F5 | FUTURE | `warehouse.adjust` — **ya sembrado** | sin superficie |

**Hallazgo:** el rol `almacen` ya posee `warehouse.kardex.view` y
`warehouse.adjust`, y el rol `logistica` ya posee `logistics.dispatch.*`.
Son **cinco permisos concedidos hoy que no desbloquean nada**. Ver TBD-15.

## 5. Distinciones que el flujo macro de negocio exige mantener

**Almacén ≠ Logística ≠ Compras ≠ Servicios externos.** Son cuatro
responsabilidades distintas:

| Responsabilidad | Huella en TSM Core |
|---|---|
| Almacén — estado de suministro de componentes de una OT | **Existe** (parcial) |
| Logística — despacho y entrega | Sólo permisos reservados |
| Compras — proveedores, órdenes de compra | **Cero huella** |
| Servicios externos — galvanizado, pintura, tercerizados | **Cero huella** |

Ampliar Warehouse para cubrir las cuatro sería fusionar cuatro dominios en
uno. Antes de crecer el módulo hay que decidir cuál de ellos pertenece al MES.
