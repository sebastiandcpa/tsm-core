# Database V5 — V4/V5.3 Compatibility Strategy

Runtime scope, updated 2026-10-08: the legacy mapper checks below preserve
the migration transition. The current application requires at least
`MINIMUM_SUPPORTED_REVISION` in `utils/schema_capabilities.py`; an unchanged
V4 database correctly reports `/health/ready` as unavailable. The integration
check verifies the restored V4 copy, upgrades that isolated copy through
Alembic, checks preservation of existing data, and then reads the current APIs.

## Problem

During the additive migration window, application code can be newer than the
database selected by `DATABASE_URL`. A normal SQLAlchemy entity query selects
every non-deferred mapped column. Therefore, adding these attributes directly
to the legacy mappers made a V4 read fail before any V5 behavior was used:

- `CatalogoOT`: `estado_operacional`, cancellation reason, actor snapshot and
  cancellation timestamp;
- `PackingList`: V5 lifecycle `estado`;
- `ImportacionPackingList`: candidate status and resolution metadata;
- `ComponenteOT`: `revision_item_id`.

The new V5-only tables do not affect legacy reads by themselves because their
relationships are lazy and no V4 controller queries them automatically.

## Transition contract

```text
V4 code/schema                     V5.3 code/schema
       │                                  │
       ├── legacy reads/writes            ├── legacy fields remain available
       ├── estado is authoritative        ├── V5 fields and revision reads work
       └── no V5 SQL emitted              └── estado_operacional may remain NULL
                         │
                         ▼
               one application codebase
               + cached schema capability
```

The normal application database is never upgraded or repaired by this
compatibility layer. Alembic remains the only V5 schema authority.

## Implementation

`utils/schema_capabilities.py` reads `alembic_version` once for the active
engine and caches explicit capabilities:

- `supports_v5_foundations` from `20260830_0020`;
- `supports_v5_packing_list_revisions` from `20260830_0021`.
- `supports_v5_production_route_versions` from `20260830_0023`;
- `supports_v5_production_execution` from `20260830_0024`;
- `supports_v5_production_backfill` from `20260830_0025`.

It does not inspect columns per request and does not use `ProgrammingError` as
control flow.

Columns introduced by V5.1–V5.3 live in explicit V5 view mappers over the same
SQLAlchemy tables (`CatalogoOTV5`, `PackingListV5`,
`ImportacionPackingListV5` and `ComponenteOTV5`). The established mappers keep
only V4 properties. Legacy entity reads, inserts and updates therefore do not
emit V5 column names, including in PostgreSQL `RETURNING` clauses.

V5.4–V5.6 extend the same narrow pattern with `ProcesoProduccionV5`,
`AvanceElementoProcesoV5` and `AsignacionPersonalProcesoV5`. The legacy
mappers still do not select `cuenta_avance_fisico`, route-version links,
execution state or assignment lifecycle columns on a V4 database. New V5-only
tables are registered normally because legacy controllers never query them.

`utils/production_progress.py` remains the only aggregate-progress formula.
It reads frozen route-version weights only when the cached V5.4 capability is
available; otherwise it retains the V4 `ruta_procesos` and JSON fallback.

Serialization loads the corresponding V5 view only when the cached Alembic
capability says the active schema supports it. Packing List archive and import
flows use the same capability before updating V5 status through those view
mappers. No controller or application was duplicated.

## State semantics

On V4, `catalogo_ot.estado` remains the available source. On V5.1+, the legacy
state remains present while `estado_operacional` may legitimately be `NULL`.
The compatibility layer never derives one from the other and therefore does
not invent mappings for ambiguous lifecycle values.

## Verification

The transition is covered at three levels:

1. compiled ORM selects prove V5 columns are absent from legacy entity reads;
2. capability and serialization tests prove the correct V4/V5 branch;
3. an opt-in PostgreSQL integration test performs rolled-back legacy inserts
   on the isolated restored V4 database, verifies its unavailable readiness,
   runs the real Alembic upgrade, compares existing identities, quantities and
   relationships in eight domain tables, and reads Dashboard summary,
   Dashboard operations and the JSON catalog `/api/v1/orders`. Automatic
   schema repair remains disabled throughout.

The integration test refuses every target except
`localhost/tsm_core_v5_restore_test`.
It also rejects a target configured as the normal application or migration
database. Running the integration test applies migrations to the explicitly
selected restored test copy; create a separate copy before invoking it.

The 2026-10-08 local run restored the existing historical hybrid laboratory
(`20260824_0014`) onto an independent PostgreSQL server, verified identical
row counts in its 20 tables, and upgraded it to `20261006_0091`. Original
compared facts survived in all eight domain tables. This is evidence from a
local historical fixture, not a production backup or an Azure recovery drill.

## Removal criteria

This fallback can be removed only after:

- every supported deployment has migrated to at least V5.3;
- route-version and execution dual reads have completed their observation
  period through V5.6;
- reconciliation has approved lifecycle mappings;
- legacy read/write paths have been replaced by the authorized V5 services;
- compatibility metrics show no V4 connection;
- the later contract/cleanup migration is separately approved.

Removal must not happen as part of V5.4 merely because route versioning begins.
