# Frontend Migration Map

Status values describe the client migration only; existing Flask/Jinja screens
remain operational until their replacement is accepted.

| Area | Status | React route / dependency | Notes |
|---|---|---|---|
| App Shell | MIGRATED | shared React layout | Single viewport frame, compact rail, contextual topbar and page-owned inner scroll |
| Authentication context | MIGRATED | `/api/v1/auth/me` | Existing Flask session, read-only |
| Dashboard | LEGACY | `/mes/dashboard` | Future supervisor contract required |
| Orders list | MIGRATED | `/orders` | Real data from `/api/v1/orders` |
| Order summary | MIGRATED / PARTIAL | `/orders/:id` | Read-only summary; operational modules remain legacy |
| Create/edit/archive OT | LEGACY | `/catalogo-ot` | Mutations deliberately not duplicated |
| Packing List | LEGACY | existing Flask flow | Future Order-context vertical |
| Production Execution | MIGRATED | `/production` + `/api/v1/production/orders` | Read-only work queue; legacy OT workspace remains authoritative |
| Production Tracking | MIGRATED | `/production/tracking` + `/api/v1/production/tracking` | Read-only supervisor monitoring; reuses canonical production snapshot/progress service |
| Production OT | MIGRATED / PARTIAL | `/production/orders/:id` + `/api/v1/production/orders/<id>` | Real read workspace and matrix; legacy remains authoritative for mutations, so cutover is NO-GO |
| Warehouse | BLOCKED BY BACKEND | planned after V5.7/V5.8 | Current Jinja remains authoritative |
| Reports | LATER | V5.11 reporting contract | Do not build from ad-hoc queries |
| Notifications | LEGACY | existing Flask UI | Needs dedicated notification contract |
| Tareo | FUTURE | none | Outside current scope |

## Boundary ownership

- React owns browser layout, interaction state, accessibility and presentation.
- `/api/v1` owns stable JSON DTOs, HTTP validation and error status.
- Existing services/read models own progress and domain calculations.
- SQLAlchemy/Alembic/PostgreSQL remain backend-only.
- Jinja owns every vertical not explicitly marked migrated.
