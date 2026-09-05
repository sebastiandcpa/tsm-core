# Diagrama de casos de uso — Órdenes y Producción CURRENT

> Status: CURRENT + LEGACY-ONLY · Verificado contra código: 2026-09-04
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
> Detalle: [`../product/USE_CASE_CURRENT.md`](../product/USE_CASE_CURRENT.md)
> Futuro de este mismo dominio:
> [`use-cases-production-future.md`](use-cases-production-future.md)

## 1. Órdenes + Producción + Seguimiento — lo alcanzable desde React

```mermaid
flowchart LR
    PO(("Producción Oficina"))
    PP(("Producción Planta"))
    PL(("Planeamiento"))
    QA(("Calidad"))
    GE(("Gerencia /<br/>Administración"))

    subgraph TSM["TSM CORE — Órdenes y Producción"]
        direction TB
        O1("Consultar el catálogo de OT")
        O2("Consultar el detalle de una OT")
        P1("Consultar la cola de ejecución de producción")
        P2("Consultar el workspace de producción de una OT")
        P3("Consultar el seguimiento de producción")
        R2("Generar el reporte fotográfico de una OT")
    end

    PO --- O1
    PO --- O2
    PO --- P1
    PO --- P2
    PO --- P3
    PO --- R2

    PP --- O1
    PP --- O2
    PP --- P1
    PP --- P2
    PP --- P3

    PL --- O1
    PL --- O2
    PL --- P1
    PL --- P2
    PL --- P3

    QA --- O1
    QA --- O2
    QA --- P1
    QA --- P2
    QA --- P3

    GE --- O1
    GE --- O2
    GE --- P3
```

### Notas de modelado

- **`Consultar el detalle de una OT` NO es `<<include>>` de `Consultar el
  catálogo de OT`.** Verificado: son rutas React independientes
  (`/orders`, `/orders/:orderId`) sobre endpoints independientes
  (`GET /api/v1/orders`, `GET /api/v1/orders/<id>`), el detalle es enlazable
  directamente y se alcanza también desde Producción y Almacén. Navegar entre
  pantallas no es una relación UML.
- **`Calidad` aparece aquí como actor CURRENT.** El rol `calidad` tiene
  `production.view` y `production.progress.view`. Hoy Calidad puede consultar
  toda la producción; lo que no puede es inspeccionar, porque ese módulo no
  existe.
- **`Planeamiento` también.** El rol tiene `production.view`; lo que no tiene
  es superficie de planeamiento.
- **Todo este diagrama es de sólo lectura.** No hay ni un caso de escritura de
  producción alcanzable desde React.

---

## 2. Producción LEGACY-ONLY — existe, nadie puede llegar

Estos endpoints están registrados en `backend/app.py` y **responden hoy**.
**Ninguna pantalla React los llama.** No son casos de uso del producto actual;
se dibujan para dimensionar honestamente la paridad perdida en el cutover.

```mermaid
flowchart LR
    PO(("Producción Oficina<br/>— sólo vía cliente HTTP —"))

    subgraph LEG["TSM CORE — superficie legacy sin UI"]
        direction TB
        L1("Crear, editar y archivar una OT")
        L2("Actualizar la fecha de término de una OT")
        L3("Actualizar una celda de avance")
        L4("Capturar ejecución retrospectiva")
        L5("Configurar los procesos de una OT")
        L6("Importar un Packing List desde Excel")
        L7("Gestionar contenedores de Packing List")
        L8("Consultar el avance de una OT")
        L9("Consultar y crear personal de producción")
        L10("Registrar y consultar mensajes de una OT")
    end

    PO --- L1
    PO --- L2
    PO --- L3
    PO --- L4
    PO --- L5
    PO --- L6
    PO --- L7
    PO --- L8
    PO --- L9
    PO --- L10
```

| Caso | Endpoint | Permiso |
|---|---|---|
| L1 | `POST /catalogo-ot/guardar`, `POST /catalogo-ot/eliminar/<id>` | `ot.edit` / `ot.archive` |
| L2 | `PUT /api/produccion/ot/<id>/fecha-termino` | `ot.edit` |
| L3 | `POST /api/produccion/actualizar_celda` | `production.edit` |
| L4 | `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | `production.edit` |
| L5 | `PUT /api/produccion/ot/<id>/configuracion-procesos` | `production.process.edit` |
| L6 | `POST /api/produccion/importar` | `production.edit` |
| L7 | `POST/PUT/DELETE /api/produccion/packing_lists*` | `production.edit` |
| L8 | `GET /api/produccion/ot/<id>/avance` | `production.summary.view` |
| L9 | `GET/POST /api/produccion/personal` | — / `production.personnel.assign` |
| L10 | `GET /api/mensajes/<ot>`, `POST /api/mensajes/enviar`, `DELETE /api/mensajes/eliminar/<id>` | `messages.view` / `messages.write` |

### Tres hallazgos que este diagrama hace visibles

1. **L3 es una mutación real de avance de producción** que no figuraba en
   ningún catálogo de casos de uso previo. Alguien con `production.edit` y una
   sesión válida puede modificar avance productivo hoy mismo, sin pasar por
   ninguna pantalla.
2. **L1 significa que crear una OT no es alcanzable desde React.** La operación
   raíz del sistema —dar de alta una Orden de Trabajo— sólo existe como
   endpoint legacy.
3. **L4 tiene una regla de dominio que hay que preservar en cualquier
   migración:** actualiza `ProcessProgress`, reconcilia asignaciones y añade
   **un** evento `PRODUCTION_ADJUSTED` con `entry_mode=RETROSPECTIVE_MANUAL`;
   **no** crea `WorkSession` y **no** retrofecha eventos `PROCESS_STARTED`. La
   producción retrospectiva nunca debe fabricar marcas de tiempo históricas.

## 3. Reglas de dominio que ningún diagrama debe contradecir

- **Assignment ≠ WorkSession ≠ ProductionEvent ≠ Tareo.** Cuatro conceptos
  distintos, cuatro tablas distintas.
- **Una combinación componente/proceso = una fila de avance.** Varias personas
  participan mediante asignaciones; nunca se duplican componentes ni filas de
  avance por trabajador.
- **Cambiar de personal responsable no implica proceso completado.** La
  asignación previa se cierra como `CANCELADA`, no como `COMPLETADA`.
- **Warehouse Progress ≠ Production Progress.**
