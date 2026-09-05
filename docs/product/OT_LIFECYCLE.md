# TSM Core — OT Lifecycle

## Contrato vigente Production V1 — decisión confirmada 2026-09-05

Esta sección reemplaza los TBD de cierre y propuestas de gates de las secciones
históricas. No cambia retrospectivamente `estado` legacy ni introduce columnas.

| Estado persistido V5 | Producción V1 | OT V1 | Acción disponible |
|---|---|---|---|
| NULL / estados activos existentes | IN_PROGRESS | ACTIVE | Al alcanzar 100%, Administrador puede terminar producción |
| COMPLETADA | COMPLETED | ACTIVE | Administrador puede cerrar OT |
| CERRADA | COMPLETED | CLOSED | Consulta; sin reapertura implícita |
| CANCELADA | No ejecutable | CANCELLED | Sin terminación/cierre V1 |

`COMPLETADA` se reutiliza como **producción terminada**, no como cierre de OT.
100% no cambia estados automáticamente. Ambos comandos requieren rol técnico
administrador activo y permiso específico (`production.complete` / `ot.close`).
Oficina sola no puede ejecutar ninguno; Oficina + Admin recibe ambos conjuntos.

La terminación calcula avance sin caché mediante el servicio existente, exige
alcance de fabricación no vacío, porcentaje físico calculable de 100% (sin usar
redondeo visual), cada componente a 100% y sesiones de fabricación cerradas.
Los componentes sin kg no se inventan: una OT sin kg calculables no puede terminar;
un componente pendiente no queda escondido por carecer de peso. Calidad (`lib`)
y Despacho (`des`) quedan fuera del cálculo y de la continuidad de fabricación.

Cerrar requiere COMPLETADA. La transacción bloquea primero OT, valida versión,
cambia estado/version y agrega BitacoraOT con actor y transición. Repetir una
acción ya satisfecha devuelve éxito sin segundo evento ni incremento; una
versión obsoleta para una transición nueva es 409. Repetir terminación tras
cierre tampoco reabre. No se cambia `estado` legacy ni se reinterpretan históricos.

COMPLETADA/CERRADA/CANCELADA bloquean cambios de producción y alcance (también
importaciones, celdas, retrospectiva, periodos, configuración y archivo legacy).
No existe recuperación administrativa implementada. Almacén conserva su flujo;
no se convierte el cierre V1 en un gate nuevo de Calidad, Despacho o Drive.

Implementación: `services/production_lifecycle.py`, adaptador API y guard legacy.
Requiere schema V5.5 existente y los permisos nuevos del catálogo. La revisión
aditiva `20260905_0026` prepara esos grants para despliegues con auto-reparación
desactivada; no añade columnas/tablas ni cambia asignaciones de usuarios.
No se ejecutó en Neon ni se ejecutan migraciones desde estos endpoints HTTP.

> **2026-09-05:** se conserva la separación entre lifecycle OT, estado de
> proceso, estado de suministro, conformidad QA y despacho. La nueva ejecución
> no cambia `CatalogoOT.estado` ni infiere `estado_operacional`. Finalizar un
> proceso NO completa/cierra la OT. Si lifecycle V5 ya es COMPLETADA, CERRADA o
> CANCELADA, los nuevos comandos no permiten ejecutar. No se añadió transición
> automática ni servicio de lifecycle mientras autoridades/gates sigan TBD.
> Un bloqueo es ortogonal; incidencia no es bloqueo automático. El porcentaje
> físico excluye `des`, y ni 100% físico ni `lib=100%` prueban conformidad o salida.

> Status: MIXED — CURRENT and INTENDED are two different, non-overlapping
> state machines. Do not merge them. · Last verified: 2026-09-04
> Primary sources: `backend/models/catalogo_ot.py` (verified schema/constraints),
> `backend/controllers/gestion_ot_controller.py`, `docs/TSM_CORE_OPERATING_MODEL.md` §4,
> `docs/architecture/TSM_CORE_MASTER_BLUEPRINT.md` §4, `docs/diagrams/TSM_CORE_OT_STATE_MACHINE.md`
>
> This is the **lifecycle authority**. `docs/diagrams/TSM_CORE_OT_LIFECYCLE.md`
> (older) and `TSM_CORE_OT_STATE_MACHINE.md` are diagram-form companions —
> this document is the narrative/table source of truth; the diagrams are
> kept and cross-linked, not duplicated here.

## CURRENT lifecycle (what actually runs)

`catalogo_ot.estado` is a plain `String(30)` column. The controller
(`gestion_ot_controller.py`) restricts it to exactly three values via
`ALLOWED_OT_STATES`:

```
No Empezado ⇄ En Proceso ⇄ Terminado
```

| State | Meaning | Entry condition | Who may set it | Derived from progress? |
|---|---|---|---|---|
| `No Empezado` | Default/initial label | OT created | Free-text selector in the OT edit form (`ot.edit`) | No |
| `En Proceso` | Manually marked as active | Any authorized edit | `ot.edit` | No |
| `Terminado` | Manually marked as finished | Any authorized edit | `ot.edit` | No |

**This is a free-text field with a controller-enforced allow-list, not a
governed state machine.** There are no preconditions, no gates, no events
emitted on transition beyond the generic `EventoAuditoria` row the edit
endpoint may write. A `Terminado` OT can have 40% weighted physical progress;
an `En Proceso` OT can have 100%. Nothing in the current codebase derives
`estado` from progress, from Packing List completeness, or from anything
else — it is a manual administrative label (Master Blueprint §4.2).

