# ADR-007 — PostgreSQL as the Sole Persistence Layer

**Status:** Accepted, implemented. Verified: `SQLALCHEMY_DATABASE_URI` is
built exclusively from `DATABASE_URL` (validated by
`_normalize_database_url()` in `app.py`, which explicitly rejects
non-Postgres-shaped or placeholder connection strings); Alembic's 25-revision
chain targets Postgres-specific features (`postgresql_where=` partial
unique indexes are used repeatedly — e.g. "at most one active revision/route
version/session" invariants all rely on Postgres partial indexes, not a
portable check).

## Context

An MES needs strong relational integrity (foreign keys, check constraints,
uniqueness) for exactly the kind of invariants this schema enforces
(one-progress-row-per-pair, at-most-one-active-revision, append-only event
log). No caching or secondary datastore need was identified beyond an
optional rate-limiter backend.

## Decision

PostgreSQL 14+ is the only system of record. No ORM-agnostic abstraction is
maintained — several migrations use Postgres-specific partial unique
indexes deliberately, accepting the resulting portability cost as
worthwhile for the integrity guarantee.

## Consequences

- Several critical business invariants (BR-PROD-001, BR-PROD-007,
  BR-PL-002, BR-PROD-004) are enforced at the database level via
  Postgres-specific partial unique indexes, not merely in application code
  — they cannot be silently violated by a future service bug.
- `redis` and `Flask-Limiter` appear as dependencies (`requirements.txt`)
  for rate-limiting; this is not a second persistence layer for domain
  data — verify a Redis instance is actually configured before assuming
  rate-limit counters survive a process restart (`Flask-Limiter`'s default
  in-memory storage does not).
- Portability to another RDBMS would require rewriting every partial-unique-
  index migration — this was an accepted tradeoff, not an oversight.

## Alternatives considered

Not documented in available sources beyond the general MES requirement for
relational integrity — no alternative datastore evaluation was found.
