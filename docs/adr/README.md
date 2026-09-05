# TSM Core — Architecture Decision Records

> Status: CURRENT · Index of ADRs, added 2026-09-04. Only decisions with
> real evidence in `docs/`, `CLAUDE.md`, or code/commit history got an ADR —
> no invented historical discussions.

| ADR | Title | Status |
|---|---|---|
| [ADR-001](ADR-001-react-flask-incremental-migration.md) | React + Flask incremental migration | Superseded by ADR-002 (cutover complete) |
| [ADR-002](ADR-002-unified-flask-react-runtime.md) | Unified Flask + React runtime (React-only cutover) | Accepted, implemented |
| [ADR-003](ADR-003-feature-based-frontend-architecture.md) | Feature-based frontend architecture | Accepted, implemented |
| [ADR-004](ADR-004-backend-frontend-physical-separation.md) | Backend/frontend physical repository separation | Accepted, implemented |
| [ADR-005](ADR-005-ot-as-operational-nucleus.md) | OT as the operational nucleus | Accepted, foundational |
| [ADR-006](ADR-006-no-fake-dashboard-metrics.md) | No fake dashboard metrics | Accepted, enforced by convention |
| [ADR-007](ADR-007-postgresql-persistence.md) | PostgreSQL as the sole persistence layer | Accepted, implemented |
| [ADR-008](ADR-008-docker-multistage-frontend-build.md) | Docker multi-stage frontend build | Accepted, implemented |

Format per ADR: Status, Context, Decision, Consequences, Alternatives
considered (only where the source material actually names one).
