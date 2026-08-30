# Database V5.4–V5.6 — Production Implementation Report

**Status:** PASS in the isolated local PostgreSQL laboratory.

**Scope boundary:** this report stops at V5.6. Warehouse V5.7, Neon, Azure,
API v1, React and destructive legacy cleanup were not started.

## 1. Safety and V5.3 checkpoint

- migration target: `localhost / tsm_core_v5_migration_test`;
- independent restore target: `localhost / tsm_core_v5_restore_test`;
- production or primary database: `false`;
- `MIGRATIONS_DATABASE_URL` differed from the application `DATABASE_URL`;
- credentials and complete connection strings were never printed;
- checkpoint file: `V5_3_PRE_PRODUCTION_EXECUTION.dump`, outside the repository;
- checkpoint size: 119,561 bytes;
- source and restore revision: `20260830_0022`;
- source and restore domain counts matched exactly.

Checkpoint counts before V5.4:

| Domain | Rows |
|---|---:|
| Base tables | 26 |
| OTs | 1 |
| Packing Lists | 2 |
| PL revisions | 2 |
| Revision items | 4 |
| Components | 4 |
| Process-progress rows | 1 |
| Users | 1 |
| Production personnel | 1 |

Result: `V5_3_CHECKPOINT=PASS`.

## 2. Legacy source audit

The audit across models, controllers, utilities, tests and migrations found:

- `ruta_procesos` remains the mutable V4 route-step source;
- `componentes_ot.ruta_id` remains the V4 component route link;
- `avance_elemento_proceso` is already the primary normalized progress source;
- `catalogo_ot.process_weights` and `active_processes` remain fallback and
  reconciliation sources;
- `componentes_ot.*_real` remains snapshot compatibility only;
- route listing/import controllers still write the V4 route configuration;
- `utils/production_progress.py` is the sole aggregate formula.

The laboratory V4 routes inherited physical default totals of 88% and 94%.
The migration preserved their NULL/explicit step weights exactly and reported
the divergence. It did not normalize or manufacture 100% weights. New route
publications, in contrast, must pass the exact 100% service rule.

## 3. V5.4 — Production Route Versions

Alembic revision: `20260830_0023`.

Implemented:

- `procesos_produccion.cuenta_avance_fisico`; `des` is excluded;
- `ruta_versiones` with BORRADOR/PUBLICADA/RETIRADA, version identity,
  publication snapshot and one-current-version partial uniqueness;
- `ruta_version_procesos` with frozen order, requirement and weight;
- nullable `componentes_ot.ruta_version_id`, FK and unambiguous backfill;
- database trigger protecting published step content and route identity;
- centralized `ProductionRouteService` for drafts, N+1 and transactional
  publication validation.

The service validates active processes, continuous order, duplicates, weight
range, physical participation and exact physical sum 100. The cross-row sum is
not implemented as a SQL CHECK.

Representative V4 result:

| Route measure | Result |
|---|---:|
| Legacy routes | 3 |
| Version 1 rows created | 3 |
| Frozen steps | 16 |
| Components linked to route version | 12 |
| Components with legacy route but no version | 0 |
| Ambiguous route links | 0 |
| JSON/normalized route discrepancies | 3 |

## 4. V5.5 — Production Execution

Alembic revision: `20260830_0024`.

Implemented:

- `avance_elemento_proceso.ruta_version_proceso_id` and controlled V5 state;
- one aggregate per component + frozen route step;
- `aplica=false` corresponds to `OMITIDO`;
- assignment role, lifecycle and validity period;
- V4 all-time assignment uniqueness replaced by active-only partial uniqueness;
- `sesiones_personal_proceso` with period and one non-terminal session rule;
- append-only `eventos_produccion`, unique idempotency key, actor snapshot and
  adjustment invariants;
- resolvable `incidencias_produccion`, independent from `bloqueos_ot`;
- transactional services for assignment, sessions, progress, adjustment,
  completion and incidents.

PostgreSQL probes passed for published-route immutability, event append-only,
one current route version, event idempotency and active-assignment uniqueness.

## 5. V5.6 — Production Backfill

Alembic revision: `20260830_0025`.

The backfill is additive, idempotent and conservative:

- normalized progress wins;
- an unequivocal legacy-only value may create the missing aggregate row;
- mismatches and invalid values are reported, not overwritten;
- inherited state creates only `MIGRATION_SNAPSHOT`;
- an operator creates an assignment only with one person match and one
  applicable target progress row;
- no historical sessions are created;
- `alerta` boolean remains an ambiguity and creates no incident;
- legacy route ID, JSON, operator and `*_real` fields remain present.

Representative reconciliation:

### Progress

| Classification | Count |
|---|---:|
| MATCH | 18 |
| LEGACY_ONLY | 5 |
| NORMALIZED_ONLY | 1 |
| MISMATCH | 1 |
| INVALID | 1 |

The MISMATCH and INVALID rows are synthetic evidence that the reconciler does
not manipulate data merely to produce zero discrepancies.

### Personnel

| Measure | Count |
|---|---:|
| Assignments preserved | 1 |
| Assignments migrated | 1 |
| Operators recognized | 1 |
| Operators ambiguous | 1 |
| Operators unmatched | 1 |
| Sessions migrated/invented | 0 |

### Events and incidents

| Measure | Count |
|---|---:|
| MIGRATION_SNAPSHOT | 21 |
| Operational events inherited | 0 |
| Historical operational events invented | 0 |
| Incidents migrated unambiguously | 0 |
| Legacy alert ambiguities not migrated | 1 |

Mandatory results:

```text
SESIONES_INVENTADAS=0
HISTORICAL_OPERATIONAL_EVENTS_INVENTED=0
```

## 6. Migration and compatibility matrix

| Flow | Result |
|---|---|
| V5.3 checkpoint backup → independent restore | PASS |
| V5.3 (`0022`) → V5.6 (`0025`) | PASS |
| Representative V4 (`0019`) → V5.6 (`0025`) | PASS |
| Empty PostgreSQL → HEAD | PASS, 31 base tables |
| V5.6 backfill replay twice | PASS, no count changed |
| V4 Dashboard summary | PASS, HTTP 200 |
| V4 Dashboard operations | PASS, HTTP 200 |
| V4 Catalog | PASS, HTTP 200 |
| V4 legacy insert/write path | PASS, rolled back |
| Legacy application paths on V5.6 | PASS |
| Alembic heads | PASS, one head `20260830_0025` |

## 7. Test evidence

- V5 route/execution invariant tests: 16 tests;
- existing suite before final run: 135 passed, 1 skipped;
- final complete suite: 151 passed, 1 skipped;
- `compileall`: PASS;
- `git diff --check`: PASS.

## 8. Compatibility implementation

The cached capability registry now recognizes V5.4, V5.5 and V5.6.
Temporary V5 view mappers expose only the new columns when a V5 service asks
for them; legacy mappers continue compiling V4 SQL without nonexistent column
names. Aggregate progress remains in `utils/production_progress.py` and uses a
frozen route version only when the V5.4 capability is present.

## 9. Global result

No PK/FK loss, silent overwrite, invented route, invented session, fabricated
historical operational event, non-idempotent backfill or multiple Alembic head
was found. Known data differences remain explicit reconciliation output.

Result: **PASS**. Implementation stops before V5.7.