Orthogonal to `estado`:

- **`archivado`** (+ `fecha_archivado`, `archivado_por_id`) — a separate
  soft-delete/visibility flag. It does not require any particular `estado`
  value.
- **`estado_operacional`** — see next section. **Exists in the schema with a
  real CHECK constraint but is never read or written by any controller or
  service** (verified: no `estado_operacional` reference in
  `backend/controllers/**` or `backend/services/**` outside the model
  definition itself and its migration).
- **`bloqueos_ot`** (`BloqueoOT` model) — a real table with real columns
  (scope, motivo, severidad, resolved-by, resolution) and a real check
  constraint enforcing resolution-field consistency. **Also never read or
  written by any controller.** It exists in the schema, unused.

## INTENDED lifecycle (Operating Model §4, approved design)

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: WorkOrderCreated
    BORRADOR --> PREPARACION: validar datos iniciales
    PREPARACION --> EN_EJECUCION: liberar ejecución
    EN_EJECUCION --> EN_FINALIZACION: completar fabricación
    EN_FINALIZACION --> COMPLETADA: cumplir puertas aplicables
    COMPLETADA --> CERRADA: cierre formal
    BORRADOR --> CANCELADA: cancelar con motivo
    PREPARACION --> CANCELADA: cancelar con motivo
    EN_EJECUCION --> CANCELADA: cancelar excepcionalmente
    EN_FINALIZACION --> CANCELADA: cancelar excepcionalmente
    CERRADA --> [*]
    CANCELADA --> [*]
```

| State | Meaning | Entry condition | Editable while here | Capability |
|---|---|---|---|---|
| `BORRADOR` | Identity/basic data not yet released | OT created | Master data, dates | `orders.create` |
| `PREPARACION` | PL, classification, routes, requirements being prepared | Explicit transition from `BORRADOR` | Operational configuration | `orders.prepare` |
| `EN_EJECUCION` | Work released to the floor | Minimum preparation confirmed (published PL + assigned route) | Progress, personnel, incidents | `production.release` |
| `EN_FINALIZACION` | Fabrication done; gates pending | Fabrication complete | Quality/delivery/documentation | `production.complete` |
| `COMPLETADA` | All applicable gates satisfied | Automatic validation + responsible confirmation | Only controlled corrections | `orders.complete` |
| `CERRADA` | Formal administrative close | OT completed + authorized closure | Consultation + audited exceptional adjustments only | `orders.close` |
| `CANCELADA` | Will not continue | Cancellation with mandatory reason | Consultation only | `orders.cancel` |

`BLOQUEADA` is deliberately **not** a lifecycle state — it is a parallel
condition with reason/responsible/date/resolution (an OT can be
`EN_EJECUCION` *and* blocked by missing material at the same time).
`ARCHIVADA` stays a visibility/retention condition, not a productive result.

Gate rule: the core only requires Production complete. Warehouse/Calidad/
Logística gates only block closure if that module is enabled *and* the OT
declares that gate applicable — no module can silently add a mandatory gate.

## The gap between the two

| # | Incompatibility | Status |
|---|---|---|
| 1 | Free, non-derived `estado` vs. the governed 7-state lifecycle above | Gap P0-02, ABIERTO |
| 2 | `catalogo_ot.estado_operacional` and `bloqueos_ot` exist in the DB schema (with real CHECK constraints, added in the V5.1 migration `20260830_0020`) but are never read/written by application code | Confirmed by this audit — schema ahead of application code |
| 3 | No `WorkOrderLifecycleService` (or equivalent transition/validation/event layer) exists | Confirmed — no such file under `backend/services/` |
| 4 | RBAC lifecycle capabilities (`orders.prepare`, `production.release`, `orders.complete`, `orders.close`, `orders.cancel`, `orders.block`) named in the Operating Model **do not exist** in `backend/utils/rbac_catalog.py` (verified: none of these six keys appear in the 44-entry `PERMISSION_SEED`) | Confirmed absent |

## Unresolved contradictions (not silently resolved here)

1. **Cancel from `COMPLETADA`?** The Operating Model's prose says "any
   non-terminal state," but its own frozen diagram only draws cancellation
   edges from `BORRADOR`/`PREPARACION`/`EN_EJECUCION`/`EN_FINALIZACION`
   (matching the table above, which excludes `COMPLETADA`). **TBD-01** —
   see [PRODUCT_DECISIONS_TBD.md](PRODUCT_DECISIONS_TBD.md).
2. **Does the UI auto-chain `BORRADOR → PREPARACION`?** Design intent is an
   explicit transition, not automatic. **TBD-02.**
3. **`estado_operacional` DB constraint already restricts values to exactly
   the 7 lifecycle states** (`ck_catalogo_ot_estado_operacional_v5`,
   verified in the model/migration), plus a second constraint tying
   `CANCELADA` to having `motivo_cancelacion` + `cancelada_por_nombre` +
   `fecha_cancelacion` all set. **This means the schema-level plumbing for
   the intended lifecycle is already built and constrained correctly** — the
   only missing piece is application code that reads/writes it. This is a
   materially smaller lift than building the column from scratch, and is
   worth highlighting to whoever picks up Gap P0-02.

## Recommended reading order for implementers

1. This document (current vs. intended, the gap).
2. [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) P0-02 for the concrete action plan.
3. `docs/diagrams/TSM_CORE_OT_STATE_MACHINE.md` for the frozen visual contract.
4. `docs/TSM_CORE_OPERATING_MODEL.md` §4 for full transition-table detail
   including precondition/capability pairs.
