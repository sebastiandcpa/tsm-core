# Diagrama de casos de uso — Ejecución de producción FUTURE

> Status: BLOCKED / INTENDED — **nada de esto es alcanzable hoy**
> Verificado contra código: 2026-09-04
> Convención de notación: [`use-cases-current.md`](use-cases-current.md)
> Detalle: [`../product/USE_CASE_FUTURE.md`](../product/USE_CASE_FUTURE.md)
> Gaps: [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
>
> **No usar este diagrama en demos, onboarding ni material de venta.**

## 1. Estado real verificado

`backend/services/production_execution_service.py` implementa **14 comandos**.
Búsqueda de llamadores en `backend/controllers/`: **uno solo**
(`capture_retrospective_execution`). `ProductionRouteService` (5 métodos):
**cero** llamadores.

**13 de 14 comandos no tienen ninguna superficie HTTP.** El backend está por
delante de la API y de React — pero *tener un método interno no es ser
CURRENT*. Para el usuario, nada de esto existe.

## 2. Cadena de dominio (verificada contra el repositorio)

```mermaid
flowchart LR
    OT["OT"] --> PL["Packing List"] --> C["Componente"]
    C --> RV["Versión de Ruta"] --> RS["Paso de Ruta"]
    RS --> AS["Assignment"] --> WS["WorkSession"] --> PE["ProductionEvent"]
    PE --> AV["Avance productivo"]
```

Tablas confirmadas: `catalogo_ot`, `packing_lists`, `componentes_ot`,
`ruta_versiones`, `ruta_version_procesos`, `asignaciones_personal_proceso`,
`sesiones_personal_proceso`, `eventos_produccion`, `avance_elemento_proceso`.

> Este **no** es un diagrama de casos de uso: es la cadena de entidades, que se
> incluye porque explica por qué los casos de abajo dependen unos de otros.

## 3. Casos de uso de ejecución — FUTURE

```mermaid
flowchart LR
    OP(("Operario"))
    SU(("Supervisor de Planta /<br/>Coordinador"))
    PO(("Producción Oficina"))

    subgraph TSM["TSM CORE — ejecución de producción, NO CONSTRUIDA"]
        direction TB
        F1("Asignar trabajo a personal de producción")
        F2("Consultar el trabajo asignado")
        F3("Ejecutar el trabajo asignado")
        F4("Registrar avance de producción")
        F5("Ajustar avance con motivo")
        F6("Gestionar una incidencia de producción")
        F7("Definir, versionar y publicar una ruta")
        F8("Publicar una revisión inmutable de Packing List")
        FO("Transicionar el estado de una OT")
    end

    SU --- F1
    SU --- F5
    SU --- F6
    OP --- F2
    OP --- F3
    OP --- F4
    OP --- F6
    PO --- F7
    PO --- F8
    PO --- FO
```

| Caso | Estado | Lógica existente | Superficie HTTP | Gap |
|---|---|---|---|---|
| F1 Asignar trabajo | BLOCKED | `assign`, `finish_assignment` | legacy parcial, sin `/api/v1` ni UI | P1-04 |
| F2 Consultar trabajo asignado | BLOCKED | ningún read model del operario | ninguna | P0-01 |
| F3 Ejecutar trabajo asignado | BLOCKED | `open/pause/resume/close/annul_session` | **ninguna** | **P0-01** |
| F4 Registrar avance | BLOCKED | `record_progress`, `complete_process` | **ninguna** | **P0-01** |
| F5 Ajustar avance con motivo | BLOCKED | `adjust_progress` | **ninguna** | P0-01 |
| F6 Gestionar incidencia | BLOCKED | `ProductionIncidentService` + tabla migrada | **ninguna** | P1-03 |
| F7 Rutas | BLOCKED | `ProductionRouteService` (5 métodos) | **ninguna** | P1-02 |
| F8 Revisión de Packing List | BLOCKED | tablas migradas, sin leer | ninguna en el circuito de revisiones | P1-01/P1-07 |
| FO Lifecycle de OT | **INTENDED** | **ninguna** | ninguna, y **sin claves de permiso** | P0-02 |

## 4. Decisiones de modelado

### `Ejecutar el trabajo asignado` es **un** caso, no cuatro

El borrador tenía Iniciar / Pausar / Reanudar / Finalizar como cuatro casos.
Son cuatro operaciones sobre **un** objeto (`SesionPersonalProceso`), por **un**
actor, con **un** objetivo. Como casos de uso son pasos de flujo:

1. Iniciar → `open_session` crea la sesión **y** un evento `PROCESS_STARTED` en
   una transacción, idempotente vía `idempotency_key`.
2. Pausar → `pause_session` (motivo opcional).
3. Reanudar → `resume_session`.
4. Finalizar → `close_session` (observación opcional).
5. *Alterno:* anular una sesión abierta por error → `annul_session`.

El **catálogo** conserva los identificadores finos porque mapean 1:1 con
métodos ya implementados, y eso es lo que hace falta para planificar. El
**diagrama** muestra un solo caso, porque cuatro burbujas para una pantalla
serían ruido.

### Ninguna flecha entre Iniciar, Pausar y Reanudar

Eso sería secuencia temporal. UML de casos de uso no la representa. La
secuencia vive en
[`TSM_CORE_WORK_SESSION_STATE_MACHINE.md`](TSM_CORE_WORK_SESSION_STATE_MACHINE.md),
que es el diagrama correcto para expresarla.

### Caso descartado: «Supervisar ejecución de OT»

Agrupaba asignar personal, vigilar sesiones, revisar eventos y resolver
incidencias. Eso es el **puesto** de un supervisor, no un objetivo acotado. Su
contenido está repartido entre F1, F5 y F6, más los casos de consulta que ya
son CURRENT (`Consultar el seguimiento de producción`,
`Consultar el workspace de producción de una OT`).

### Sin `<<include>>` ni `<<extend>>`

Ninguno se justifica en este dominio. Registrar avance no incluye
obligatoriamente ejecutar el trabajo: son alcanzables por separado y por
actores potencialmente distintos.

## 5. El obstáculo del Operario es estructural, no de permisos

El rol `produccion_planta` —el candidato natural para el operario— tiene ocho
permisos y **todos son de lectura**:

```
ot.view · production.view · production.summary.view · production.progress.view
messages.view · documents.view · photos.view · reports.view
```

`production.edit` pertenece **sólo** a `produccion_oficina`. Aunque mañana
existieran todos los endpoints de F3 y F4, **el operario no tendría permiso
para llamarlos**.

Esto es una decisión de producto pendiente, no un bug: ¿se le concede al
operario un permiso de ejecución acotado (`production.execute`), o la ejecución
la registra siempre un supervisor? Ver **TBD-14**.

## 6. Orden de dependencias

```mermaid
flowchart TB
    FO("Transicionar el estado de una OT<br/>INTENDED · P0-02")
    F7("Definir y publicar rutas<br/>BLOCKED · P1-02")
    F8("Publicar revisión de Packing List<br/>BLOCKED · P1-01")
    F1("Asignar trabajo<br/>BLOCKED · P1-04")
    F3("Ejecutar el trabajo asignado<br/>BLOCKED · P0-01")
    F4("Registrar avance<br/>BLOCKED · P0-01")
    QA("Inspeccionar calidad<br/>FUTURE")
    TA("Tareo<br/>INTENDED, diferido")
    DE("Registrar despacho<br/>FUTURE")

    F8 --> F1
    F7 --> F1
    F1 --> F3
    F3 --> F4
    F4 --> QA
    F4 --> TA
    FO --> QA
    FO --> DE
```

**Consecuencia práctica:** construir Calidad, Tareo o Planeamiento antes de F3
y F4 produciría módulos sin datos reales que los alimenten — es decir, módulos
que sólo podrían demostrarse con datos ficticios. Tareo está correctamente
diferido por esta razón exacta.

## 7. Reglas de dominio que la implementación debe respetar

- **Assignment ≠ WorkSession ≠ ProductionEvent ≠ Tareo.**
- **Una combinación componente/proceso = una fila de avance.** Varias personas
  participan mediante asignaciones; **nunca** se duplican componentes ni filas
  de avance por trabajador.
- **Al designar un nuevo responsable**, la asignación previa se cierra como
  `CANCELADA`, **no** como `COMPLETADA`. Cambiar de personal responsable no
  implica proceso terminado.
- **El avance registrado no puede exceder la cantidad requerida** del
  componente.
- **Una incidencia no bloquea la OT automáticamente.** Reportar ≠ bloquear.
- **La producción retrospectiva no fabrica marcas de tiempo históricas**, no
  crea `WorkSession` y no retrofecha `PROCESS_STARTED`.
- **Personal inactivo** puede conservar referencias históricas pero **no puede
  recibir asignaciones nuevas**.
- **Un contenedor de Packing List ≠ una revisión. Un Excel ≠ una revisión.**
  Una revisión nueva puede sustituir a otra, pero las referencias históricas de
  producción y almacén deben permanecer intactas.
