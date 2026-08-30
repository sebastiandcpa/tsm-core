# Database V5.3 — Implementation Report

**Status:** implemented and verified in the isolated local laboratory.

**Scope boundary:** this report ends at V5.3. V5.4 and later stages were not
implemented. Neon and Azure were not accessed.

## Safety boundary

- target host: `localhost`;
- migration database: `tsm_core_v5_migration_test`;
- restore/empty-install database: `tsm_core_v5_restore_test`;
- migration role: `tsm_v5_migrator`;
- production or primary database: `false`;
- credentials and connection strings are intentionally omitted.

## Backup and restore evidence

An isolated synthetic V4 fixture was created at Alembic revision
`20260828_0019`. It covered:

- work order and Packing Lists;
- fabrication, fastener and supply components;
- normalized process progress;
- production personnel and assignment;
- legacy Warehouse movement;
- users and RBAC assignment;
- photos, documents and legacy work-order log.

A PostgreSQL custom-format backup was generated outside the repository. The
archive contained 198 items and had a size of 88,098 bytes. It was restored
into the independent restore database. The source and restore both had 20 V4
tables, the same Alembic revision and identical domain row counts.

Result: `BACKUP_RESTORE_VALIDATION=PASS`.

## Implemented migrations

### V5.1 — `20260830_0020`

- single-installation configuration and module registry;
- additive canonical OT lifecycle, preserving legacy `estado`;
- nullable planned end date;
- cancellation snapshot and consistency constraints;
- resolvable OT blocks;
- technical audit-event foundation.

Existing V4 lifecycle values remain unmapped (`estado_operacional=NULL`) when
the equivalence is ambiguous. No business state was invented.

### V5.2 — `20260830_0021`

- additive Packing List lifecycle;
- import candidate/resolution metadata;
- immutable Packing List revisions;
- immutable technical revision lines;
- one active revision per Packing List;
- Warehouse-manageable classification constraint.

Existing successful imports were classified as `CONFIRMADA` with their
existing creation timestamp as resolution time. No import record was created
by the migration.

### V5.3 — `20260830_0022`

- one active `MIGRACION` snapshot per existing Packing List;
- deterministic line numbering by known source row, then component PK;
- preservation of real `fila_origen`, including `NULL` when unknown;
- stable `V4_COMPONENT:<id>` source key;
- unique nullable link from each legacy execution component to its technical
  revision line;
- explicit failure if any existing component remains unlinked.

The idempotency replay did not change revision, line or component-link counts.

## Verification results

- baseline suite before implementation: `122 passed`;
- V5 model invariant tests: `10 passed`;
- complete suite after implementation: `132 passed`;
- V4 → V5.3 on source laboratory: passed;
- restored V4 → V5.3: passed and matched the source result;
- empty database → Alembic HEAD: passed;
- V5.3 backfill replay: passed without changes;
- V5.3 reconciliation: passed.

Synthetic reconciliation at V5.3:

| Domain | Result |
|---|---:|
| Packing Lists | 2 |
| Active migration revisions | 2 |
| Components | 4 |
| Revision lines | 4 |
| Linked components | 4 |
| Fake imports | 0 |
| Duplicate component links | 0 |

The single synthetic V4 OT remains pending an explicit lifecycle mapping and
the single legacy log row remains in `bitacora_ot`. Both are intentional at
the V5.3 boundary: lifecycle ambiguity is not guessed, and the audit/log split
is not scheduled until a later authorized stage.

## Additional migration-chain repair

The empty-install test exposed a historical defect in migration
`20260805_0009`: JSON object text was interpreted as SQLAlchemy bind tokens.
The default expression now uses PostgreSQL `json_build_object`, preserving the
same values while allowing a clean database to reach HEAD.

## Deferred by design

- V5.4 route versioning and all later migrations;
- production sessions and production events;
- V5 Warehouse requests, preparation and deliveries;
- legacy log classification/migration;
- RBAC cutover and compatibility read models;
- removal of `*_real`, legacy state, archive or role columns;
- React, Neon and Azure work.
