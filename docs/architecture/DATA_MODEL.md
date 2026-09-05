# TSM Core — Data Model

> Status: CURRENT · Last verified against source: 2026-09-04 (full model +
> migration inventory verified directly against `backend/models/*.py` and
> `backend/migrations/versions/*.py`)
>
> This is the **persistence authority**. Business meaning lives in
> [`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) and
> [`../product/BUSINESS_GLOSSARY.md`](../product/BUSINESS_GLOSSARY.md) — this
> document is columns, types, constraints, and migration lineage only.
> ERD: [`../diagrams/data-model.md`](../diagrams/data-model.md).

## Migration chain

25 linear Alembic revisions, no branches, head **`20260830_0025`**
("V5.6 reconcile inherited production snapshots without inventing history"),
in `backend/migrations/versions/`. `pytest.ini` + CI apply them with
`flask db upgrade` against a real disposable Postgres before running tests.
Full chain: [`../operations/DATABASE_MIGRATIONS.md`](../operations/DATABASE_MIGRATIONS.md).

Engine config (`backend/app.py`, not `db_config.py` — that file only
instantiates the shared `SQLAlchemy()` singleton): `pool_pre_ping=True`,
`pool_recycle=300`, `pool_size` and `max_overflow` from env
(`DB_POOL_SIZE`/`DB_MAX_OVERFLOW`, default 5/5).

## Table inventory by domain

### RBAC / users (`backend/models/usuario.py`)

| Table | PK | Notable constraints |
|---|---|---|
| `usuarios` | `id` | unique `username` |
| `roles_sistema` | `id` | unique `clave` |
| `permisos_sistema` | `id` | unique `clave` |
| `usuario_roles` | `(usuario_id, rol_id)` | both FKs CASCADE |
| `rol_permisos` | `(rol_id, permiso_id)` | both FKs CASCADE |

### OT / system / audit (`backend/models/catalogo_ot.py`)

| Table | PK | Notable constraints |
|---|---|---|
| `catalogo_ot` | `item` | unique `ot`; `version >= 1`; `fecha_termino >= fecha_iniciado`; `estado_operacional` ∈ 7 lifecycle values or NULL; cancellation-field all-or-nothing check |
| `system_installation` | `id` (singleton, `id=1` enforced) | — |
| `system_modules` | `(installation_id, module_key)` | `classification` ∈ `CORE`/`OPTIONAL`; `CORE ⇒ enabled` |
| `bloqueos_ot` | `id` | `severidad` ∈ 4 values; resolved⇔resolution fields set; index `(ot_id, fecha_bloqueo)` |
| `eventos_auditoria` | `id` | indexes `(entidad_tipo, entidad_id, fecha_creacion)`, `(ot_id, fecha_creacion)` |

### Document tracking (`backend/models/documento_seguimiento.py`)

| Table | PK | Notable constraints |
|---|---|---|
| `documentos_seguimiento` | `id` | unique `(ot_id, categoria)`; `categoria` ∈ `planos`/`otros` |

### Packing List / production execution (`backend/models/produccion.py`, 1407 lines — the largest model file)

| Table | PK | Notable constraints |
|---|---|---|
| `packing_lists` | `id` | unique `(ot_id, orden)`; `orden >= 0`; `version >= 1`; `estado` ∈ `BORRADOR/ACTIVO/ARCHIVADO` |
| `componentes_ot` | `id` | `*_real` columns range-checked `0..cantidad`; `fecha_termino_real >= fecha_inicio_real`; unique `revision_item_id` |
| `personal_produccion` | `id` | unique `nombre_clave`; index `(activo, nombre)` |
| `bitacora_ot` | `id` | index `(ot_id, fecha_creacion)` |
| `movimientos_almacen` | `id` | indexes `(ot_id, fecha_creacion)`, `(componente_id, fecha_creacion)` |
| `fotos_seguimiento` | `id` | unique `(ot_id, drive_file_id)`; `orden >= 0` |
| `procesos_produccion` | `id` | unique `codigo`; `0 <= peso_default <= 100` |
| `rutas_produccion` | `id` | unique `codigo` |
| `ruta_procesos` | `id` | unique `(ruta_id, proceso_id)`, unique `(ruta_id, orden)`; peso 0–100 |
| `ruta_versiones` | `id` | unique `(ruta_id, numero_version)`; `estado` ∈ `BORRADOR/PUBLICADA/RETIRADA`; **partial unique** — at most one `es_actual=true` per `ruta_id` |
| `ruta_version_procesos` | `id` | unique `(ruta_version_id, proceso_id)`, unique `(ruta_version_id, orden)` |
| `importaciones_packing_list` | `id` | `estado` ∈ 5 values; terminal state ⇒ `fecha_resolucion` set |
| `packing_list_revisions` | `id` | unique `(pl_id, numero_revision)`; `origen_revision` ∈ 3 values; **partial unique** — at most one `ACTIVA` per `pl_id`; self-referential `superada_por_revision_id` |
| `packing_list_revision_items` | `id` | unique `(revision_id, linea_numero)`, unique `(revision_id, clave_origen)`; `categoria` ∈ 4 values; `gestionable_almacen ⇒ categoria ∈ {PERNERIA, SUMINISTRO}` |
| `avance_elemento_proceso` | `id` | **unique `(componente_id, proceso_id)`** — the one-progress-row-per-pair invariant |
| `asignaciones_personal_proceso` | `id` | **partial unique** — one active/pending assignment per `(avance_id, personal_id)` |
| `sesiones_personal_proceso` | `id` | `estado` ∈ 4 values; terminal ⇒ `fin` set; **partial unique** — one non-terminal session per `asignacion_id` |
| `eventos_produccion` | `id` | unique `idempotency_key`; `tipo_evento` ∈ 8 values; **append-only enforced by DB trigger** (`before_update`/`before_delete` SQLAlchemy listener raises) |
| `incidencias_produccion` | `id` | `severidad` ∈ 4, `estado` ∈ 4; index `(ot_id, estado)` |

Several tables have a **"V5 shadow class"** (`CatalogoOTV5`,
`PackingListV5`, `ComponenteOTV5`, `ProcesoProduccionV5`,
`ImportacionPackingListV5`, `AvanceElementoProcesoV5`,
`AsignacionPersonalProcesoV5`) — these declare `__table__ =
OriginalClass.__table__` and are **not separate tables**; they are
capability-gated read views over the same rows, used where a
schema-capability check must happen before touching newer columns. Do not
count them as additional tables in any table-count claim.

## Data dictionary — core production tables (full detail)

### `catalogo_ot`

| Field | Type | Null | Notes |
|---|---|---|---|
| item (PK) | Integer | No | |
| ot | String(50) | No | unique |
| cliente | String(100) | No | |
| fecha_iniciado | Date | No | |
| fecha_termino | Date | Yes | |
| descripcion | Text | Yes | |
| estado | String(30) | Yes* | default `'En Proceso'`; controller restricts to 3 values — see [OT_LIFECYCLE.md](../product/OT_LIFECYCLE.md) |
| version | Integer | No | optimistic concurrency, default 1 |
| process_weights, active_processes | JSON | No | legacy per-OT process config, superseded in intent by Route Version |
| archivado, fecha_archivado, archivado_por_id | bool/datetime/FK | mixed | soft-delete, orthogonal to `estado` |
| estado_operacional | String(25) | Yes | **unused** — 7-value intended lifecycle, constrained but never written |
| motivo_cancelacion, cancelada_por_id/nombre, fecha_cancelacion | mixed | Yes | **unused** — paired with `estado_operacional='CANCELADA'` |

\* nullable at the column level; the controller never leaves it null in practice.

### `avance_elemento_proceso` (the progress aggregate)

| Field | Type | Null | Notes |
|---|---|---|---|
| id (PK) | Integer | No | |
| componente_id | Integer FK | No | → `componentes_ot.id`, CASCADE |
| proceso_id | Integer FK | No | → `procesos_produccion.id`, RESTRICT |
| orden | Integer | No | |
| aplica | Boolean | No | whether this process applies to this component |
| cantidad_completada | Integer | Yes | `NULL` = not yet touched, distinct from `0` |
| fecha_inicio, fecha_fin | Date | Yes | real dates, DB precision, never fabricated |
| ruta_version_proceso_id | Integer FK | Yes | → `ruta_version_procesos.id`, RESTRICT (V5.6 addition) |
| estado | String(16) | No | default `'PENDIENTE'` |

Unique on `(componente_id, proceso_id)` — this is the schema-level guarantee
behind "one component/process combination = one progress row."

### `eventos_produccion` (append-only ledger)

| Field | Type | Null | Notes |
|---|---|---|---|
| id (PK) | Integer | No | |
| ot_id, avance_id | Integer FK | No | RESTRICT |
| asignacion_id, sesion_id | Integer FK | Yes | RESTRICT |
| tipo_evento | String(40) | No | 8 allowed values |
| cantidad_delta | Numeric(14,3) | Yes | required when `tipo_evento='PRODUCTION_PROGRESS_RECORDED'` |
| motivo | Text | Yes | |
| payload_json | JSON | No | default `{}` |
| idempotency_key | String(160) | No | **unique** |
| fecha_hora | DateTime(tz) | No | default now |

For the remaining tables' full column lists, see the model source directly
(`backend/models/produccion.py`, `catalogo_ot.py`, `usuario.py`,
`documento_seguimiento.py`) — each class is self-documenting with explicit
`db.Column` declarations and inline `__table_args__`.

## ERD

See [`../diagrams/data-model.md`](../diagrams/data-model.md) for the Mermaid
`erDiagram`. It intentionally shows only PK/FK columns and cardinality, not
every field — full field detail is the table above, not the diagram.

## Distinguishing "current schema" from "desired domain model"

Every table in this document exists in the database today (verified via the
model files, which map 1:1 to applied migrations through `20260830_0025`).
**Existing in the schema is not the same as being used** — see the "unused
but constrained" callouts above (`estado_operacional`, `bloqueos_ot`,
`packing_list_revisions`/`items`, `ruta_versiones`/`ruta_version_procesos`,
`sesiones_personal_proceso`, `incidencias_produccion`). Cross-reference
[`DOMAIN_MODEL.md`](DOMAIN_MODEL.md) and
[`IMPLEMENTATION_GAPS.md`](TSM_CORE_IMPLEMENTATION_GAPS.md) before assuming a table's
presence means a feature works.
