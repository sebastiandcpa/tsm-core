# System Context — TSM Core

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/SYSTEM_ARCHITECTURE.md`](../architecture/SYSTEM_ARCHITECTURE.md).

```mermaid
flowchart TB
    USER[["Production supervisor / operator / warehouse / admin / gerencia\n(browser user)"]]
    TSM((TSM Core\nMES))
    PG[(PostgreSQL)]
    DRIVE[["Google Drive\n(photos & documents)"]]

    USER -- HTTPS, session cookie --> TSM
    TSM -- SQL --> PG
    TSM -- Drive API, photo/document storage --> DRIVE

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class USER,TSM,PG,DRIVE current;
```

- **Users:** every role in
  [`../product/ACTORS_AND_ROLES.md`](../product/ACTORS_AND_ROLES.md) reaches
  TSM Core the same way — a browser, a session cookie, no separate client
  per role.
- **TSM Core:** one deployable unit (React SPA served by the same Flask
  process that serves `/api/v1`) — not a distributed system. See
  [`containers.md`](containers.md) for the internal split.
- **PostgreSQL:** the only system of record. No other database or cache
  currently holds durable state (Redis is a listed dependency for
  Flask-Limiter but is not confirmed wired to a running Redis instance in
  this repo — verify before assuming rate-limit state survives a restart).
- **Google Drive:** the only external integration. Optional in the sense
  that its absence degrades photo/document features (503) without breaking
  the rest of the system.

No client portal, ERP, IoT device, or messaging system exists as a context
participant today — all FUTURE per
[`../product/PRODUCT_OVERVIEW.md`](../product/PRODUCT_OVERVIEW.md).
